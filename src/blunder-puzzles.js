import { Chess } from "chess.js";
import { isValidPuzzleMoveSequence } from "./puzzle-engine.js";

const STORAGE_KEY = "blunderPuzzles";
const DEFAULT_MAX_DECK = 40;

function stableHash(input) {
  let hash = 2166136261;
  const text = String(input || "");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function playUci(chess, uci) {
  if (!uci || typeof uci !== "string" || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci[4] ? uci[4].toLowerCase() : undefined;
  try {
    return chess.move(promotion ? { from, to, promotion } : { from, to });
  } catch {
    return null;
  }
}

/**
 * Extracts playable blunder-fix puzzles from an analyzed game's entries.
 * Each puzzle starts right before the missed move (with the opponent's prior
 * move as a setup move when available) and uses Stockfish's best PV as the solution.
 */
export function extractBlunderPuzzles({
  entries = [],
  positions = [],
  gameHistory = [],
  headers = {},
  playerSide = null,
  maxPerGame = 5
} = {}) {
  if (!Array.isArray(entries) || !entries.length || !Array.isArray(positions) || !positions.length) {
    return [];
  }

  const candidates = entries
    .filter((entry) => {
      if (!entry || !entry.bestMove) return false;
      if (!["blunder", "mistake", "miss"].includes(entry.category)) return false;
      if (playerSide && entry.turn !== playerSide) return false;
      const loss = Number(entry.loss) || 0;
      return loss >= 150;
    })
    .sort((a, b) => (Number(b.loss) || 0) - (Number(a.loss) || 0));

  const extracted = [];
  const seenIds = new Set();

  for (const entry of candidates) {
    if (extracted.length >= maxPerGame) break;
    const fenAtDecision = positions[entry.ply - 1];
    if (!fenAtDecision) continue;

    // Build legal solver PV (1, 3, or 5 plies so the solver makes the first and last move)
    const pvRaw = Array.isArray(entry.bestPv) && entry.bestPv.length ? entry.bestPv : [entry.bestMove];
    const testAfterDecision = new Chess(fenAtDecision);
    const legalPv = [];
    for (const uci of pvRaw.slice(0, 5)) {
      const m = playUci(testAfterDecision, uci);
      if (!m) break;
      legalPv.push(`${m.from}${m.to}${m.promotion || ""}`);
      if (testAfterDecision.isCheckmate()) break;
    }
    if (!legalPv.length) continue;
    // Ensure solver ends the line (odd number of plies from decision point)
    if (legalPv.length % 2 === 0 && legalPv.length > 1) {
      legalPv.pop();
    }

    // Use opponent's immediately preceding move as a Chess.com-style setup move when available
    let fen = fenAtDecision;
    let moves = legalPv;
    let hasSetupMove = false;
    if (entry.ply >= 2 && positions[entry.ply - 2] && gameHistory[entry.ply - 2]) {
      const prevMove = gameHistory[entry.ply - 2];
      const prevUci = `${prevMove.from}${prevMove.to}${prevMove.promotion || ""}`;
      const setupCheck = new Chess(positions[entry.ply - 2]);
      const playedSetup = playUci(setupCheck, prevUci);
      if (playedSetup && setupCheck.fen().split(" ").slice(0, 4).join(" ") === fenAtDecision.split(" ").slice(0, 4).join(" ")) {
        fen = positions[entry.ply - 2];
        moves = [prevUci, ...legalPv];
        hasSetupMove = true;
      }
    }

    // Final full legality verification
    const verify = new Chess(fen);
    let allLegal = true;
    for (const uci of moves) {
      if (!playUci(verify, uci)) {
        allLegal = false;
        break;
      }
    }
    if (!allLegal) continue;

    const id = `blunder-${stableHash(`${fenAtDecision}|${legalPv[0]}`)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const opponent = entry.turn === "w" ? (headers.Black || "Opponent") : (headers.White || "Opponent");
    const kindLabel = entry.category === "miss" ? "Missed Win" : entry.category === "blunder" ? "Blunder Fix" : "Mistake Fix";
    const moveNum = Math.ceil(entry.ply / 2);
    const solverPlies = Math.ceil(legalPv.length / 2);
    const rating = Math.max(850, Math.min(1850, Math.round((950 + solverPlies * 180 + Math.min(400, (entry.loss || 200) * 0.4)) / 10) * 10));

    extracted.push({
      id,
      title: `${kindLabel} vs ${opponent}`,
      fen,
      moves,
      hasSetupMove,
      rating,
      themes: ["Your Game", kindLabel, `Move ${moveNum}`],
      playedSan: entry.actualSan || "",
      bestSan: entry.bestSan || "",
      loss: Math.round(Number(entry.loss) || 0),
      moveNumber: moveNum,
      opponent,
      source: "your-games",
      createdAt: Date.now(),
      solved: false,
      attempts: 0
    });
  }

  return extracted;
}

export function mergeBlunderDeck(existingDeck = [], newPuzzles = [], maxDeckSize = DEFAULT_MAX_DECK) {
  const existingMap = new Map();
  for (const item of Array.isArray(existingDeck) ? existingDeck : []) {
    if (item?.id) existingMap.set(item.id, item);
  }

  const merged = [];
  const addedIds = new Set();

  // Add newly extracted puzzles first (preserving solved progress if already in deck)
  for (const puzzle of Array.isArray(newPuzzles) ? newPuzzles : []) {
    if (!puzzle?.id || addedIds.has(puzzle.id)) continue;
    const prev = existingMap.get(puzzle.id);
    merged.push(prev ? { ...puzzle, solved: Boolean(prev.solved), attempts: prev.attempts || 0 } : puzzle);
    addedIds.add(puzzle.id);
  }

  // Keep existing puzzles not in the new batch
  for (const item of Array.isArray(existingDeck) ? existingDeck : []) {
    if (!item?.id || addedIds.has(item.id)) continue;
    merged.push(item);
    addedIds.add(item.id);
  }

  if (merged.length <= maxDeckSize) return merged;

  // Prefer keeping unsolved puzzles when trimming to maxDeckSize
  const unsolved = merged.filter((p) => !p.solved);
  const solved = merged.filter((p) => p.solved);
  return [...unsolved, ...solved].slice(0, maxDeckSize);
}

export async function loadBlunderDeck() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return [];
  const stored = await chrome.storage.local.get([STORAGE_KEY]).catch(() => ({}));
  if (!Array.isArray(stored[STORAGE_KEY])) return [];
  return stored[STORAGE_KEY].filter((p) => p && isValidPuzzleMoveSequence(p.fen, p.moves));
}

export async function saveBlunderDeck(deck) {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [STORAGE_KEY]: Array.isArray(deck) ? deck : [] }).catch(() => {});
}
