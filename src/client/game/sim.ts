/**
 * Game rules only: no DOM, three.js or React, so it can be unit tested.
 *
 * Units are roughly metres. The game is seen from the side: y is height
 * above the ground and z is distance ahead of the dragon, to the right on
 * screen. The dragon stays at z = 0 and the world comes toward it. All play
 * happens on one line, x = 0; x is kept so effects can scatter sideways.
 */

export const RUN_SECONDS = 75;
export const MAX_FIRE = 100;
export const MAX_HEARTS = 3;
export const MAX_Y = 10;
export const SPAWN_Z = 70;
/** Enemies only shoot from inside this stretch, which is on screen. */
export const SHOOT_FROM_Z = 42;
const SHOOT_UNTIL_Z = 7;
/** How long an enemy visibly gets ready before each shot. */
export const WINDUP_SECONDS = 0.8;
export const BEAM_RANGE = 34;

const GRAVITY = 20;
const FLAP_IMPULSE = 6;
const HOLD_LIFT = 44;
const MAX_RISE = 9;
const MAX_FALL = 11;
const DIVE_SPEED = 25;
const DIVE_SECONDS = 0.35;
const INVULNERABLE_SECONDS = 1.3;
const FULL_GROWTH_FOOD = 700;
const MAX_EXTRA_SIZE = 0.8;

/** Holding FIRE longer than this turns a single shot into the beam. */
const BEAM_AFTER_SECONDS = 0.18;
const BEAM_DRAIN = 32;
const BEAM_DAMAGE = 95;
const BEAM_RADIUS = 0.8;
const FIRE_TO_IGNITE = 6;
const SHOT_COST = 6;
const SHOT_DAMAGE = 20;
const SHOT_SPEED = 55;
const SHOT_RADIUS = 0.9;
const MAX_AIM_ANGLE = 1.1;
const PROJECTILE_GRAVITY = 9;

export type Vec3 = { x: number; y: number; z: number };

export type FoodKind = 'sheep' | 'fish' | 'fruit' | 'roast';
export type EnemyKind = 'camp' | 'catapult' | 'airship';
export type ProjectileKind = 'arrow' | 'boulder' | 'cannonball';

export const FOOD: Record<
  FoodKind,
  { fire: number; score: number; radius: number }
> = {
  sheep: { fire: 20, score: 25, radius: 0.9 },
  fish: { fire: 14, score: 20, radius: 0.8 },
  fruit: { fire: 9, score: 10, radius: 0.7 },
  roast: { fire: 10, score: 15, radius: 0.6 },
};

/** `height` is where the middle of the enemy sits above its base. */
export const ENEMY: Record<
  EnemyKind,
  {
    hp: number;
    score: number;
    radius: number;
    height: number;
    drops: number;
    reload: number;
  }
> = {
  camp: { hp: 40, score: 100, radius: 1.7, height: 1.1, drops: 2, reload: 1.9 },
  catapult: {
    hp: 60,
    score: 150,
    radius: 1.7,
    height: 1.2,
    drops: 3,
    reload: 2.3,
  },
  airship: { hp: 95, score: 250, radius: 2.4, height: 0, drops: 4, reload: 2 },
};

export type Food = Vec3 & {
  kind: FoodKind;
  vx: number;
  vy: number;
  vz: number;
  age: number;
};

export type Enemy = Vec3 & {
  kind: EnemyKind;
  baseY: number;
  hp: number;
  reload: number;
  age: number;
  burning: boolean;
};

export type Projectile = Vec3 & {
  kind: ProjectileKind;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
};

export type Shot = Vec3 & {
  vx: number;
  vy: number;
  vz: number;
  age: number;
};

export type GameEvent =
  | (Vec3 & { type: 'eat' | 'kill'; score: number })
  | (Vec3 & { type: 'hurt' | 'shot' | 'hit' });

export type Input = {
  /** Finger or key is down: keep beating wings. */
  flapHeld: boolean;
  /** True only on the step where a new press began. */
  flapPressed: boolean;
  /** True only on the step where a dive was requested. */
  divePressed: boolean;
  /** Tap for one shot, hold for the beam. */
  fireHeld: boolean;
};

export const IDLE_INPUT: Input = {
  flapHeld: false,
  flapPressed: false,
  divePressed: false,
  fireHeld: false,
};

