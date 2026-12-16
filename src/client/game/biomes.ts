import type { GroundName, SkyName } from './assets';

export type BiomeName = 'valley' | 'forest' | 'volcano';

export type Biome = {
  sky: SkyName;
  /** Multiplies the sky photo; the volcano darkens and reddens its sky. */
  skyTint: [number, number, number];
  /** Strength of a fiery glow along the horizon. */
  horizonGlow: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  skyLight: number;
  groundLight: number;
  ambient: number;
  reflections: number;
  sideGround: GroundName;
  pathGround: GroundName;
  groundTint: number;
  /** How brightly cracks in the ground glow with lava, 0 to 1. */
  lavaCracks: number;
  mountainTint: number;
  mountainOpacity: number;
  /** How many of each thing to place in every stretch of land. */
  scenery: {
    firs: number;
    broadleaves: number;
    charred: number;
    grass: number;
    flowers: number;
    ferns: number;
    logs: number;
    rocks: number;
    lavaRiverChance: number;
  };
};

export const BIOMES: Record<BiomeName, Biome> = {
  valley: {
    sky: 'valley',
    skyTint: [1, 1, 1],
    horizonGlow: 0,
    fogNear: 60,
    fogFar: 330,
    sunColor: 0xfff0d8,
    sunIntensity: 3.4,
    skyLight: 0xc4dcff,
    groundLight: 0x5c6a3a,
    ambient: 0.9,
    reflections: 0.7,
    sideGround: 'meadow',
    pathGround: 'path',
    groundTint: 0xffffff,
    lavaCracks: 0,
    mountainTint: 0xffffff,
    mountainOpacity: 1,
    scenery: {
      firs: 7,
      broadleaves: 9,
      charred: 0,
      grass: 520,
      flowers: 110,
      ferns: 0,
      logs: 0,
      rocks: 4,
      lavaRiverChance: 0,
    },
  },
  forest: {
    sky: 'forest',
    skyTint: [0.92, 0.95, 0.98],
    horizonGlow: 0,
    fogNear: 8,
    fogFar: 125,
    sunColor: 0xe6eef7,
    sunIntensity: 1.5,
    skyLight: 0xd2dce6,
    groundLight: 0x3a422c,
    ambient: 1.1,
    reflections: 0.55,
    sideGround: 'forest',
    pathGround: 'path',
    groundTint: 0xc9c2b6,
    lavaCracks: 0,
    mountainTint: 0xdfe6ea,
    mountainOpacity: 0,
    scenery: {
      firs: 30,
      broadleaves: 3,
      charred: 0,
      grass: 60,
      flowers: 0,
      ferns: 90,
      logs: 3,
      rocks: 5,
      lavaRiverChance: 0,
    },
  },
  volcano: {
    sky: 'volcano',
    skyTint: [0.62, 0.3, 0.22],
    horizonGlow: 1,
    fogNear: 25,
    fogFar: 250,
    sunColor: 0xff9a60,
    sunIntensity: 1.5,
    skyLight: 0xa0604a,
    groundLight: 0x5a1606,
    ambient: 0.9,
    reflections: 0.35,
    sideGround: 'ash',
    pathGround: 'rock',
    groundTint: 0x5e524d,
    lavaCracks: 1,
    mountainTint: 0x3b2a26,
    mountainOpacity: 1,
    scenery: {
      firs: 0,
      broadleaves: 0,
      charred: 10,
      grass: 0,
      flowers: 0,
      ferns: 0,
      logs: 1,
      rocks: 9,
      lavaRiverChance: 0.55,
    },
  },
};

/** The world changes as the run goes on. */
const ROUTE: { biome: BiomeName; until: number }[] = [
  { biome: 'valley', until: 22 },
  { biome: 'forest', until: 46 },
  { biome: 'volcano', until: Number.POSITIVE_INFINITY },
];

const TRANSITION_SECONDS = 6;

export const biomeAt = (seconds: number): BiomeName =>
  ROUTE.find((stage) => seconds < stage.until)?.biome ?? 'volcano';

/** The biomes on either side of `seconds`, and how far it has blended. */
export const biomeBlend = (seconds: number) => {
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const stage = ROUTE[i];
    const next = ROUTE[i + 1];
    if (!stage || !next) break;
    const start = stage.until - TRANSITION_SECONDS / 2;
    if (seconds < start)
      return { from: stage.biome, to: stage.biome, amount: 0 };
    if (seconds < stage.until + TRANSITION_SECONDS / 2) {
      const t = (seconds - start) / TRANSITION_SECONDS;
      return { from: stage.biome, to: next.biome, amount: t * t * (3 - 2 * t) };
    }
  }
  const last = biomeAt(seconds);
  return { from: last, to: last, amount: 0 };
};
