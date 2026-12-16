import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TubeGeometry,
  CatmullRomCurve3,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  type BufferGeometry as Geometry,
  type Material,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Assets, SkyName, Surface } from './assets';
import {
  BIOMES,
  biomeAt,
  biomeBlend,
  type Biome,
  type BiomeName,
} from './biomes';
import { scrollSpeed, type GameState } from './sim';
import {
  broadleaf,
  charredTree,
  conifer,
  createPlantMaterials,
  seeded,
  tuft,
} from './vegetation';

const CHUNK_LENGTH = 40;
const CHUNKS = 8;
const PATH_HALF_WIDTH = 7;
/** The worn trail is narrower than the flat strip the dragon plays on. */
const TRAIL_HALF_WIDTH = 3.6;
const TEXTURE_TILE = 5;
/** Where the sun should sit: ahead and to the left, for long side light. */
const SUN_AZIMUTH = -2.45;
const BIOME_NAMES: BiomeName[] = ['valley', 'forest', 'volcano'];

// ---------------------------------------------------------------- terrain

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const noise = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Height of the land `x` metres to the side, `s` metres along the route.
 * The path stays flat. Hills rise behind it (x < 0); the camera's side
 * (x > 0) stays low so it never hides the action.
 */
const terrainHeight = (x: number, s: number) => {
  const side = Math.abs(x);
  if (x > 0) {
    return (
      (noise(x * 0.35, s * 0.35) - 0.5) *
        0.5 *
        smoothstep(PATH_HALF_WIDTH + 1, PATH_HALF_WIDTH + 5, side) -
      smoothstep(PATH_HALF_WIDTH + 2, 30, side) * 1.5
    );
  }
  const rise = smoothstep(PATH_HALF_WIDTH + 1.5, 60, side);
  const hills =
    noise(x * 0.025 + 11, s * 0.02) * 0.7 + noise(x * 0.07, s * 0.06) * 0.3;
  const bumps =
    (noise(x * 0.35, s * 0.35) - 0.5) *
    0.6 *
    smoothstep(PATH_HALF_WIDTH + 1, PATH_HALF_WIDTH + 5, side);
  // Kept fairly low so the far mountains and the volcano show over them.
  return rise * (1.5 + side * 0.12 + hills * 10) + bumps;
};

const ACROSS = (() => {
  const near = [0, 2.5, 5, 7, 8.5, 10, 11.5, 13, 15, 17.5, 20.5, 24, 28];
  const far = [33, 39, 46, 54, 63, 74, 88, 105, 125];
  const half = [...near, ...far];
  return [
    ...half
      .slice(1)
      .map((x) => -x)
      .reverse(),
    ...half,
  ];
})();
const ALONG_STEP = 4;

const buildGround = (geometry: BufferGeometry, start: number) => {
  const rows = CHUNK_LENGTH / ALONG_STEP + 1;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const e = 0.5;
  let i = 0;
  for (let row = 0; row < rows; row++) {
    const along = row * ALONG_STEP;
    const s = start + along;
    for (const x of ACROSS) {
      const y = terrainHeight(x, s);
      position.setXYZ(i, x, y, -along);
      const dx = (terrainHeight(x + e, s) - terrainHeight(x - e, s)) / (2 * e);
      const ds = (terrainHeight(x, s + e) - terrainHeight(x, s - e)) / (2 * e);
      const length = Math.hypot(dx, 1, ds);
      normal.setXYZ(i, -dx / length, 1 / length, ds / length);
      uv.setXY(i, x / TEXTURE_TILE, s / TEXTURE_TILE);
      i++;
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  uv.needsUpdate = true;
  geometry.computeBoundingSphere();
};

const groundGeometry = () => {
  const rows = CHUNK_LENGTH / ALONG_STEP + 1;
  const columns = ACROSS.length;
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(rows * columns * 3), 3)
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array(rows * columns * 3), 3)
  );
  geometry.setAttribute(
    'uv',
    new BufferAttribute(new Float32Array(rows * columns * 2), 2)
  );
  const index: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const a = row * columns + column;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  geometry.setIndex(index);
  return geometry;
};