export type EndReason = 'time' | 'defeated';

export type GameState = {
  time: number;
  distance: number;
  score: number;
  kills: number;
  eaten: number;
  ended: EndReason | null;
  dragon: {
    x: number;
    /** Height of the feet above the ground. */
    y: number;
    vx: number;
    vy: number;
    grounded: boolean;
    diveTime: number;
    hearts: number;
    invulnerable: number;
    fire: number;
    fireHoldTime: number;
    breathing: boolean;
  };
  foods: Food[];
  enemies: Enemy[];
  projectiles: Projectile[];
  shots: Shot[];
  nextFood: number;
  nextEnemy: number;
  /** What happened during the last step, for effects. */
  events: GameEvent[];
};

export const createState = (): GameState => ({
  time: 0,
  distance: 0,
  score: 0,
  kills: 0,
  eaten: 0,
  ended: null,
  dragon: {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    grounded: true,
    diveTime: 0,
    hearts: MAX_HEARTS,
    invulnerable: 0,
    fire: 40,
    fireHoldTime: 0,
    breathing: false,
  },
  foods: [],
  enemies: [],
  projectiles: [],
  shots: [],
  nextFood: 0,
  nextEnemy: 4,
  events: [],
});

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const distanceBetween = (a: Vec3, b: Vec3) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** 1 for a hatchling, up to 1.8 when fully grown. */
export const dragonSize = (state: GameState) =>
  1 + MAX_EXTRA_SIZE * Math.min(1, state.eaten / FULL_GROWTH_FOOD);

export const dragonRadius = (state: GameState) => 0.8 * dragonSize(state);

export const dragonCenter = (state: GameState): Vec3 => ({
  x: state.dragon.x,
  y: state.dragon.y + 0.9 * dragonSize(state),
  z: 0,
});

export const mouthPosition = (state: GameState): Vec3 => ({
  x: state.dragon.x,
  y: state.dragon.y + 1.25 * dragonSize(state),
  z: 1.65 * dragonSize(state),
});

/** 0 at the start of a run, 1 at the end. */
const runProgress = (state: GameState) => Math.min(1, state.time / RUN_SECONDS);

export const scrollSpeed = (state: GameState) => 12 + 7 * runProgress(state);

/** True while an enemy is visibly getting ready to shoot. */
export const isWindingUp = (enemy: Enemy) =>
  enemy.reload < WINDUP_SECONDS &&
  enemy.z < SHOOT_FROM_Z &&
  enemy.z > SHOOT_UNTIL_Z;

export const enemyCenter = (enemy: Enemy): Vec3 => ({
  x: enemy.x,
  y: enemy.y + ENEMY[enemy.kind].height,
  z: enemy.z,
});

/** The closest enemy ahead that the dragon can turn its head toward. */
export const aimTarget = (state: GameState): Enemy | null => {
  const mouth = mouthPosition(state);
  let best: Enemy | null = null;
  for (const enemy of state.enemies) {
    const center = enemyCenter(enemy);
    const ahead = center.z - mouth.z;
    if (ahead < 1 || ahead > BEAM_RANGE) continue;
    const aside = Math.hypot(center.x - mouth.x, center.y - mouth.y);
    if (Math.atan2(aside, ahead) > MAX_AIM_ANGLE) continue;
    if (!best || enemy.z < best.z) best = enemy;
  }
  return best;
};

/** The beam is one straight line, pointed at the target if there is one. */
export const beamLine = (state: GameState) => {
  const from = mouthPosition(state);
  const target = aimTarget(state);
  const aim = target
    ? enemyCenter(target)
    : { x: from.x, y: from.y, z: from.z + BEAM_RANGE };
  const length = Math.max(0.001, distanceBetween(from, aim));
  const direction = {
    x: (aim.x - from.x) / length,
    y: (aim.y - from.y) / length,
    z: (aim.z - from.z) / length,
  };
  // Stop at the ground instead of passing through it.
  const toGround =
    direction.y < -0.001 ? from.y / -direction.y : Number.POSITIVE_INFINITY;
  return {
    from,
    direction,
    length: Math.min(BEAM_RANGE, toGround),
    radius: BEAM_RADIUS * (0.8 + 0.2 * dragonSize(state)),
  };
};

