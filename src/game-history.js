import { playerAccuracy } from "./engine-logic.js";

const STORAGE_KEY = "gameHistory";
const DEFAULT_MAX_GAMES = 30;

function stableHashPair(input) {
  let fnv = 2166136261;
  let djb = 5381;
  const text = String(input || "");
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 16777619);
    djb = ((djb << 5) + djb) ^ code;
  }
  return `${(fnv >>> 0).toString(36)}-${(djb >>> 0).toString(36)}`;
}

function normalizePgnForHash(pgn) {
  return String(pgn || "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .replace(/[ \t]+/g, " ");
}

export function createGameHistoryEntry({
  pgn = "",
  headers = {},
  entries = [],
  opening = null,
  depth = 12,
  username = ""
} = {}) {
  const white = (headers.White || "White").trim();
  const black = (headers.Black || "Black").trim();
  const result = (headers.Result || "*").trim();
  const date = (headers.Date || new Date().toISOString().slice(0, 10).replaceAll("-", ".")).trim();

  const whiteAccuracy = playerAccuracy(entries, "w");
  const blackAccuracy = playerAccuracy(entries, "b");

  const whiteBlunders = entries.filter((e) => e.turn === "w" && e.category === "blunder").length;
  const blackBlunders = entries.filter((e) => e.turn === "b" && e.category === "blunder").length;
  const whiteMistakes = entries.filter((e) => e.turn === "w" && (e.category === "mistake" || e.category === "miss")).length;
  const blackMistakes = entries.filter((e) => e.turn === "b" && (e.category === "mistake" || e.category === "miss")).length;

  const cleanUser = String(username || "").trim().toLowerCase();
  let userSide = null;
  if (cleanUser) {
    if (white.toLowerCase() === cleanUser) userSide = "w";
    else if (black.toLowerCase() === cleanUser) userSide = "b";
  }

  const userAccuracy = userSide === "w"
    ? whiteAccuracy
    : userSide === "b"
      ? blackAccuracy
      : Math.round(((whiteAccuracy + blackAccuracy) / 2) * 10) / 10;

  const userBlunders = userSide === "w"
    ? whiteBlunders
    : userSide === "b"
      ? blackBlunders
      : whiteBlunders + blackBlunders;

  const normalizedPgn = normalizePgnForHash(pgn);
  const fullMoveSignature = entries.map((e) => e.actualSan).join(" ");
  const hashInput = normalizedPgn
    ? `${normalizedPgn}|${white}|${black}|${date}|${result}`
    : `${white}|${black}|${date}|${result}|${entries.length}|${fullMoveSignature}`;
  const id = `game-${stableHashPair(hashInput)}`;

  return {
    id,
    analyzedAt: Date.now(),
    date,
    white,
    black,
    result,
    opening: opening?.name || headers.Opening || "Chess Game",
    eco: opening?.eco || headers.ECO || "",
    plies: entries.length,
    depth,
    whiteAccuracy,
    blackAccuracy,
    userSide,
    userAccuracy,
    whiteBlunders,
    blackBlunders,
    whiteMistakes,
    blackMistakes,
    userBlunders,
    pgn: String(pgn || "").trim()
  };
}

export function upsertGameHistory(existing = [], entry, maxGames = DEFAULT_MAX_GAMES) {
  if (!entry?.id) return Array.isArray(existing) ? existing.slice(0, maxGames) : [];
  const filtered = (Array.isArray(existing) ? existing : []).filter((item) => item?.id && item.id !== entry.id);
  return [entry, ...filtered].slice(0, maxGames);
}

export function summarizeHistoryTrends(history = []) {
  const list = Array.isArray(history) ? history.filter((g) => g && Number.isFinite(g.userAccuracy)) : [];
  if (!list.length) {
    return {
      totalGames: 0,
      avgAccuracy: null,
      recentAvg: null,
      olderAvg: null,
      trendDelta: null,
      totalBlunders: 0,
      avgBlunders: 0,
      topOpenings: [],
      sparkline: []
    };
  }

  const sumAcc = list.reduce((acc, g) => acc + g.userAccuracy, 0);
  const avgAccuracy = Math.round((sumAcc / list.length) * 10) / 10;
  const totalBlunders = list.reduce((acc, g) => acc + (Number(g.userBlunders) || 0), 0);
  const avgBlunders = Math.round((totalBlunders / list.length) * 10) / 10;

  // Compare recent 5 games vs preceding 5 games when at least 4 games exist
  let recentAvg = null;
  let olderAvg = null;
  let trendDelta = null;
  if (list.length >= 4) {
    const split = Math.min(5, Math.floor(list.length / 2));
    const recentSlice = list.slice(0, split);
    const olderSlice = list.slice(split, split * 2);
    recentAvg = Math.round((recentSlice.reduce((s, g) => s + g.userAccuracy, 0) / recentSlice.length) * 10) / 10;
    olderAvg = Math.round((olderSlice.reduce((s, g) => s + g.userAccuracy, 0) / olderSlice.length) * 10) / 10;
    trendDelta = Math.round((recentAvg - olderAvg) * 10) / 10;
  }

  const openingMap = new Map();
  for (const g of list) {
    const name = g.opening || "Chess Game";
    const cur = openingMap.get(name) || { name, count: 0, sumAcc: 0 };
    cur.count += 1;
    cur.sumAcc += g.userAccuracy;
    openingMap.set(name, cur);
  }
  const topOpenings = [...openingMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((o) => ({ name: o.name, count: o.count, avgAccuracy: Math.round((o.sumAcc / o.count) * 10) / 10 }));

  // Chronological oldest -> newest for sparkline (last 12 games)
  const sparkline = list.slice(0, 12).reverse().map((g) => ({
    id: g.id,
    accuracy: g.userAccuracy,
    label: `${g.white} vs ${g.black}`
  }));

  return {
    totalGames: list.length,
    avgAccuracy,
    recentAvg,
    olderAvg,
    trendDelta,
    totalBlunders,
    avgBlunders,
    topOpenings,
    sparkline
  };
}

export async function loadGameHistory() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return [];
  const stored = await chrome.storage.local.get([STORAGE_KEY]).catch(() => ({}));
  return Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
}

export async function saveGameHistory(history) {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [STORAGE_KEY]: Array.isArray(history) ? history : [] }).catch(() => {});
}