/** Grass or ash at the sides, a worn trail in the middle. */
const groundMaterial = (side: Surface, path: Surface, biome: Biome) => {
  const material = new MeshStandardMaterial({
    map: side.color,
    normalMap: side.normal,
    color: biome.groundTint,
    roughness: 1,
  });
  const uniforms = {
    pathMap: { value: path.color },
    lavaCracks: { value: biome.lavaCracks },
    time: { value: 0 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D pathMap;
        uniform float lavaCracks;
        uniform float time;
        float crackHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float crackNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(crackHash(i), crackHash(i + vec2(1, 0)), f.x),
                     mix(crackHash(i + vec2(0, 1)), crackHash(i + vec2(1, 1)), f.x), f.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `vec4 sideColor = texture2D(map, vMapUv);
        float across = abs(vMapUv.x) * ${TEXTURE_TILE.toFixed(1)};
        float wobble = (texture2D(map, vMapUv * 0.09).g - 0.3) * 5.0;
        float onPath = 1.0 - smoothstep(${(TRAIL_HALF_WIDTH - 1.2).toFixed(1)},
          ${(TRAIL_HALF_WIDTH + 1.4).toFixed(1)}, across + wobble);
        vec4 pathColor = texture2D(pathMap, vMapUv * 1.3);
        diffuseColor *= mix(sideColor, pathColor, onPath);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Thin veins where two noise fields cross the middle value,
        // shown only in some patches so the ground is not covered in them.
        vec2 q = vMapUv * 0.55;
        float vein = abs(crackNoise(q) + crackNoise(q * 2.7) * 0.4 - 0.7);
        float lines = 1.0 - smoothstep(0.0, 0.035, vein);
        float patches = smoothstep(0.45, 0.7, crackNoise(vMapUv * 0.12 + 7.0));
        float crack = lines * patches * (1.0 - onPath);
        float pulse = 0.7 + 0.3 * sin(time * 1.7 + vMapUv.y * 2.3 + vMapUv.x);
        totalEmissiveRadiance += vec3(1.0, 0.3, 0.04) * crack * lavaCracks * pulse * 3.0;`
      );
  };
  return { material, uniforms };
};

/** Molten rock flowing across the route; bright enough to glow. */
const lavaMaterial = () =>
  new ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 } }]),
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float time;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 p = vec2(vUv.x * 60.0 + time * 0.5, vUv.y * 2.5);
        float n = noise(p) * 0.55 + noise(p * 2.3 - time * 0.3) * 0.3
                + noise(p * 5.1) * 0.15;
        float crust = smoothstep(0.5, 0.68, n);
        float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        vec3 hot = mix(vec3(2.4, 0.75, 0.08), vec3(1.2, 0.18, 0.02), n);
        vec3 color = mix(hot, vec3(0.06, 0.025, 0.02), crust * 0.85);
        // Soft banks, so the river does not look like a painted strip.
        gl_FragColor = vec4(color, edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });

// ---------------------------------------------------------------- sky

type SkyInfo = { yaw: number; sun: Vector3; horizon: Color };

/** Finds the sun and the haze colour in a sky photo. */
const readSky = (texture: Texture): SkyInfo => {
  const fallback = {
    yaw: 0,
    sun: new Vector3(-0.5, 0.6, -0.6).normalize(),
    horizon: new Color(0xd0d8e0),
  };
  const image = texture.image;
  if (!(image instanceof HTMLImageElement || image instanceof ImageBitmap)) {
    return fallback;
  }
  const width = 256;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;
  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const at = (x: number, y: number, channel: number) =>
    pixels[(y * width + x) * 4 + channel] ?? 0;

  let brightest = -1;
  let sunX = 0;
  let sunY = 0;
  for (let y = 4; y < height / 2 - 2; y++) {
    for (let x = 0; x < width; x++) {
      const light = at(x, y, 0) + at(x, y, 1) + at(x, y, 2);
      if (light > brightest) {
        brightest = light;
        sunX = x;
        sunY = y;
      }
    }
  }
  const azimuth = ((sunX + 0.5) / width - 0.5) * Math.PI * 2;
  const elevation = Math.min(
    1.05,
    Math.max(0.35, (0.5 - (sunY + 0.5) / height) * Math.PI)
  );
  const sun = new Vector3(
    Math.cos(SUN_AZIMUTH) * Math.cos(elevation),
    Math.sin(elevation),
    Math.sin(SUN_AZIMUTH) * Math.cos(elevation)
  );

  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let y = height / 2 - 6; y < height / 2 - 1; y++) {
    for (let x = 0; x < width; x++) {
      r += at(x, y, 0);
      g += at(x, y, 1);
      b += at(x, y, 2);
      count++;
    }
  }
  const horizon = new Color().setRGB(
    r / count / 255,
    g / count / 255,
    b / count / 255,
    SRGBColorSpace
  );
  return { yaw: SUN_AZIMUTH - azimuth, sun, horizon };
};

