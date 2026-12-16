import './index.css';

import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createGame,
  type GameController,
  type Hud,
  type RunResult,
} from './game/controller';
import { useBestScore } from './hooks/useBestScore';

type Phase =
  | { name: 'ready' }
  | { name: 'playing' }
  | { name: 'over'; result: RunResult }
  | { name: 'unsupported' };

const HudBar = ({ hud }: { hud: Hud }) => (
  <div className="pointer-events-none absolute inset-x-0 top-0 p-3 text-shadow-lg">
    <div className="flex items-center justify-between text-2xl font-black tabular-nums">
      <span className="w-28">{hud.score}</span>
      <span>{hud.seconds}s</span>
      <span className="w-28 text-right text-red-500">
        {'♥'.repeat(hud.hearts)}
      </span>
    </div>
    <div className="relative mt-2 h-5 overflow-hidden rounded-full border-2 border-white/80 bg-black/45">
      <div
        className={`h-full origin-left ${hud.breathing ? 'bg-yellow-300' : 'bg-orange-500'}`}
        style={{ transform: `scaleX(${hud.fire / 100})` }}
      />
      <span className="absolute inset-0 flex items-center justify-center text-xs font-black">
        FIRE
      </span>
    </div>
  </div>
);

export const App = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameController>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'ready' });
  const [hud, setHud] = useState<Hud | null>(null);
  const [world, setWorld] = useState<'loading' | 'ready' | 'failed'>('loading');
  const { best, submitScore } = useBestScore();

  useEffect(() => {
    if (!canvasRef.current) return;
    let game: GameController;
    try {
      game = createGame(canvasRef.current, {
        onHud: setHud,
        onReady: () => setWorld('ready'),
        onError: (err) => {
          console.error('Could not load the world', err);
          setWorld('failed');
        },
        onEnd: (result) => {
          setPhase({ name: 'over', result });
          submitScore(result.score);
        },
      });
    } catch (err) {
      console.error('Could not start the 3D view', err);
      queueMicrotask(() => setPhase({ name: 'unsupported' }));
      return;
    }
    gameRef.current = game;
    return () => {
      game.destroy();
      gameRef.current = null;
    };
  }, [submitScore]);

  const start = () => {
    gameRef.current?.start();
    setPhase({ name: 'playing' });
  };
  const setFire = (held: boolean) => gameRef.current?.setFire(held);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-sky-300 text-white select-none">
      <canvas ref={canvasRef} className="block h-full w-full touch-none" />

      {phase.name === 'playing' && (
        <>
          {hud && <HudBar hud={hud} />}
          <button
            className="absolute right-5 bottom-6 h-24 w-24 touch-none rounded-full border-4 border-orange-200 bg-orange-600/90 text-lg font-black active:bg-yellow-500"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setFire(true);
            }}
            onPointerUp={() => setFire(false)}
            onPointerCancel={() => setFire(false)}
            onContextMenu={(event) => event.preventDefault()}
          >
            FIRE
          </button>
        </>
      )}

      {phase.name === 'unsupported' && (
        <p className="absolute inset-0 flex items-center justify-center bg-indigo-950 p-8 text-center text-lg">
          Emberwing needs 3D graphics (WebGL), which this browser has turned
          off.
        </p>
      )}

      {phase.name === 'ready' && (
        <>
          <h1 className="pointer-events-none absolute inset-x-0 top-[6%] text-center text-5xl font-black tracking-wide text-shadow-lg">
            EMBERWING
          </h1>
          <section className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-linear-to-t from-black/85 via-black/65 to-transparent p-5 pt-14 text-center">
            <ul className="space-y-1 text-base">
              <li>
                <b>Hold</b> to fly up, let go to glide down, <b>swipe down</b>{' '}
                to dive
              </li>
              <li>
                <b>Tap FIRE</b> for fireballs, <b>hold FIRE</b> for the beam
              </li>
              <li>
                Enemies come from the right. <b>Fly over</b> camps, <b>dodge</b>{' '}
                their shots
              </li>
              <li>
                <b>Eat</b> to refill your fire
              </li>
            </ul>
            <p className="hidden text-sm text-white/80 sm:block">
              Keyboard: Space or Up to fly, Down to dive, F or Right for fire
            </p>
            {best > 0 && <p className="text-base">Your best: {best}</p>}
            {world === 'failed' ? (
              <p className="text-base">
                The world did not load. Close the game and open it again.
              </p>
            ) : (
              <PlayButton
                label={world === 'ready' ? 'Fly' : 'Loading world…'}
                disabled={world !== 'ready'}
                onClick={start}
              />
            )}
          </section>
        </>
      )}

      {phase.name === 'over' && (
        <section className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-linear-to-t from-black/85 via-black/65 to-transparent p-5 pt-14 text-center">
          <h1 className="text-3xl font-black">
            {phase.result.reason === 'time' ? 'You survived!' : 'Shot down!'}
          </h1>
          <p className="text-6xl font-black">{phase.result.score}</p>
          <p className="text-base">
            {phase.result.kills} enemies burned in {phase.result.seconds}s
          </p>
          {best > 0 && <p className="text-base">Your best: {best}</p>}
          <PlayButton label="Fly again" onClick={start} />
        </section>
      )}
    </main>
  );
};

const PlayButton = ({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    className="mt-1 cursor-pointer rounded-full bg-orange-600 px-10 py-3 text-xl font-black hover:bg-orange-500 disabled:cursor-wait disabled:bg-orange-900"
    onClick={onClick}
    disabled={disabled}
  >
    {label}
  </button>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
