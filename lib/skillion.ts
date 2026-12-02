export type GameType =
  | "count"
  | "pizza"
  | "split"
  | "timer"
  | "middle"
  | "rings"
  | "mines"
  | "wheel"
  | "tempo"
  | "orbit"
  | "sweet-spot"
  | "perimeter"
  | "color"
  | "landing"
  | "lazers"
  | "traveller"
  | "fill"
  | "sonar"
  | "echo"
  | "unfold"
  | "reaction"
  | "convergence"
  | "hovercraft"
  | "seen-unseen"
  | "pillar"
  | "luck";

export type GameDefinition = {
  type: GameType;
  name: string;
};

export type CellResult = {
  points: number;
  accuracy: number;
};

export const TITLE = "Million Grid";
export const ROW_VALUES = [30000, 35000, 40000, 45000, 50000];
export const FINALE_VALUE = 100000;
export const UNLOCK_THRESHOLDS = [0, 100000, 200000, 400000, 600000, 800000];
export const SHAPE = 2;

export const GAME_POOL: GameDefinition[] = [
  { type: "count", name: "Count" },
  { type: "pizza", name: "Pizza" },
  { type: "split", name: "Split" },
  { type: "timer", name: "Stopwatch" },
  { type: "middle", name: "Gravity" },
  { type: "rings", name: "Aperture" },
  { type: "mines", name: "Minefield" },
  { type: "wheel", name: "Skyline" },
  { type: "tempo", name: "Heartbeat" },
  { type: "orbit", name: "Orbit" },
  { type: "sweet-spot", name: "Sweet Spot" },
  { type: "perimeter", name: "Perimeter" },
  { type: "color", name: "Color Match" },
  { type: "landing", name: "Crash Landing" },
  { type: "lazers", name: "Lazer Tag" },
  { type: "traveller", name: "Traveller" },
  { type: "fill", name: "Waterfall" },
  { type: "sonar", name: "Echolocation" },
  { type: "echo", name: "Mirroring" },
  { type: "unfold", name: "Unfold" },
  { type: "reaction", name: "Reaction" },
  { type: "convergence", name: "Convergence" },
  { type: "hovercraft", name: "Hovercraft" },
  { type: "seen-unseen", name: "Seen Unseen" },
  { type: "pillar", name: "Pillar" },
];

export const FINALE_GAME: GameDefinition = {
  type: "luck",
  name: "Luck",
};

export function hashSeed(seed: string): number {
  let hash = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return (hash ^ (hash >>> 16)) >>> 0;
}

export function makeRng(seed: string) {
  let value = hashSeed(seed);
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed =
      mixed +
      Math.imul(mixed ^ (mixed >>> 7), 61 | mixed) ^
      mixed;
    return (((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296);
  };
}

/** Day #1 of Skillion. The day number counts up from here. */
export const LAUNCH_DATE = "2026-12-02";

/**
 * Today's date key (YYYY-MM-DD), in UTC, so every player worldwide switches to the new day at
 * the same instant (00:00 UTC) no matter what time zone their device is in. Every seed in the
 * game is derived from this string. A clock set before launch is treated as launch day.
 */
export function getDailySeed(date = new Date()) {
  const key = [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
  return key < LAUNCH_DATE ? LAUNCH_DATE : key;
}

/** Daily number for a date key: 1 on LAUNCH_DATE, 2 the next day, and so on. */
export function getDailyNumber(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const [ly, lm, ld] = LAUNCH_DATE.split("-").map(Number);
  const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ly, lm - 1, ld)) / 86400000);
  return Math.max(1, days + 1);
}

/** localStorage key prefix for saved daily progress; one entry per date key. */
export const STORAGE_PREFIX = `skillion-${TITLE}-daily-v1-`;

export function buildDailyGames(seed: string): GameDefinition[] {
  const rng = makeRng(`${seed}:games`);
  const pool = [...GAME_POOL];

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  if (pool.length >= 25) {
    return pool.slice(0, 25);
  }

  const games: GameDefinition[] = [...pool];
  while (games.length < 25) {
    const deck = [...pool];
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    games.push(...deck);
  }

  return games.slice(0, 25);
}

export function accuracyFromError(error: number, half: number) {
  return Math.pow(0.5, Math.pow(error / half, SHAPE));
}

export function formatPoints(value: number) {
  return Math.round(value).toLocaleString("en-US");
}