const GLOW = new Color(0.9, 0.22, 0.04);

const createSky = () => {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      skyA: { value: null },
      skyB: { value: null },
      yawA: { value: 0 },
      yawB: { value: 0 },
      tintA: { value: new Vector3(1, 1, 1) },
      tintB: { value: new Vector3(1, 1, 1) },
      blend: { value: 0 },
      glow: { value: 0 },
      haze: { value: new Color() },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `
      uniform sampler2D skyA;
      uniform sampler2D skyB;
      uniform float yawA;
      uniform float yawB;
      uniform vec3 tintA;
      uniform vec3 tintB;
      uniform float blend;
      uniform float glow;
      uniform vec3 haze;
      varying vec3 vDirection;
      vec3 look(sampler2D sky, vec3 d, float yaw) {
        float u = fract((atan(d.z, d.x) - yaw) / 6.2831853 + 0.5);
        float v = asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5;
        return texture2D(sky, vec2(u, v)).rgb;
      }
      void main() {
        vec3 d = normalize(vDirection);
        vec3 up = vec3(d.x, max(d.y, 0.0), d.z);
        vec3 color = mix(look(skyA, up, yawA) * tintA,
                         look(skyB, up, yawB) * tintB, blend);
        color += vec3(0.9, 0.22, 0.04) * glow * exp(-abs(d.y) * 9.0);
        // The photos mirror the sky below the horizon; show haze instead.
        color = mix(haze, color, smoothstep(-0.03, 0.04, d.y));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(10, 48, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, uniforms: material.uniforms };
};

// ---------------------------------------------------------------- far land

const createMountains = () => {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    fog: false,
    transparent: true,
  });
  const group = new Group();
  const layers = [
    { distance: 380, height: 120, color: 0x6d86a6, seed: 3, snow: 0.6 },
    { distance: 330, height: 72, color: 0x5f7c86, seed: 8, snow: 2 },
  ];
  for (const { distance, height, color, seed, snow } of layers) {
    const ridge = (x: number) => {
      const peak = (frequency: number, shift: number) =>
        1 - Math.abs(Math.sin(x * frequency + seed * shift));
      return (
        0.12 +
        0.5 * peak(0.0095, 1.7) +
        0.24 * peak(0.025, 2.9) +
        0.1 * peak(0.067, 4.1) +
        0.04 * peak(0.19, 5.3)
      );
    };
    const geometry = new PlaneGeometry(1300, 1, 360, 14);
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const level = position.getY(i) + 0.5;
      const top = ridge(x);
      position.setY(i, level * top * height - 6);
      const fold = x + (1 - level) * 26 * Math.sin(x * 0.05 + seed);
      const slope = (ridge(fold + 1.5) - ridge(fold - 1.5)) * 14;
      const shade = new Color(color);
      if (level * top > snow + 0.06 * Math.sin(x * 0.4)) {
        shade.lerp(new Color(0xffffff), 0.8);
      }
      shade.multiplyScalar(1 + Math.max(-0.3, Math.min(0.3, slope)));
      shade.lerp(new Color(0xdfe4ea), 0.15 + 0.7 * (1 - level) ** 1.4);
      shade.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const mesh = new Mesh(geometry, material);
    mesh.position.z = -distance;
    // A second copy runs along the far side of the route, where the side
    // view looks.
    const side = mesh.clone();
    side.position.set(-distance, 0, 0);
    side.rotation.y = Math.PI / 2;
    group.add(mesh, side);
  }
  return { group, material };
};

const softTexture = (inner: string, outer: string, lumpy: boolean) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const random = seeded(lumpy ? 5 : 9);
    const blobs = lumpy ? 14 : 1;
    for (let i = 0; i < blobs; i++) {
      const x = lumpy ? 34 + random() * 60 : 64;
      const y = lumpy ? 34 + random() * 60 : 64;
      const r = lumpy ? 18 + random() * 22 : 62;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, inner);
      gradient.addColorStop(1, outer);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    }
  }
  return new CanvasTexture(canvas);
};

type Puff = { sprite: Sprite; age: number; life: number; drift: number };

/** A smoking, erupting volcano on the horizon. */
const createVolcano = (rock: Surface) => {
  const group = new Group();
  const profile = [
    [190, -4],
    [150, 14],
    [108, 44],
    [68, 82],
    [42, 108],
    [32, 117],
    [25, 113],
    [12, 104],
    [0, 102],
  ].map(([r = 0, y = 0]) => new Vector2(r, y));
  const geometry = new LatheGeometry(profile, 90);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const ridges =
      1 +
      0.08 * Math.sin(angle * 11 + y * 0.04) +
      0.1 * noise(angle * 4, y * 0.03);
    position.setXYZ(i, x * ridges, y, z * ridges);
  }
  geometry.computeVertexNormals();
  const map = rock.color.clone();
  map.repeat.set(14, 4);
  const normalMap = rock.normal.clone();
  normalMap.repeat.set(14, 4);
  const material = new MeshStandardMaterial({
    map,
    normalMap,
    color: 0x6a5249,
    roughness: 1,
    fog: false,
    transparent: true,
  });
  group.add(new Mesh(geometry, material));

  const hot = new MeshBasicMaterial({
    color: new Color(4, 1.1, 0.15),
    fog: false,
    transparent: true,
  });
  const random = seeded(77);
  for (let i = 0; i < 7; i++) {
    const angle = Math.PI / 2 + (random() - 0.5) * 2.2;
    const points: Vector3[] = [];
    let wander = 0;
    for (const [r, y] of [
      [33, 114],
      [44, 104],
      [58, 90],
      [76, 70],
      [96, 52],
      [118, 34],
    ] as const) {
      wander += (random() - 0.5) * 0.12;
      points.push(
        new Vector3(
          Math.cos(angle + wander) * r * 1.02,
          y + 0.6,
          Math.sin(angle + wander) * r * 1.02
        )
      );
      if (random() < 0.25 && r > 60) break;
    }
    group.add(
      new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 24, 1.5, 5), hot)
    );
  }
  const crater = new Mesh(new CircleGeometry(27, 32), hot);
  crater.rotation.x = -Math.PI / 2;
  crater.position.y = 107;
  group.add(crater);

  const smoke = softTexture(
    'rgba(255,255,255,0.55)',
    'rgba(255,255,255,0)',
    true
  );
  const puffs: Puff[] = [];
  for (let i = 0; i < 34; i++) {
    const sprite = new Sprite(
      new SpriteMaterial({
        map: smoke,
        fog: false,
        transparent: true,
        depthWrite: false,
      })
    );
    group.add(sprite);
    puffs.push({ sprite, age: (i / 34) * 14, life: 14, drift: random() - 0.5 });
  }

  const glow = new Sprite(
    new SpriteMaterial({
      map: softTexture('rgba(255,140,40,0.9)', 'rgba(255,60,0,0)', false),
      fog: false,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.position.y = 125;
  glow.scale.set(150, 90, 1);
  group.add(glow);

  const bombCount = 70;
  const bombPositions = new Float32Array(bombCount * 3);
  const bombVelocities = new Float32Array(bombCount * 3);
  const bombs = new BufferGeometry();
  bombs.setAttribute('position', new BufferAttribute(bombPositions, 3));
  const bombMaterial = new PointsMaterial({
    map: softTexture('rgba(255,220,120,1)', 'rgba(255,80,0,0)', false),
    color: new Color(3, 1.2, 0.3),
    size: 9,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  const bombPoints = new Points(bombs, bombMaterial);
  bombPoints.frustumCulled = false;
  group.add(bombPoints);
  let nextEruption = 2;
  let eruption = 0;

  const erupt = () => {
    for (let i = 0; i < bombCount; i++) {
      bombPositions.set(
        [(random() - 0.5) * 20, 112, (random() - 0.5) * 20],
        i * 3
      );
      const angle = random() * Math.PI * 2;
      const out = 8 + random() * 30;
      bombVelocities.set(
        [Math.cos(angle) * out, 45 + random() * 45, Math.sin(angle) * out],
        i * 3
      );
    }
    eruption = 1;
  };

  const update = (dt: number, presence: number) => {
    group.visible = presence > 0.01;
    if (!group.visible) return;
    material.opacity = presence;
    hot.opacity = presence;
    nextEruption -= dt;
    if (nextEruption <= 0) {
      erupt();
      nextEruption = 4 + random() * 4;
    }
    eruption = Math.max(0, eruption - dt * 0.35);
    glow.material.opacity =
      presence *
      (0.45 + 0.55 * eruption + Math.sin(performance.now() / 300) * 0.05);
    bombMaterial.opacity = presence * Math.min(1, eruption * 2);
    for (let i = 0; i < bombCount; i++) {
      const v = i * 3;
      bombVelocities[v + 1] = (bombVelocities[v + 1] ?? 0) - 40 * dt;
      for (let c = 0; c < 3; c++) {
        bombPositions[v + c] =
          (bombPositions[v + c] ?? 0) + (bombVelocities[v + c] ?? 0) * dt;
      }
    }
    bombs.getAttribute('position').needsUpdate = true;

    for (const puff of puffs) {
      puff.age += dt * (1 + eruption * 0.8);
      if (puff.age > puff.life) {
        puff.age -= puff.life;
        puff.drift = random() - 0.5;
      }
      const t = puff.age / puff.life;
      puff.sprite.position.set(
        puff.drift * 30 + t * 90,
        115 + t * 210,
        puff.drift * 20
      );
      const size = 40 + t * 170;
      puff.sprite.scale.set(size, size, 1);
      const spriteMaterial = puff.sprite.material;
      spriteMaterial.opacity = presence * Math.min(1, t * 6) * (1 - t) * 0.9;
      // Lit by lava from below, darker as it rises.
      spriteMaterial.color.setRGB(
        0.42 - t * 0.2 + (1 - t) * 0.25,
        0.3 - t * 0.12,
        0.27 - t * 0.1
      );
    }
  };
  return { group, update };
};

/** Floating embers and ash, or low mist, kept around the camera. */
const createDrift = (
  count: number,
  color: Color,
  size: number,
  glowing: boolean,
  rise: number
) => {
  const positions = new Float32Array(count * 3);
  const random = seeded(count + size * 100);
  const place = (i: number, anywhere: boolean) => {
    positions[i * 3] = (random() - 0.5) * 60;
    positions[i * 3 + 1] = anywhere ? random() * 16 : rise > 0 ? 0 : 16;
    positions[i * 3 + 2] = -random() * 90 + 10;
  };
  for (let i = 0; i < count; i++) place(i, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new PointsMaterial({
    map: softTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', false),
    color,
    size,
    transparent: true,
    depthWrite: false,
    blending: glowing ? AdditiveBlending : NormalBlending,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  let clock = 0;
  const update = (
    dt: number,
    scroll: number,
    focus: Vector3,
    presence: number
  ) => {
    points.visible = presence > 0.01;
    if (!points.visible) return;
    material.opacity = presence;
    clock += dt;
    points.position.set(focus.x, 0, 0);
    for (let i = 0; i < count; i++) {
      const p = i * 3;
      const sway = Math.sin(clock * 1.3 + i) * 0.6;
      positions[p] = (positions[p] ?? 0) + sway * dt;
      positions[p + 1] =
        (positions[p + 1] ?? 0) + rise * (0.6 + (i % 5) * 0.15) * dt;
      positions[p + 2] = (positions[p + 2] ?? 0) + scroll * dt;
      const y = positions[p + 1] ?? 0;
      if ((positions[p + 2] ?? 0) > 12 || y > 18 || y < -0.5) place(i, false);
    }
    geometry.getAttribute('position').needsUpdate = true;
  };
  return { points, update };
};

// ---------------------------------------------------------------- chunks

type Layer = {
  meshes: InstancedMesh[];
  /** Picks a spot and size for one copy, or null to skip it. */
  key: keyof Biome['scenery'];
};

type Chunk = {
  index: number;
  biome: BiomeName;
  group: Group;
  ground: Mesh;
  lava: Mesh;
  layers: Layer[];
};

export const createWorld = (
  scene: Scene,
  renderer: WebGLRenderer,
  assets: Assets
) => {
  const fog = new Fog(0xdde3e8, 60, 330);
  scene.fog = fog;

  const sky = createSky();
  scene.add(sky.mesh);
  const skies: Record<SkyName, SkyInfo> = {
    valley: readSky(assets.skies.valley),
    forest: readSky(assets.skies.forest),
    volcano: readSky(assets.skies.volcano),
  };

  const pmrem = new PMREMGenerator(renderer);
  const environments = new Map<SkyName, Texture>();
  const environmentFor = (name: SkyName) => {
    let texture = environments.get(name);
    if (!texture) {
      texture = pmrem.fromEquirectangular(assets.skies[name]).texture;
      environments.set(name, texture);
    }
    return texture;
  };

  const hemisphere = new HemisphereLight(0xffffff, 0x444444, 1);
  const sun = new DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.camera.left = -38;
  sun.shadow.camera.right = 38;
  sun.shadow.camera.top = 38;
  sun.shadow.camera.bottom = -38;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.normalBias = 0.05;
  sun.shadow.bias = -0.0004;
  scene.add(hemisphere, sun, sun.target);

  const mountains = createMountains();
  scene.add(mountains.group);
  const volcano = createVolcano(assets.grounds.rock);
  scene.add(volcano.group);
  const embers = createDrift(260, new Color(3, 0.9, 0.2), 0.32, true, 1.6);
  const ash = createDrift(380, new Color(0.55, 0.5, 0.48), 0.16, false, -1.1);
  scene.add(embers.points, ash.points);

  const grounds = Object.fromEntries(
    BIOME_NAMES.map((name) => {
      const biome = BIOMES[name];
      return [
        name,
        groundMaterial(
          assets.grounds[biome.sideGround],
          assets.grounds[biome.pathGround],
          biome
        ),
      ];
    })
  );
  const groundOf = (name: BiomeName) => {
    const ground = grounds[name];
    if (!ground) throw new Error(`No ground for ${name}`);
    return ground;
  };
  const lava = lavaMaterial();
  const plants = createPlantMaterials(assets.grounds.bark);

  const firShapes = [conifer(11), conifer(29)];
  const leafShape = broadleaf(5);
  const charredShape = charredTree(3);
  const grassShape = tuft(false);
  const fernShape = tuft(true);

  const instanced = (
    geometry: Geometry,
    material: Material,
    capacity: number,
    shadows: boolean
  ) => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.count = 0;
    return mesh;
  };

  const capacity = (key: keyof Biome['scenery']) =>
    Math.max(...BIOME_NAMES.map((name) => BIOMES[name].scenery[key]));

  const createChunk = (): Chunk => {
    const group = new Group();
    const ground = new Mesh(groundGeometry(), groundOf('valley').material);
    ground.receiveShadow = true;
    const river = new Mesh(new PlaneGeometry(250, 7), lava);
    river.rotation.x = -Math.PI / 2;
    river.position.y = 0.05;
    group.add(ground, river);
    const firs = capacity('firs');
    const layers: Layer[] = [
      {
        key: 'firs',
        meshes: firShapes.flatMap((shape) => [
          instanced(shape.wood, plants.wood, firs, true),
          instanced(shape.foliage, plants.needles, firs, true),
        ]),
      },
      {
        key: 'broadleaves',
        meshes: [
          instanced(leafShape.wood, plants.wood, capacity('broadleaves'), true),
          instanced(
            leafShape.foliage,
            plants.leaves,
            capacity('broadleaves'),
            true
          ),
        ],
      },
      {
        key: 'charred',
        meshes: [
          instanced(charredShape, plants.charred, capacity('charred'), true),
        ],
      },
      {
        key: 'grass',
        meshes: [instanced(grassShape, plants.grass, capacity('grass'), false)],
      },
      {
        key: 'flowers',
        meshes: [
          instanced(grassShape, plants.flowers, capacity('flowers'), false),
        ],
      },
      {
        key: 'ferns',
        meshes: [instanced(fernShape, plants.fern, capacity('ferns'), false)],
      },
      {
        key: 'logs',
        meshes: [
          instanced(
            assets.log.geometry,
            assets.log.material,
            capacity('logs'),
            true
          ),
        ],
      },
      {
        key: 'rocks',
        meshes: assets.rocks
          .slice(0, 4)
          .map((rock) =>
            instanced(rock.geometry, rock.material, capacity('rocks'), true)
          ),
      },
    ];
    for (const layer of layers) group.add(...layer.meshes);
    scene.add(group);
    // Not placed yet; NaN never matches a wanted stretch of land.
    return {
      index: Number.NaN,
      biome: 'valley',
      group,
      ground,
      lava: river,
      layers,
    };
  };

  const marker = new Object3D();
  const tint = new Color();

  /** Where things go: away from the path, nearer for small plants. */
  const SPREAD: Record<
    keyof Biome['scenery'],
    [number, number, number, number]
  > = {
    // [nearest, farthest, smallest, largest]
    firs: [11, 95, 0.75, 1.35],
    broadleaves: [11, 70, 0.8, 1.3],
    charred: [10, 70, 0.7, 1.3],
    grass: [TRAIL_HALF_WIDTH + 1.2, 40, 0.8, 1.6],
    flowers: [TRAIL_HALF_WIDTH + 1.5, 30, 0.7, 1.2],
    ferns: [TRAIL_HALF_WIDTH + 1.5, 30, 0.7, 1.4],
    logs: [9, 30, 0.8, 1.2],
    rocks: [9, 60, 0.5, 2.2],
    lavaRiverChance: [0, 0, 0, 0],
  };

  const dress = (chunk: Chunk, index: number, biomeName: BiomeName) => {
    const biome = BIOMES[biomeName];
    const random = seeded(index * 7919 + BIOME_NAMES.indexOf(biomeName) * 131);
    const start = index * CHUNK_LENGTH;
    chunk.index = index;
    chunk.biome = biomeName;
    chunk.ground.material = groundOf(biomeName).material;
    buildGround(chunk.ground.geometry, start);

    chunk.lava.visible = random() < biome.scenery.lavaRiverChance;
    chunk.lava.position.z = -(6 + random() * (CHUNK_LENGTH - 12));

    for (const layer of chunk.layers) {
      const [near, far, small, large] = SPREAD[layer.key];
      const total = biome.scenery[layer.key];
      const counts = layer.meshes.map(() => 0);
      // Trees with two parts (wood, foliage) share placements.
      const parts = layer.key === 'firs' || layer.key === 'broadleaves' ? 2 : 1;
      const kinds = layer.meshes.length / parts;
      for (let n = 0; n < total; n++) {
        // Trees only grow behind the route; low plants grow on both sides,
        // but not past the camera.
        const tall =
          layer.key === 'firs' ||
          layer.key === 'broadleaves' ||
          layer.key === 'charred';
        const side = tall || random() < 0.6 ? -1 : 1;
        const reach = side > 0 ? Math.min(far, 12) : far;
        const x =
          side * (near + (Math.max(near, reach) - near) * random() ** 1.7);
        const along = random() * CHUNK_LENGTH;
        const y = terrainHeight(x, start + along);
        const size = small + (large - small) * random();
        marker.position.set(
          x,
          y - (layer.key === 'logs' ? 0.15 : 0.05),
          -along
        );
        marker.rotation.set(0, random() * Math.PI * 2, 0);
        marker.scale.setScalar(size);
        marker.updateMatrix();
        const kind = Math.floor(random() * kinds);
        tint.setHSL(0, 0, 0.82 + random() * 0.18);
        if (biomeName === 'volcano' && layer.key === 'rocks') {
          tint.setRGB(0.32, 0.27, 0.25);
        }
        for (let part = 0; part < parts; part++) {
          const mesh = layer.meshes[kind * parts + part];
          if (!mesh) continue;
          const slot = counts[kind * parts + part] ?? 0;
          mesh.setMatrixAt(slot, marker.matrix);
          mesh.setColorAt(slot, tint);
          counts[kind * parts + part] = slot + 1;
        }
      }
      layer.meshes.forEach((mesh, i) => {
        mesh.count = counts[i] ?? 0;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (mesh.count > 0) mesh.computeBoundingSphere();
      });
    }
  };

  const chunks = Array.from({ length: CHUNKS }, createChunk);
  let lastTime = Number.NaN;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const colorA = new Color();
  const colorB = new Color();
  const mixColor = (a: number | Color, b: number | Color, t: number) =>
    colorA.set(a).lerp(colorB.set(b), t);

  let previousDistance = 0;
  let clock = 0;

  const update = (
    state: GameState,
    dt: number,
    focus: Vector3,
    eye: Vector3
  ) => {
    // The sky is drawn behind everything, centred wherever the camera is.
    sky.mesh.position.copy(eye);
    clock += dt;
    const scroll = dt > 0 ? (state.distance - previousDistance) / dt : 0;
    previousDistance = state.distance;

    // A new run starts back in the valley.
    if (state.time < lastTime) {
      for (const chunk of chunks) chunk.index = Number.NaN;
    }
    lastTime = state.time;

    const speed = Math.max(8, scrollSpeed(state));
    const first = Math.floor((state.distance - 60) / CHUNK_LENGTH);
    const wanted = new Set<number>();
    for (let i = 0; i < CHUNKS; i++) wanted.add(first + i);
    const spare = chunks.filter((chunk) => !wanted.has(chunk.index));
    for (const index of wanted) {
      if (chunks.some((chunk) => chunk.index === index)) continue;
      const chunk = spare.pop();
      if (!chunk) break;
      const ahead = Math.max(0, index * CHUNK_LENGTH - state.distance);
      dress(chunk, index, biomeAt(state.time + ahead / speed));
    }
    for (const chunk of chunks) {
      chunk.group.position.z = -(chunk.index * CHUNK_LENGTH - state.distance);
    }

    const { from, to, amount } = biomeBlend(state.time);
    const a = BIOMES[from];
    const b = BIOMES[to];
    const weight = (name: BiomeName) =>
      (from === name ? 1 - amount : 0) + (to === name ? amount : 0);

    const skyA = skies[a.sky];
    const skyB = skies[b.sky];
    const u = sky.uniforms;
    if (u.skyA) u.skyA.value = assets.skies[a.sky];
    if (u.skyB) u.skyB.value = assets.skies[b.sky];
    if (u.yawA) u.yawA.value = skyA.yaw;
    if (u.yawB) u.yawB.value = skyB.yaw;
    u.tintA?.value.set(...a.skyTint);
    u.tintB?.value.set(...b.skyTint);
    if (u.blend) u.blend.value = amount;
    const glow = lerp(a.horizonGlow, b.horizonGlow, amount);
    if (u.glow) u.glow.value = glow;

    const hazeOf = (biome: Biome, info: SkyInfo) =>
      info.horizon
        .clone()
        .multiply(new Color(...biome.skyTint))
        .add(GLOW.clone().multiplyScalar(biome.horizonGlow * 0.45));
    fog.color.copy(hazeOf(a, skyA).lerp(hazeOf(b, skyB), amount));
    u.haze?.value.copy(fog.color);
    fog.near = lerp(a.fogNear, b.fogNear, amount);
    fog.far = lerp(a.fogFar, b.fogFar, amount);

    sun.color.copy(mixColor(a.sunColor, b.sunColor, amount));
    sun.intensity = lerp(a.sunIntensity, b.sunIntensity, amount);
    const sunDirection = skyA.sun.clone().lerp(skyB.sun, amount).normalize();
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunDirection, 100);
    hemisphere.color.copy(mixColor(a.skyLight, b.skyLight, amount));
    hemisphere.groundColor.copy(mixColor(a.groundLight, b.groundLight, amount));
    hemisphere.intensity = lerp(a.ambient, b.ambient, amount);

    const main = amount < 0.5 ? a : b;
    scene.environment = environmentFor(main.sky);
    scene.environmentRotation.y = skies[main.sky].yaw;
    scene.environmentIntensity = lerp(a.reflections, b.reflections, amount);

    mountains.material.color.copy(
      mixColor(a.mountainTint, b.mountainTint, amount)
    );
    mountains.material.opacity = lerp(
      a.mountainOpacity,
      b.mountainOpacity,
      amount
    );
    mountains.group.visible = mountains.material.opacity > 0.01;
    mountains.group.position.x = focus.x * 0.9;

    const fire = weight('volcano');
    // The volcano looms closer as the run goes on.
    const approach = Math.min(1, Math.max(0, (state.time - 46) / 29));
    volcano.group.position.set(-380, -10, -360 + approach * 180);
    volcano.update(dt, fire);
    embers.update(dt, scroll, focus, fire);
    ash.update(dt, scroll, focus, fire * 0.8);

    for (const name of BIOME_NAMES) {
      const time = groundOf(name).uniforms.time;
      time.value = clock;
    }
    if (lava.uniforms.time) lava.uniforms.time.value = clock;
  };

  return {
    update,
    setShadows: (size: number) => {
      sun.castShadow = size > 0;
      if (size > 0 && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
    },
  };
};
