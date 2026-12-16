/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aimTarget,
  createState,
  dragonCenter,
  dragonSize,
  IDLE_INPUT,
  isWindingUp,
  MAX_FIRE,
  MAX_HEARTS,
  MAX_Y,
  RUN_SECONDS,
  scrollSpeed,
  SHOOT_FROM_Z,
  step,
  WINDUP_SECONDS,
  type Enemy,
  type Food,
  type GameState,
  type Input,
} from './sim.ts';

const DT = 1 / 60;

const emptyWorld = () => {
  const state = createState();
  state.nextFood = Infinity;
  state.nextEnemy = Infinity;
  return state;
};

const camp = (z: number): Enemy => ({
  kind: 'camp',
  x: 0,
  y: 0,
  baseY: 0,
  z,
  hp: 40,
  reload: 99,
  age: 0,
  burning: false,
});

const sheepAtDragon = (state: GameState): Food => ({
  kind: 'sheep',
  ...dragonCenter(state),
  vx: 0,
  vy: 0,
  vz: 0,
  age: 0,
});

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const run = (state: GameState, input: Partial<Input>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    step(state, { ...IDLE_INPUT, ...input }, DT);
  }
};

void test('starts on the ground, flaps into the air and lands safely', () => {
  const state = emptyWorld();
  run(state, {}, 0.2);
  assert.equal(state.dragon.grounded, true);
  run(state, { flapHeld: true }, 0.6);
  assert.equal(state.dragon.grounded, false);
  assert.ok(state.dragon.y > 1);
  run(state, {}, 3);
  assert.equal(state.dragon.grounded, true);
  assert.equal(state.dragon.hearts, MAX_HEARTS);
});

void test('diving drops faster than falling', () => {
  const falling = emptyWorld();
  const diving = emptyWorld();
  falling.dragon.y = diving.dragon.y = 8;
  falling.dragon.grounded = diving.dragon.grounded = false;
  step(diving, { ...IDLE_INPUT, divePressed: true }, DT);
  step(falling, IDLE_INPUT, DT);
  run(diving, {}, 0.2);
  run(falling, {}, 0.2);
  assert.ok(diving.dragon.y < falling.dragon.y - 2);
});

void test('eating fills the Fire Meter, scores and grows the dragon', () => {
  const state = emptyWorld();
  const { fire } = state.dragon;
  state.foods.push(sheepAtDragon(state));
  step(state, IDLE_INPUT, DT);
  assert.equal(state.foods.length, 0);
  assert.equal(state.dragon.fire, fire + 20);
  assert.equal(state.score, 25);
  assert.ok(dragonSize(state) > 1);

  state.dragon.fire = MAX_FIRE - 1;
  state.foods.push(sheepAtDragon(state));
  step(state, IDLE_INPUT, DT);
  assert.equal(state.dragon.fire, MAX_FIRE);
});

void test('a tap fires one shot and never starts the beam', () => {
  const state = emptyWorld();
  const { fire } = state.dragon;
  step(state, { ...IDLE_INPUT, fireHeld: true }, DT);
  assert.equal(state.shots.length, 0);
  step(state, IDLE_INPUT, DT);
  assert.equal(state.shots.length, 1);
  assert.equal(state.dragon.breathing, false);
  assert.ok(state.dragon.fire < fire);
  run(state, {}, 0.3);
  assert.equal(state.shots.length, 1);
});

void test('a long press makes a beam, without a shot on release', () => {
  const state = emptyWorld();
  const { fire } = state.dragon;
  run(state, { fireHeld: true }, 0.6);
  assert.equal(state.dragon.breathing, true);
  assert.ok(state.dragon.fire < fire - 8);
  step(state, IDLE_INPUT, DT);
  assert.equal(state.dragon.breathing, false);
  assert.equal(state.shots.length, 0);
});

void test('the beam burns a distant camp, which drops food', () => {
  const state = emptyWorld();
  state.enemies.push(camp(30));
  run(state, { fireHeld: true }, 0.8);
  assert.equal(state.kills, 1);
  assert.equal(state.foods.length, 2);
  assert.equal(state.score, 100);
});

void test('shots lead a moving target and hit it', () => {
  const state = emptyWorld();
  state.dragon.y = 6;
  state.enemies.push(camp(30));
  for (let i = 0; i < 2; i++) {
    step(state, { ...IDLE_INPUT, fireHeld: true }, DT);
    step(state, IDLE_INPUT, DT);
  }
  run(state, {}, 1);
  assert.equal(state.kills, 1);
});

void test('aim ignores enemies behind the dragon', () => {
  const state = emptyWorld();
  state.enemies.push(camp(-5));
  assert.equal(aimTarget(state), null);
});

void test('an empty meter gives no beam and no shots', () => {
  const state = emptyWorld();
  state.dragon.fire = 0;
  run(state, { fireHeld: true }, 0.5);
  assert.equal(state.dragon.breathing, false);
  step(state, IDLE_INPUT, DT);
  step(state, { ...IDLE_INPUT, fireHeld: true }, DT);
  step(state, IDLE_INPUT, DT);
  assert.equal(state.shots.length, 0);
});