const touchesBeam = (
  beam: ReturnType<typeof beamLine>,
  point: Vec3,
  radius: number
) => {
  const dx = point.x - beam.from.x;
  const dy = point.y - beam.from.y;
  const dz = point.z - beam.from.z;
  const { direction } = beam;
  const along = clamp(
    dx * direction.x + dy * direction.y + dz * direction.z,
    0,
    beam.length
  );
  return (
    Math.hypot(
      dx - direction.x * along,
      dy - direction.y * along,
      dz - direction.z * along
    ) <
    radius + beam.radius
  );
};

const spawnFood = (state: GameState, random: () => number) => {
  const x = 0;
  const roll = random();
  const still = { vx: 0, vy: 0, vz: 0, age: random() * 3 };
  if (roll < 0.35) {
    state.foods.push({ kind: 'sheep', x, y: 0.7, z: SPAWN_Z, ...still });
  } else if (roll < 0.55) {
    state.foods.push({ kind: 'fish', x, y: 0, z: SPAWN_Z, ...still });
  } else {
    // Fruit comes in sloping rows so there is a line to follow.
    const y = 1.5 + random() * 6.5;
    const slope = (random() * 2 - 1) * 0.7;
    const count = 3 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      state.foods.push({
        kind: 'fruit',
        x,
        y: clamp(y + slope * i, 1.2, MAX_Y - 0.5),
        z: SPAWN_Z + i * 3,
        ...still,
      });
    }
  }
};

const spawnEnemy = (state: GameState, random: () => number) => {
  const roll = random();
  // Introduce one enemy type at a time.
  const kind: EnemyKind =
    state.time > 26 && roll < 0.35
      ? 'airship'
      : state.time > 12 && roll < 0.65
        ? 'catapult'
        : 'camp';
  const y = kind === 'airship' ? 5 + random() * 3.5 : 0;
  state.enemies.push({
    kind,
    x: 0,
    y,
    baseY: y,
    z: SPAWN_Z,
    hp: ENEMY[kind].hp,
    reload: WINDUP_SECONDS + random() * 0.6,
    age: 0,
    burning: false,
  });
};

const shootAtDragon = (state: GameState, enemy: Enemy) => {
  const from = enemyCenter(enemy);
  const aim = dragonCenter(state);
  const closing =
    enemy.kind === 'camp' ? 30 : enemy.kind === 'catapult' ? 22 : 26;
  const flight = from.z / closing;
  const drop = enemy.kind === 'catapult' ? PROJECTILE_GRAVITY : 0;
  state.projectiles.push({
    kind:
      enemy.kind === 'camp'
        ? 'arrow'
        : enemy.kind === 'catapult'
          ? 'boulder'
          : 'cannonball',
    ...from,
    vx: (aim.x - from.x) / flight,
    vy: (aim.y - from.y + 0.5 * drop * flight * flight) / flight,
    vz: -closing,
    radius: enemy.kind === 'camp' ? 0.2 : 0.5,
  });
};

const hurtDragon = (state: GameState) => {
  const { dragon } = state;
  if (dragon.invulnerable > 0 || state.ended) return;
  dragon.hearts -= 1;
  dragon.invulnerable = INVULNERABLE_SECONDS;
  state.events.push({ type: 'hurt', ...dragonCenter(state) });
  if (dragon.hearts <= 0) state.ended = 'defeated';
};

const moveDragon = (state: GameState, input: Input, dt: number) => {
  const { dragon } = state;
  dragon.invulnerable = Math.max(0, dragon.invulnerable - dt);

  if (input.divePressed && !dragon.grounded) dragon.diveTime = DIVE_SECONDS;
  else if (input.flapPressed) dragon.diveTime = 0;

  if (dragon.diveTime > 0) {
    dragon.diveTime -= dt;
    dragon.vy = -DIVE_SPEED;
  } else {
    if (input.flapPressed) dragon.vy = Math.max(dragon.vy, FLAP_IMPULSE);
    dragon.vy += ((input.flapHeld ? HOLD_LIFT : 0) - GRAVITY) * dt;
    dragon.vy = clamp(dragon.vy, -MAX_FALL, MAX_RISE);
  }

  dragon.y += dragon.vy * dt;
  if (dragon.y > MAX_Y) {
    dragon.y = MAX_Y;
    dragon.vy = Math.min(0, dragon.vy);
  }
  // Landing is safe: the dragon simply runs.
  dragon.grounded = dragon.y <= 0;
  if (dragon.grounded) {
    dragon.y = 0;
    dragon.vy = Math.max(0, dragon.vy);
    dragon.diveTime = 0;
  }
};

