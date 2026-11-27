import { Chess } from "chess.js";

/**
 * Returns local calendar date in YYYY-MM-DD format.
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dateKeyToOrdinal(dateKey) {
  const match = String(dateKey || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return Math.floor(Date.now() / 86400000);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function yesterdayKeyFrom(todayKey) {
  const ord = dateKeyToOrdinal(todayKey) - 1;
  const dt = new Date(ord * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

export function createPuzzleSession(puzzle) {
  const chess = new Chess(puzzle.fen);
  return {
    puzzle,
    chess,
    moveIndex: 0,
    status: puzzle.hasSetupMove ? "setup" : "playing",
    attempts: 0,
    hintsUsed: 0,
    lastMove: null,
    playedMoves: []
  };
}

export function applySetupMove(session) {
  if (!session?.puzzle?.hasSetupMove || session.moveIndex !== 0) return null;
  const uci = session.puzzle.moves[0];
  const played = playUci(session.chess, uci);
  if (!played) return null;
  session.moveIndex = 1;
  session.status = "playing";
  session.lastMove = { from: played.from, to: played.to };
  session.playedMoves.push(played);
  return played;
}

export function getSolverColor(session) {
  if (!session?.puzzle) return "w";
  const fenTurn = session.puzzle.fen.split(/\s+/)[1] === "b" ? "b" : "w";
  if (session.puzzle.hasSetupMove) {
    return fenTurn === "w" ? "b" : "w";
  }
  return fenTurn;
}

export function expectedMoveUci(session) {
  return session?.puzzle?.moves?.[session.moveIndex] || null;
}

export function tryPlayerMove(session, { from, to, promotion = "q" }) {
  if (!session || session.status !== "playing") {
    return { outcome: "illegal" };
  }
  const clone = new Chess(session.chess.fen());
  let testMove = null;
  try {
    const piece = clone.get(from);
    const isPromo = piece?.type === "p" && (to[1] === "8" || to[1] === "1");
    testMove = clone.move(isPromo ? { from, to, promotion: (promotion || "q").toLowerCase() } : { from, to });
  } catch {
    testMove = null;
  }
  if (!testMove) {
    return { outcome: "illegal" };
  }

  const playedUci = `${testMove.from}${testMove.to}${testMove.promotion || ""}`.toLowerCase();
  const expected = expectedMoveUci(session)?.toLowerCase() || "";

  // Accept exact engine solution OR any alternative immediate checkmate
  const isMatch = (expected && playedUci === expected) || clone.isCheckmate();
  if (!isMatch) {
    session.attempts += 1;
    return { outcome: "wrong", attemptedMove: testMove };
  }

  const committed = playUci(session.chess, playedUci);
  session.lastMove = { from: committed.from, to: committed.to };
  session.playedMoves.push(committed);
  session.moveIndex += 1;

  if (session.chess.isCheckmate() || session.moveIndex >= session.puzzle.moves.length) {
    session.status = "solved";
    return { outcome: "solved", playedMove: committed };
  }

  return {
    outcome: "correct_continue",
    playedMove: committed,
    replyUci: session.puzzle.moves[session.moveIndex]
  };
}

export function applyOpponentReply(session) {
  if (!session || session.moveIndex >= (session.puzzle?.moves?.length || 0)) {
    return { replyMove: null, solved: session?.status === "solved" };
  }
  const uci = session.puzzle.moves[session.moveIndex];
  const replyMove = playUci(session.chess, uci);
  if (!replyMove) {
    return { replyMove: null, solved: session.status === "solved" };
  }
  session.lastMove = { from: replyMove.from, to: replyMove.to };
  session.playedMoves.push(replyMove);
  session.moveIndex += 1;
  if (session.moveIndex >= session.puzzle.moves.length || session.chess.isCheckmate()) {
    session.status = "solved";
  }
  return { replyMove, solved: session.status === "solved" };
}

export function getProgressiveHint(session, level = 1) {
  const uci = expectedMoveUci(session);
  if (!uci || uci.length < 4) return null;
  if (level <= 1) {
    return { level: 1, from: uci.slice(0, 2) };
  }
  return { level: 2, from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

export function computeEloDelta(userRating, puzzleRating, solvedClean) {
  const expected = 1 / (1 + 10 ** ((puzzleRating - userRating) / 400));
  if (solvedClean) {
    return Math.max(5, Math.round(32 * (1 - expected)));
  }
  return -Math.max(5, Math.round(20 * expected));
}

export function updateDailyStreak(profile = {}, todayKey = getLocalDateKey()) {
  const prevStreak = profile.streak || 0;
  let nextStreak = 1;
  if (profile.lastActiveDate === todayKey) {
    nextStreak = Math.max(1, prevStreak);
  } else if (profile.lastActiveDate === yesterdayKeyFrom(todayKey)) {
    nextStreak = prevStreak + 1;
  }
  return {
    ...profile,
    streak: nextStreak,
    lastActiveDate: todayKey
  };
}