void test('a hit costs one heart, then gives brief protection', () => {
  const state = emptyWorld();
  state.enemies.push(camp(0));
  step(state, IDLE_INPUT, DT);
  step(state, IDLE_INPUT, DT);
  assert.equal(state.dragon.hearts, MAX_HEARTS - 1);
});

void test('losing the last heart ends the run', () => {
  const state = emptyWorld();
  state.dragon.hearts = 1;
  state.enemies.push(camp(0));
  step(state, IDLE_INPUT, DT);
  assert.equal(state.ended, 'defeated');
});

void test('enemies always wind up before they shoot', () => {
  const state = emptyWorld();
  const enemy = camp(SHOOT_FROM_Z + 1);
  enemy.reload = 0;
  state.enemies.push(enemy);
  let warned = false;
  while (state.projectiles.length === 0 && enemy.z > 0) {
    step(state, IDLE_INPUT, DT);
    if (isWindingUp(enemy)) warned = true;
    if (state.projectiles.length > 0) break;
  }
  assert.equal(state.projectiles.length, 1);
  assert.ok(warned);
  assert.ok(
    enemy.z < SHOOT_FROM_Z - scrollSpeed(state) * (WINDUP_SECONDS - 0.05)
  );
});

void test('a run stops at the time limit', () => {
  const state = emptyWorld();
  run(state, {}, RUN_SECONDS + 1);
  assert.equal(state.ended, 'time');
});

/** Chases food and beams what is in front of it, but never dodges. */
const playSimpleBot = (seed: number) => {
  const random = seeded(seed);
  const state = createState();
  let held = false;
  while (!state.ended) {
    const food = state.foods
      .filter((f) => f.z > 2)
      .sort((a, b) => a.z - b.z)[0];
    const goalY = Math.max(0, (food?.y ?? 3) - 1);
    const flap = state.dragon.y + state.dragon.vy * 0.15 < goalY;
    step(
      state,
      {
        ...IDLE_INPUT,
        flapHeld: flap,
        flapPressed: flap && !held,
        fireHeld: aimTarget(state) !== null,
      },
      DT,
      random
    );
    held = flap;
    assert.ok(Number.isFinite(state.dragon.x + state.dragon.y + state.score));
    assert.ok(state.dragon.fire >= 0 && state.dragon.fire <= MAX_FIRE);
  }
  return state;
};

/** Like a careful player: hops ground enemies and moves away from shots. */
const playDodgingBot = (seed: number) => {
  const random = seeded(seed);
  const state = createState();
  let held = false;
  while (!state.ended) {
    const body = dragonCenter(state);
    const food = state.foods
      .filter((f) => f.z > 2)
      .sort((a, b) => a.z - b.z)[0];
    let goalY = Math.max(0, (food?.y ?? 3) - 1);
    const groundThreat = state.enemies.some(
      (e) => e.kind !== 'airship' && e.z > -2 && e.z < 9
    );
    if (groundThreat) goalY = Math.max(goalY, 3.5);
    for (const p of state.projectiles) {
      const arrives = p.z / -p.vz;
      if (arrives < 0 || arrives > 0.7) continue;
      const fall = p.kind === 'boulder' ? 6 * arrives * arrives : 0;
      const atY = p.y + p.vy * arrives - fall;
      if (Math.abs(atY - body.y) < 2.2) {
        goalY = atY > body.y || atY > 6 ? 0 : MAX_Y;
        if (groundThreat) goalY = MAX_Y;
      }
    }
    const flap = state.dragon.y + state.dragon.vy * 0.15 < goalY;
    step(
      state,
      {
        ...IDLE_INPUT,
        flapHeld: flap,
        flapPressed: flap && !held,
        fireHeld: aimTarget(state) !== null,
      },
      DT,
      random
    );
    held = flap;
  }
  return state;
};

void test('a careful player usually lives to the end', (t) => {
  const runs = Array.from({ length: 40 }, (_, i) => playDodgingBot(i + 1));
  const finished = runs.filter((s) => s.ended === 'time').length;
  const time = runs.reduce((sum, s) => sum + s.time, 0) / runs.length;
  const score = runs.reduce((sum, s) => sum + s.score, 0) / runs.length;
  t.diagnostic(
    `dodging bot: ${time.toFixed(0)}s, ${score.toFixed(0)} points, ${finished}/40 finished`
  );
  assert.ok(time > 45);
});

void test('full runs work: food keeps the fire going and kills happen', (t) => {
  const runs = Array.from({ length: 40 }, (_, i) => playSimpleBot(i + 1));
  const average = (pick: (s: GameState) => number) =>
    runs.reduce((sum, s) => sum + pick(s), 0) / runs.length;
  t.diagnostic(
    `bot averages: ${average((s) => s.time).toFixed(0)}s, ` +
      `${average((s) => s.score).toFixed(0)} points, ` +
      `${average((s) => s.kills).toFixed(1)} kills, ` +
      `size ${average(dragonSize).toFixed(2)}, ` +
      `${runs.filter((s) => s.ended === 'time').length}/40 finished`
  );
  assert.ok(average((s) => s.kills) > 2);
  assert.ok(average((s) => s.time) > 20);
});