const shootFireball = (state: GameState) => {
  const { dragon } = state;
  if (dragon.fire < SHOT_COST) return;
  dragon.fire -= SHOT_COST;
  const from = mouthPosition(state);
  const target = aimTarget(state);
  const aim = target
    ? enemyCenter(target)
    : { x: from.x, y: from.y, z: from.z + BEAM_RANGE };
  // Lead the target: it keeps moving while the shot is in the air.
  if (target) {
    const flight = distanceBetween(from, aim) / (SHOT_SPEED + 20);
    aim.z = Math.max(from.z + 0.5, aim.z - scrollSpeed(state) * flight);
  }
  const length = Math.max(0.001, distanceBetween(from, aim));
  state.shots.push({
    ...from,
    vx: ((aim.x - from.x) / length) * SHOT_SPEED,
    vy: ((aim.y - from.y) / length) * SHOT_SPEED,
    vz: ((aim.z - from.z) / length) * SHOT_SPEED,
    age: 0,
  });
  state.events.push({ type: 'shot', ...from });
};

const breatheFire = (state: GameState, input: Input, dt: number) => {
  const { dragon } = state;
  for (const enemy of state.enemies) enemy.burning = false;

  if (!input.fireHeld) {
    const wasTap =
      dragon.fireHoldTime > 0 && dragon.fireHoldTime < BEAM_AFTER_SECONDS;
    if (wasTap) shootFireball(state);
    dragon.fireHoldTime = 0;
    dragon.breathing = false;
    return;
  }

  dragon.fireHoldTime += dt;
  const needed = dragon.breathing ? 0 : FIRE_TO_IGNITE;
  dragon.breathing =
    dragon.fireHoldTime >= BEAM_AFTER_SECONDS && dragon.fire > needed;
  if (!dragon.breathing) return;

  dragon.fire = Math.max(0, dragon.fire - BEAM_DRAIN * dt);
  const beam = beamLine(state);
  const damage = BEAM_DAMAGE * dragonSize(state) * dt;
  for (const enemy of state.enemies) {
    const { radius } = ENEMY[enemy.kind];
    if (!touchesBeam(beam, enemyCenter(enemy), radius)) continue;
    enemy.burning = true;
    enemy.hp -= damage;
  }
  // Arrows are wooden, so the beam also works as a shield against them.
  state.projectiles = state.projectiles.filter(
    (p) => p.kind !== 'arrow' || !touchesBeam(beam, p, p.radius)
  );
};

const updateShots = (state: GameState, dt: number) => {
  state.shots = state.shots.filter((shot) => {
    shot.age += dt;
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.z += shot.vz * dt;
    for (const enemy of state.enemies) {
      const reach = ENEMY[enemy.kind].radius + SHOT_RADIUS;
      if (distanceBetween(shot, enemyCenter(enemy)) > reach) continue;
      enemy.hp -= SHOT_DAMAGE * dragonSize(state);
      state.events.push({ type: 'hit', x: shot.x, y: shot.y, z: shot.z });
      return false;
    }
    if (shot.y <= 0) {
      state.events.push({ type: 'hit', x: shot.x, y: 0.1, z: shot.z });
      return false;
    }
    return shot.z < SPAWN_Z * 0.75;
  });
};

