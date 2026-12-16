import {
  CanvasTexture,
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { createDragon } from './dragon';
import { createEnemyActor, dressEnemies, type EnemyActor } from './enemies';
import { createFire, toScene } from './fire';
import { createFood, createProjectile, type Actor } from './models';
import {
  aimTarget,
  dragonSize,
  enemyCenter,
  ENEMY,
  isWindingUp,
  scrollSpeed,
  WINDUP_SECONDS,
  type Enemy,
  type Food,
  type GameState,
  type Projectile,
  type Vec3,
} from './sim';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { loadAssets } from './assets';
import { createWorld } from './world';

/** Lower tiers trade looks for speed on slower phones. */
const QUALITY = [
  { pixelRatio: 1, bloom: false, shadows: 0 },
  { pixelRatio: 1.25, bloom: true, shadows: 1024 },
  { pixelRatio: 1.75, bloom: true, shadows: 2048 },
];
const SLOW_FRAME_SECONDS = 1 / 45;

/** `menu` shows the dragon's face; `play` watches from the side. */
export type CameraMode = 'menu' | 'play';

type Thing = Food | Projectile;
type Label = { sprite: Sprite; life: number };

/** A red warning sign over an enemy that is about to shoot. */
const warningMaterial = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#d4231a';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#fff3d6';
    ctx.stroke();
    ctx.font = '900 84px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3d6';
    ctx.fillText('!', 64, 70);
  }
  return new SpriteMaterial({
    map: new CanvasTexture(canvas),
    depthTest: false,
    fog: false,
  });
};

const labelMaterials = new Map<string, SpriteMaterial>();
const labelMaterial = (text: string) => {
  const known = labelMaterials.get(text);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '900 68px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#5b2108';
    ctx.strokeText(text, 128, 48);
    ctx.fillStyle = '#ffe27a';
    ctx.fillText(text, 128, 48);
  }
  const material = new SpriteMaterial({
    map: new CanvasTexture(canvas),
    depthTest: false,
    fog: false,
  });
  labelMaterials.set(text, material);
  return material;
};

