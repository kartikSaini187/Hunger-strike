import { createRenderer } from './render';
import {
  createState,
  RUN_SECONDS,
  step,
  type EndReason,
  type GameState,
} from './sim';

const STEP_SECONDS = 1 / 60;
const DIVE_SWIPE_PIXELS = 32;
const DIVE_SWIPE_MILLISECONDS = 300;
const MENU_RUN_SPEED = 7;

export type RunResult = {
  score: number;
  kills: number;
  seconds: number;
  reason: EndReason;
};

export type Hud = {
  score: number;
  seconds: number;
  hearts: number;
  /** Whole percent, 0 to 100. */
  fire: number;
  breathing: boolean;
};

export type GameController = {
  start: () => void;
  setFire: (held: boolean) => void;
  destroy: () => void;
};

type Touch = {
  id: number;
  /** Start of the current swipe, which follows slow movement. */
  swipeY: number;
  swipeTime: number;
  dived: boolean;
};

const FLAP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
const DIVE_KEYS = ['ArrowDown', 'KeyS'];
const FIRE_KEYS = ['KeyF', 'KeyJ', 'Enter', 'ArrowRight', 'KeyD'];
const GAME_KEYS = [...FLAP_KEYS, ...DIVE_KEYS, ...FIRE_KEYS];

const readHud = (state: GameState): Hud => ({
  score: state.score,
  seconds: Math.max(0, Math.ceil(RUN_SECONDS - state.time)),
  hearts: state.dragon.hearts,
  fire: Math.round(state.dragon.fire),
  breathing: state.dragon.breathing,
});

const sameHud = (a: Hud, b: Hud) =>
  a.score === b.score &&
  a.seconds === b.seconds &&
  a.hearts === b.hearts &&
  a.fire === b.fire &&
  a.breathing === b.breathing;

/** Owns the frame loop and input, and connects the rules to the renderer. */
export const createGame = (
  canvas: HTMLCanvasElement,
  callbacks: {
    onHud: (hud: Hud) => void;
    onEnd: (result: RunResult) => void;
    onReady: () => void;
    onError: (error: unknown) => void;
  }
): GameController => {
  const renderer = createRenderer(canvas, {
    onReady: callbacks.onReady,
    onError: callbacks.onError,
  });
  const listeners = new AbortController();
  const { signal } = listeners;

  let state: GameState = createState();
  let hud = readHud(state);
  let playing = false;
  let frame = 0;
  let previousTime = 0;
  let pendingTime = 0;

  const keys = new Set<string>();
  let flapPressed = false;
  let divePressed = false;
  let fireButtonHeld = false;
  /** Remembers a tap that began and ended between two steps. */
  let firePressed = false;
  let touch: Touch | null = null;

  const anyKey = (codes: string[]) => codes.some((code) => keys.has(code));

  const releaseInput = () => {
    keys.clear();
    flapPressed = false;
    divePressed = false;
    fireButtonHeld = false;
    firePressed = false;
    touch = null;
  };

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (!playing || touch) return;
      canvas.setPointerCapture(event.pointerId);
      touch = {
        id: event.pointerId,
        swipeY: event.clientY,
        swipeTime: event.timeStamp,
        dived: false,
      };
      flapPressed = true;
    },
    { signal }
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!touch || touch.id !== event.pointerId) return;
      if (event.timeStamp - touch.swipeTime > DIVE_SWIPE_MILLISECONDS) {
        touch.swipeY = event.clientY;
        touch.swipeTime = event.timeStamp;
      } else if (
        !touch.dived &&
        event.clientY - touch.swipeY > DIVE_SWIPE_PIXELS
      ) {
        touch.dived = true;
        flapPressed = false;
        divePressed = true;
      }
    },
    { signal }
  );
  const endTouch = (event: PointerEvent) => {
    if (touch?.id !== event.pointerId) return;
    touch = null;
  };
  canvas.addEventListener('pointerup', endTouch, { signal });
  canvas.addEventListener('pointercancel', endTouch, { signal });

  window.addEventListener(
    'keydown',
    (event) => {
      if (!playing || !GAME_KEYS.includes(event.code)) return;
      event.preventDefault();
      if (event.repeat) return;
      keys.add(event.code);
      if (FLAP_KEYS.includes(event.code)) flapPressed = true;
      if (DIVE_KEYS.includes(event.code)) divePressed = true;
      if (FIRE_KEYS.includes(event.code)) firePressed = true;
    },
    { signal }
  );
  window.addEventListener('keyup', (event) => keys.delete(event.code), {
    signal,
  });
  window.addEventListener('blur', releaseInput, { signal });

  const resizeObserver = new ResizeObserver(() => renderer.resize());
  resizeObserver.observe(canvas);
  renderer.resize();

  const advance = () => {
    step(
      state,
      {
        flapHeld: (touch !== null && !touch.dived) || anyKey(FLAP_KEYS),
        flapPressed,
        divePressed,
        fireHeld: fireButtonHeld || firePressed || anyKey(FIRE_KEYS),
      },
      STEP_SECONDS
    );
    flapPressed = false;
    divePressed = false;
    firePressed = false;
    renderer.addEffects(state);
  };

  const finish = (reason: EndReason) => {
    playing = false;
    releaseInput();
    // Clear the stage for the dragon's close-up.
    state.foods = [];
    state.enemies = [];
    state.projectiles = [];
    state.shots = [];
    state.dragon.breathing = false;
    callbacks.onEnd({
      score: state.score,
      kills: state.kills,
      seconds: Math.floor(state.time),
      reason,
    });
  };

  const tick = (now: number) => {
    // Capped so returning from a background tab does not skip ahead.
    const elapsed = Math.min(0.1, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;

    if (playing) {
      pendingTime += elapsed;
      while (pendingTime >= STEP_SECONDS && !state.ended) {
        pendingTime -= STEP_SECONDS;
        advance();
      }
      const nextHud = readHud(state);
      if (!sameHud(hud, nextHud)) {
        hud = nextHud;
        callbacks.onHud(hud);
      }
      if (state.ended) finish(state.ended);
    } else if (!state.ended) {
      // On the start screen the dragon jogs along.
      state.distance += MENU_RUN_SPEED * elapsed;
    }

    renderer.draw(state, playing ? 'play' : 'menu', elapsed, !state.ended);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame((now) => {
    previousTime = now;
    tick(now);
  });

  return {
    start: () => {
      const { distance } = state;
      state = createState();
      // Keep the scenery where it was so it does not jump.
      state.distance = distance;
      hud = readHud(state);
      callbacks.onHud(hud);
      renderer.clearEffects();
      releaseInput();
      pendingTime = 0;
      playing = true;
    },
    setFire: (held) => {
      fireButtonHeld = held && playing;
      if (fireButtonHeld) firePressed = true;
    },
    destroy: () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      listeners.abort();
      renderer.destroy();
    },
  };
};
