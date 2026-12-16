import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden bg-stone-950 p-5 text-center text-white">
      <img
        className="absolute inset-0 h-full w-full object-cover object-[45%_60%]"
        src="/splash-art.jpg"
        alt="A red dragon breathing fire over a volcanic land"
      />
      {/* Darken the top and bottom so the title and button stay readable. */}
      <div className="absolute inset-0 bg-linear-to-b from-black/70 via-transparent to-black/75" />
      <header className="relative">
        <h1 className="text-[clamp(1.75rem,10vw,3.25rem)] font-black tracking-[0.1em] text-amber-100 text-shadow-lg">
          EMBERWING
        </h1>
        <p className="mt-1 text-base font-semibold tracking-wide text-amber-200/90 text-shadow-lg sm:text-lg">
          Hunger of the Skies
        </p>
      </header>
      <footer className="relative flex flex-col items-center gap-2">
        <button
          className="cursor-pointer rounded-full bg-linear-to-b from-orange-500 to-red-700 px-10 py-3 text-lg font-black tracking-wide shadow-[0_0_24px_rgba(255,120,30,0.65)] ring-1 ring-amber-300/60 hover:from-orange-400 hover:to-red-600"
          onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
        >
          Play
        </button>
        <p className="text-sm text-amber-100/80 text-shadow-lg">
          Eat, grow and burn the siege
        </p>
      </footer>
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
