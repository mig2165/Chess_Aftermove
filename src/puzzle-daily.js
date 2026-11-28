import { getLocalDateKey, isValidPuzzleMoveSequence } from "./puzzle-engine.js";

export const DAILY_CACHE_VERSION = 3;
export const DAILY_PUZZLE_COUNT = 10;

export const DEFAULT_PUZZLE_PROFILE = {
  rating: 1000,
  streak: 0,
  lastActiveDate: null,
  totalSolved: 0,
  completedDays: 0
};

export async function loadCachedDailySet(dateKey = getLocalDateKey()) {
  let stored = {};
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    stored = await chrome.storage.local.get(["dailyPuzzles", "puzzleProfile"]).catch(() => ({}));
  }
  const profile = { ...DEFAULT_PUZZLE_PROFILE, ...(stored.puzzleProfile || {}) };
  const cached = stored.dailyPuzzles;

  if (
    cached?.date === dateKey
    && cached?.version === DAILY_CACHE_VERSION
    && Array.isArray(cached.puzzles)
    && cached.puzzles.length === DAILY_PUZZLE_COUNT
  ) {
    const validatedPuzzles = cached.puzzles.map((p) => (
      p && isValidPuzzleMoveSequence(p.fen, p.moves) ? p : null
    ));
    return {
      date: dateKey,
      version: DAILY_CACHE_VERSION,
      puzzles: validatedPuzzles,
      progress: cached.progress || {},
      profile
    };
  }

  return {
    date: dateKey,
    version: DAILY_CACHE_VERSION,
    puzzles: Array(DAILY_PUZZLE_COUNT).fill(null),
    progress: {},
    profile
  };
}

export async function saveDailyProgress(date, puzzles, progress, profile) {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return;
  await chrome.storage.local.set({
    dailyPuzzles: { date, version: DAILY_CACHE_VERSION, puzzles, progress },
    puzzleProfile: profile
  }).catch(() => {});
}

export function summarizeDailyState(dailySet) {
  const puzzles = Array.isArray(dailySet?.puzzles) ? dailySet.puzzles : [];
  const progress = dailySet?.progress || {};
  const profile = { ...DEFAULT_PUZZLE_PROFILE, ...(dailySet?.profile || {}) };

  const slots = Array.from({ length: DAILY_PUZZLE_COUNT }, (_, index) => {
    const puzzle = puzzles[index] || null;
    if (!puzzle) {
      return {
        index,
        id: null,
        status: "unforged",
        ready: false
      };
    }
    const entry = progress[puzzle.id];
    const status = entry?.solved
      ? (entry.clean ? "solved" : "assisted")
      : (entry?.failed ? "failed" : "unsolved");
    return {
      index,
      id: puzzle.id,
      status,
      ready: true
    };
  });

  const forgedCount = slots.filter((s) => s.ready).length;
  const solvedCount = slots.filter((s) => s.status === "solved" || s.status === "assisted").length;
  const firstReadyUnsolved = slots.findIndex((s) => s.ready && s.status !== "solved" && s.status !== "assisted");
  const firstPending = slots.findIndex((s) => !s.ready);
  const nextUnsolvedIndex = firstReadyUnsolved >= 0
    ? firstReadyUnsolved
    : (forgedCount > 0 && firstPending >= 0 ? firstPending : 0);

  return {
    solvedCount,
    forgedCount,
    total: DAILY_PUZZLE_COUNT,
    nextUnsolvedIndex,
    streak: profile.streak || 0,
    rating: profile.rating || 1000,
    slots
  };
}