const updateEnemies = (
  state: GameState,
  dt: number,
  scroll: number,
  random: () => number
) => {
  const radius = dragonRadius(state);
  const body = dragonCenter(state);
  state.enemies = state.enemies.filter((enemy) => {
    const stats = ENEMY[enemy.kind];
    const center = enemyCenter(enemy);
    if (enemy.hp <= 0) {
      state.score += stats.score;
      state.kills += 1;
      state.events.push({ type: 'kill', ...center, score: stats.score });
      for (let i = 0; i < stats.drops; i++) {
        state.foods.push({
          kind: 'roast',
          ...center,
          vx: (random() * 2 - 1) * 4,
          vy: 5 + random() * 4,
          vz: random() * 4,
          age: 0,
        });
      }
      return false;
    }

    enemy.age += dt;
    enemy.z -= scroll * dt;
    if (enemy.kind === 'airship') {
      enemy.y = enemy.baseY + Math.sin(enemy.age * 1.6) * 0.6;
    }

    enemy.reload -= dt;
    const inRange = enemy.z < SHOOT_FROM_Z && enemy.z > SHOOT_UNTIL_Z;
    // Never shoot without the full warning first.
    if (!inRange) enemy.reload = Math.max(enemy.reload, WINDUP_SECONDS);
    else if (enemy.reload <= 0) {
      shootAtDragon(state, enemy);
      // Early enemies are slow to fire again, so new players can learn.
      enemy.reload = stats.reload * (1.8 - 0.8 * runProgress(state));
    }

    if (distanceBetween(center, body) < radius * 0.8 + stats.radius * 0.6) {
      hurtDragon(state);
    }
    return enemy.z > -20;
  });
};

const updateProjectiles = (state: GameState, dt: number) => {
  const radius = dragonRadius(state);
  const body = dragonCenter(state);
  state.projectiles = state.projectiles.filter((p) => {
    if (p.kind === 'boulder') p.vy -= PROJECTILE_GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (distanceBetween(p, body) < radius * 0.9 + p.radius) {
      hurtDragon(state);
      return false;
    }
    return p.z > -20 && p.y > 0;
  });
};

const updateFoods = (state: GameState, dt: number, scroll: number) => {
  const { dragon } = state;
  const radius = dragonRadius(state);
  const body = dragonCenter(state);
  state.foods = state.foods.filter((food) => {
    const stats = FOOD[food.kind];
    food.age += dt;
    food.x += food.vx * dt;
    food.z += (food.vz - scroll) * dt;
    if (food.kind === 'fish') {
      // Leaps out of its pond, then disappears underwater for a moment.
      food.y = Math.sin(food.age * 2.6) * 3.4 - 0.4;
    } else if (food.kind === 'roast') {
      food.vy = Math.max(-6, food.vy - 14 * dt);
      food.y = Math.max(0.5, food.y + food.vy * dt);
      // Drops fly to the dragon once they are close.
      const gap = Math.max(0.1, distanceBetween(food, body));
      if (food.age > 0.3 && gap < 14) {
        const pull = Math.min(gap, 16 * dt);
        food.x += ((body.x - food.x) / gap) * pull;
        food.y += ((body.y - food.y) / gap) * pull;
      }
    }

    const underwater = food.kind === 'fish' && food.y < 0;
    const reach = radius + stats.radius + 0.35;
    if (!underwater && distanceBetween(food, body) < reach) {
      dragon.fire = Math.min(MAX_FIRE, dragon.fire + stats.fire);
      state.eaten += stats.fire;
      state.score += stats.score;
      state.events.push({
        type: 'eat',
        x: food.x,
        y: food.y,
        z: food.z,
        score: stats.score,
      });
      return false;
    }
    return food.z > -20;
  });
};

/** Advances the run by `dt` seconds, mutating `state`. */
export const step = (
  state: GameState,
  input: Input,
  dt: number,
  random: () => number = Math.random
) => {
  state.events = [];
  if (state.ended) return;

  state.time += dt;
  const scroll = scrollSpeed(state);
  state.distance += scroll * dt;

  moveDragon(state, input, dt);

  state.nextFood -= dt;
  if (state.nextFood <= 0) {
    spawnFood(state, random);
    state.nextFood = 0.7 + random() * 0.6;
  }
  state.nextEnemy -= dt;
  if (state.nextEnemy <= 0) {
    spawnEnemy(state, random);
    state.nextEnemy = 4.2 - 2.3 * runProgress(state) + random() * 0.8;
  }

  breatheFire(state, input, dt);
  updateShots(state, dt);
  updateEnemies(state, dt, scroll, random);
  updateProjectiles(state, dt);
  updateFoods(state, dt, scroll);

  if (!state.ended && state.time >= RUN_SECONDS) state.ended = 'time';
};