export const createRenderer = (
  canvas: HTMLCanvasElement,
  events: { onReady: () => void; onError: (error: unknown) => void }
) => {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const composer = new EffectComposer(
    renderer,
    new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
  );
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.5, 0.45, 0.92);

  // Phones start one step down; anything still too slow steps down again.
  const smallTouchScreen =
    window.matchMedia('(pointer: coarse)').matches &&
    Math.min(window.innerWidth, window.innerHeight) < 900;
  let tier = smallTouchScreen ? 1 : 2;
  let slowFrames = 0;
  let measuredFrames = 0;

  const scene = new Scene();
  // Travels with the camera so the dragon is never a dark silhouette.
  const fill = new DirectionalLight(0xfff1e0, 1.1);
  scene.add(fill, fill.target);
  const camera = new PerspectiveCamera(60, 1, 0.1, 1400);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let world: ReturnType<typeof createWorld> | null = null;
  let dragon: ReturnType<typeof createDragon> | null = null;
  loadAssets(renderer.capabilities.getMaxAnisotropy())
    .then((assets) => {
      world = createWorld(scene, renderer, assets);
      dressEnemies(assets);
      dragon = createDragon(assets.dragon);
      scene.add(dragon.root);
      applyQuality();
      events.onReady();
    })
    .catch(events.onError);
  const fire = createFire(scene);
  const warning = warningMaterial();

  const reticle = new Mesh(
    new RingGeometry(0.92, 1, 40, 1),
    new MeshBasicMaterial({
      color: 0xffe14d,
      transparent: true,
      opacity: 0.7,
      depthTest: false,
      fog: false,
    })
  );
  reticle.renderOrder = 5;
  scene.add(reticle);

  const actors = new Map<Thing, Actor>();
  const enemies = new Map<Enemy, { actor: EnemyActor; sign: Sprite }>();
  let labels: Label[] = [];
  let clock = 0;
  let shake = 0;

  // Where the camera is now; each frame eases toward the current mode.
  let orbit = Math.PI - 0.45;
  let reach = 6.2;
  let height = 1.7;
  let lookHeight = 0.2;
  let lookAhead = 0;
  let followX = 0;
  let followY = 0;
  let shownY = 0;

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth);
    const tall = Math.max(1, canvas.clientHeight);
    const quality = QUALITY[tier] ?? QUALITY[0];
    const pixelRatio = Math.min(
      quality?.pixelRatio ?? 1,
      window.devicePixelRatio || 1
    );
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, tall, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, tall);
    camera.aspect = width / tall;
    // Narrow phones need a taller view to see enough to the sides.
    camera.fov = camera.aspect < 1 ? 70 : 56;
    camera.updateProjectionMatrix();
    fire.setPixelScale(
      renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    );
  };

  function applyQuality() {
    const quality = QUALITY[tier];
    if (!quality) return;
    bloom.enabled = quality.bloom;
    world?.setShadows(quality.shadows);
    resize();
  }

  /** Steps quality down if frames keep arriving late. */
  const watchSpeed = (dt: number) => {
    if (dt <= 0 || dt >= 0.1 || tier === 0) return;
    measuredFrames++;
    if (dt > SLOW_FRAME_SECONDS) slowFrames++;
    if (measuredFrames < 180) return;
    if (slowFrames > measuredFrames * 0.4) {
      tier--;
      applyQuality();
    }
    measuredFrames = 0;
    slowFrames = 0;
  };

  const syncActors = (state: GameState, dt: number) => {
    const alive = new Set<Thing>();
    const place = (thing: Thing, create: () => Actor, age: number) => {
      alive.add(thing);
      let actor = actors.get(thing);
      if (!actor) {
        actor = create();
        actors.set(thing, actor);
        scene.add(actor.object);
      }
      toScene(thing, actor.object.position);
      actor.animate?.(age, thing.y);
      return actor;
    };
    for (const food of state.foods) {
      place(food, () => createFood(food.kind), food.age);
    }
    const living = new Set<Enemy>();
    for (const enemy of state.enemies) {
      living.add(enemy);
      let shown = enemies.get(enemy);
      if (!shown) {
        shown = {
          actor: createEnemyActor(enemy.kind),
          sign: new Sprite(warning),
        };
        shown.sign.renderOrder = 7;
        scene.add(shown.actor.object, shown.sign);
        enemies.set(enemy, shown);
      }
      const { actor, sign } = shown;
      toScene(enemy, actor.object.position);
      const winding = !enemy.burning && isWindingUp(enemy);
      const windup = winding
        ? 1 - Math.max(0, enemy.reload) / WINDUP_SECONDS
        : 0;
      actor.animate(enemy.age, windup);

      const center = enemyCenter(enemy);
      const { radius } = ENEMY[enemy.kind];
      sign.visible = winding;
      if (winding) {
        toScene(center, sign.position);
        sign.position.y += radius + 1.4;
        const size =
          1.1 + Math.max(0, enemy.z) * 0.03 + Math.sin(clock * 18) * 0.08;
        sign.scale.set(size, size, 1);
      }
      if (enemy.burning) {
        actor.object.position.x += (Math.random() - 0.5) * 0.16;
        fire.burst(
          {
            x: center.x + (Math.random() - 0.5) * radius * 1.6,
            y: center.y + (Math.random() - 0.5) * radius,
            z: center.z - radius * 0.6,
          },
          2,
          5,
          [0xffa030, 0xff5a14]
        );
      }
    }
    for (const projectile of state.projectiles) {
      const actor = place(
        projectile,
        () => createProjectile(projectile.kind),
        clock
      );
      if (projectile.kind === 'arrow') {
        actor.object.lookAt(
          actor.object.position.x + projectile.vx,
          actor.object.position.y + projectile.vy,
          actor.object.position.z - projectile.vz
        );
      }
      // Burning arrows and smoking shot leave a trail that is easy to spot.
      if (Math.random() < 0.7) {
        fire.burst(
          projectile,
          1,
          1.5,
          projectile.kind === 'cannonball'
            ? [0x6b625a, 0x3d3833]
            : [0xffb040, 0xff6a18]
        );
      }
    }
    for (const [enemy, { actor, sign }] of enemies) {
      if (living.has(enemy)) continue;
      scene.remove(actor.object, sign);
      enemies.delete(enemy);
    }
    for (const [thing, actor] of actors) {
      if (alive.has(thing)) continue;
      scene.remove(actor.object);
      actors.delete(thing);
    }

    labels = labels.filter((label) => {
      label.life -= dt;
      label.sprite.position.y += 2.2 * dt;
      if (label.life > 0) return true;
      scene.remove(label.sprite);
      return false;
    });
  };

  const addLabel = (at: Vec3, score: number) => {
    const sprite = new Sprite(labelMaterial(`+${score}`));
    toScene(at, sprite.position);
    sprite.position.y += 1.6;
    // Far away labels are drawn larger so they stay readable.
    const size = 1.6 + Math.max(0, at.z) * 0.09;
    sprite.scale.set(size, size * 0.375, 1);
    sprite.renderOrder = 6;
    scene.add(sprite);
    labels.push({ sprite, life: 0.8 });
  };

  /** Turns the last simulation step into particles and labels. */
  const addEffects = (state: GameState) => {
    for (const event of state.events) {
      switch (event.type) {
        case 'eat':
          fire.burst(event, 8, 5, [0xffe9a0, 0xfff6d8]);
          addLabel(event, event.score);
          break;
        case 'kill':
          fire.burst(event, 60, 16, [0xffd050, 0xff8a20, 0xff4510, 0xc03008]);
          addLabel(event, event.score);
          shake = Math.max(shake, 0.25);
          break;
        case 'hit':
          fire.burst(event, 16, 9, [0xffc040, 0xff6a18]);
          break;
        case 'shot':
          fire.burst(event, 8, 5, [0xffe080, 0xff8a20]);
          break;
        case 'hurt':
          fire.burst(event, 20, 9, [0xff4a3a, 0xffb0a0]);
          shake = 0.6;
          break;
      }
    }
  };

  const moveCamera = (
    state: GameState,
    mode: CameraMode,
    dt: number,
    focus: Vector3
  ) => {
    const size = dragonSize(state);
    const isPlay = mode === 'play';
    const portrait = camera.aspect < 1;
    const ease = 1 - Math.exp(-dt * (isPlay ? 4.5 : 3));
    const approach = (from: number, to: number, rate = ease) =>
      from + (to - from) * rate;

    // In play the camera stands off to the side and a little behind, so the
    // route runs from the left of the screen into the distance on the right.
    // Narrow screens are short of width, so the camera swings further
    // behind and the route recedes toward the top right.
    const wideness = Math.min(1, Math.max(0, (camera.aspect - 0.5) / 1.1));
    const sideOrbit = 0.72 + wideness * 0.5;
    orbit = approach(orbit, isPlay ? sideOrbit : Math.PI - 0.5);
    reach = approach(
      reach,
      isPlay ? 12 + size * 1.5 : (portrait ? 9 : 8) * size
    );
    height = approach(height, isPlay ? 2.2 : 1.3 * size);
    lookHeight = approach(lookHeight, isPlay ? 0.3 : 0.9 * size);
    lookAhead = approach(lookAhead, isPlay ? 6.5 - wideness * 2 : 0);
    const follow = 1 - Math.exp(-dt * 6);
    followX = approach(followX, state.dragon.x, follow);
    followY = approach(followY, shownY, follow);

    shake = Math.max(0, shake - dt * 1.4);
    const jolt = () => (Math.random() - 0.5) * shake * 0.8;
    // In play, follow climbs only partly so the ground and sky both stay in
    // view and nothing above or below comes as a surprise.
    const y = isPlay ? followY * 0.5 + 3.2 : followY;
    camera.position.set(
      followX + Math.sin(orbit) * reach + jolt(),
      Math.max(0.6, y + height + jolt()),
      Math.cos(orbit) * reach
    );
    // Only look ahead once the camera has come round from the menu view.
    const settled = Math.min(1, Math.max(0, (2.3 - orbit) / (2.3 - sideOrbit)));
    camera.lookAt(new Vector3(followX, y + lookHeight, -lookAhead * settled));
    fill.position.copy(camera.position);
    fill.target.position.copy(focus);
  };

  const draw = (
    state: GameState,
    mode: CameraMode,
    dt: number,
    moving: boolean
  ) => {
    clock += dt;
    const { dragon: body } = state;
    const isPlay = mode === 'play';

    if (!world || !dragon) {
      renderer.clear();
      return;
    }
    watchSpeed(dt);
    syncActors(state, dt);

    // After a run ends in mid-air, the dragon drops to the ground to pose.
    shownY = isPlay ? body.y : Math.max(0, shownY - 9 * dt);
    dragon.animate({
      clock,
      dt,
      grounded: isPlay ? body.grounded : shownY <= 0,
      running: moving,
      climbing: isPlay && body.vy > 1,
      diving: isPlay && body.diveTime > 0,
      vx: isPlay ? body.vx : 0,
      mouthOpen: body.breathing || state.shots.some((shot) => shot.age < 0.15),
      crying: state.ended === 'defeated',
    });
    // The model faces the camera by default; turn it to look ahead.
    dragon.root.rotation.y = Math.PI - dragon.root.rotation.y;
    dragon.root.position.set(body.x, shownY, 0);
    dragon.root.scale.setScalar(dragonSize(state));
    // Blink while protected after a hit.
    dragon.root.visible =
      !isPlay ||
      body.invulnerable <= 0 ||
      Math.floor(body.invulnerable * 12) % 2 === 0;

    const target = isPlay ? aimTarget(state) : null;
    // Up close the ring would fill the screen and add nothing.
    reticle.visible = target !== null && target.z > 8;
    if (target) {
      toScene(enemyCenter(target), reticle.position);
      reticle.scale.setScalar(
        ENEMY[target.kind].radius * (1.15 + Math.sin(clock * 9) * 0.05)
      );
      reticle.quaternion.copy(camera.quaternion);
    }

    fire.update(state, dt, moving ? scrollSpeed(state) : 0);
    moveCamera(state, mode, dt, dragon.root.position);
    world.update(state, dt, dragon.root.position, camera.position);
    if (bloom.enabled) composer.render(dt);
    else renderer.render(scene, camera);
  };

  const clearEffects = () => {
    fire.clear();
    for (const label of labels) scene.remove(label.sprite);
    labels = [];
    shake = 0;
  };

  return {
    resize,
    draw,
    addEffects,
    clearEffects,
    destroy: () => {
      composer.dispose();
      renderer.dispose();
    },
  };
};
