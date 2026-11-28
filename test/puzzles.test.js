import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import {
  applyOpponentReply,
  applySetupMove,
  computeEloDelta,
  createPuzzleSession,
  expectedMoveUci,
  getProgressiveHint,
  getSolverColor,
  isValidPieceMoveGeometry,
  isValidPuzzleMoveSequence,
  tryPlayerMove,
  updateDailyStreak
} from "../src/puzzle-engine.js";
import {
  DAILY_CACHE_VERSION,
  DAILY_PUZZLE_COUNT,
  DEFAULT_PUZZLE_PROFILE,
  summarizeDailyState
} from "../src/puzzle-daily.js";
import {
  SEED_CATALOG,
  classifyGeneratedPuzzle,
  forgeDailySet,
  forgeSinglePuzzle,
  isNaturalBlunderMove,
  isUniqueFirst,
  isUniqueFollowup
} from "../src/puzzle-generator.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("puzzle session lifecycle", () => {
  test("applies setup move and transitions from setup to playing", () => {
    const puzzle = {
      id: "af-2026-11-20-s1",
      title: "Back Rank Strike",
      fen: "5rk1/5ppp/8/8/8/8/3R1PPP/3R2K1 b - - 0 1",
      moves: ["f8e8", "d2d8", "e8d8", "d1d8"],
      hasSetupMove: true,
      rating: 1200,
      themes: ["Back Rank Mate", "Mate in 2"],
      source: "aftermove-stockfish"
    };
    const session = createPuzzleSession(puzzle);
    assert.equal(session.status, "setup");
    assert.equal(session.moveIndex, 0);
    assert.equal(getSolverColor(session), "w");

    const setupMove = applySetupMove(session);
    assert.ok(setupMove);
    assert.equal(session.status, "playing");
    assert.equal(session.moveIndex, 1);
    assert.equal(expectedMoveUci(session), "d2d8");
  });

  test("handles wrong, continue, solved, illegal, opponent reply, and progressive hints", () => {
    const puzzle = {
      id: "test-single",
      title: "Rook Back Rank Mate",
      fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
      moves: ["e1e8"],
      hasSetupMove: false,
      rating: 900,
      themes: ["Back Rank Mate", "Mate in 1"]
    };
    const s1 = createPuzzleSession(puzzle);
    assert.equal(s1.status, "playing");
    assert.equal(getSolverColor(s1), "w");

    assert.deepEqual(getProgressiveHint(s1, 1), { level: 1, from: "e1" });
    assert.deepEqual(getProgressiveHint(s1, 2), { level: 2, from: "e1", to: "e8" });

    assert.deepEqual(tryPlayerMove(s1, { from: "e1", to: "a8" }), { outcome: "illegal" });

    const wrongRes = tryPlayerMove(s1, { from: "e1", to: "e2" });
    assert.equal(wrongRes.outcome, "wrong");
    assert.equal(s1.attempts, 1);
    assert.equal(s1.moveIndex, 0);
    assert.equal(s1.chess.get("e1")?.type, "r");

    const solveRes = tryPlayerMove(s1, { from: "e1", to: "e8" });
    assert.equal(solveRes.outcome, "solved");
    assert.equal(s1.status, "solved");
  });

  test("supports multi-move continuation and applyOpponentReply", () => {
    const puzzle = {
      id: "test-reply",
      title: "Two-move sequence",
      fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      moves: ["e2e4", "e7e5", "g1f3"],
      hasSetupMove: false,
      rating: 1000,
      themes: ["Tactical Strike"]
    };
    const session = createPuzzleSession(puzzle);
    const step1 = tryPlayerMove(session, { from: "e2", to: "e4" });
    assert.equal(step1.outcome, "correct_continue");
    assert.equal(step1.replyUci, "e7e5");

    const reply = applyOpponentReply(session);
    assert.ok(reply.replyMove);
    assert.equal(reply.solved, false);
    assert.equal(session.moveIndex, 2);

    const step2 = tryPlayerMove(session, { from: "g1", to: "f3" });
    assert.equal(step2.outcome, "solved");
    assert.equal(session.status, "solved");
  });

  test("accepts an alternative immediate checkmate move", () => {
    const puzzle = {
      id: "alt-mate",
      title: "Double Mate",
      fen: "k7/8/1K6/8/8/8/8/Q2R4 w - - 0 1",
      moves: ["d1d8"],
      hasSetupMove: false,
      rating: 850,
      themes: ["Mate in 1"]
    };
    const session = createPuzzleSession(puzzle);
    const result = tryPlayerMove(session, { from: "a1", to: "a7" });
    assert.equal(result.outcome, "solved");
    assert.equal(session.status, "solved");
  });

  test("rejects diagonal rook moves and corrupted puzzle sequences in validator and progressive hints", () => {
    assert.equal(isValidPieceMoveGeometry("r", "a1", "a8"), true);
    assert.equal(isValidPieceMoveGeometry("r", "a1", "d4"), false);
    assert.equal(isValidPieceMoveGeometry("b", "c1", "f4"), true);
    assert.equal(isValidPieceMoveGeometry("b", "c1", "c5"), false);

    // Corrupted puzzle where a rook is told to travel diagonally a1->d4
    const badFen = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";
    assert.equal(isValidPuzzleMoveSequence(badFen, ["a1d4"]), false);
    assert.equal(isValidPuzzleMoveSequence(badFen, ["a1a8"]), true);

    const brokenSession = createPuzzleSession({
      id: "broken-rook",
      title: "Broken Rook",
      fen: badFen,
      moves: ["a1d4"],
      hasSetupMove: false
    });
    assert.equal(getProgressiveHint(brokenSession, 1), null);
    assert.equal(getProgressiveHint(brokenSession, 2), null);
  });
});

describe("Elo delta and daily streak", () => {
  test("computeEloDelta rewards clean solves and penalizes failed/assisted solves", () => {
    const evenGain = computeEloDelta(1000, 1000, true);
    const upsetGain = computeEloDelta(1000, 1500, true);
    const loss = computeEloDelta(1000, 1000, false);

    assert.ok(evenGain >= 5);
    assert.ok(upsetGain > evenGain);
    assert.ok(loss <= -5);
  });

  test("updateDailyStreak initializes, holds same day, increments consecutive day, and resets after gap", () => {
    const day1 = updateDailyStreak(DEFAULT_PUZZLE_PROFILE, "2026-11-20");
    assert.equal(day1.streak, 1);
    assert.equal(day1.lastActiveDate, "2026-11-20");

    const sameDay = updateDailyStreak(day1, "2026-11-20");
    assert.equal(sameDay.streak, 1);

    const day2 = updateDailyStreak(day1, "2026-11-21");
    assert.equal(day2.streak, 2);
    assert.equal(day2.lastActiveDate, "2026-11-21");

    const afterGap = updateDailyStreak(day2, "2026-11-23");
    assert.equal(afterGap.streak, 1);
    assert.equal(afterGap.lastActiveDate, "2026-11-23");
  });
});

describe("puzzle-generator SEED_CATALOG & heuristics", () => {
  test("SEED_CATALOG has >= 40 valid opening lines and legal non-check endgame FENs", () => {
    assert.ok(SEED_CATALOG.length >= 40);
    for (const seed of SEED_CATALOG) {
      assert.ok(seed.opening && typeof seed.opening === "string");
      if (seed.kind === "middlegame") {
        assert.ok(Array.isArray(seed.moves) && seed.moves.length >= 8, `Short line in ${seed.opening}`);
        const chess = new Chess();
        for (const san of seed.moves) {
          assert.ok(chess.move(san), `Illegal SAN ${san} in seed ${seed.opening}`);
        }
        assert.equal(chess.isGameOver(), false, `Game over in seed ${seed.opening}`);
      } else if (seed.kind === "endgame") {
        assert.ok(typeof seed.fen === "string");
        const chess = new Chess(seed.fen);
        assert.equal(chess.inCheck(), false, `Seed ${seed.opening} starts in check`);
        assert.equal(chess.isGameOver(), false, `Seed ${seed.opening} starts game over`);
      } else {
        assert.fail(`Unknown seed kind: ${seed.kind}`);
      }
    }
  });

  test("isNaturalBlunderMove filters rim retreats unless capturing/checking", () => {
    assert.equal(isNaturalBlunderMove({ piece: "n", to: "h3", captured: undefined, san: "Nh3" }), false);
    assert.equal(isNaturalBlunderMove({ piece: "b", to: "a6", captured: undefined, san: "Ba6" }), false);
    assert.equal(isNaturalBlunderMove({ piece: "n", to: "h3", captured: "p", san: "Nxh3" }), true);
    assert.equal(isNaturalBlunderMove({ piece: "n", to: "f3", captured: undefined, san: "Nf3" }), true);
  });

  test("isUniqueFirst and isUniqueFollowup validate centipawn & mate separation", () => {
    assert.equal(isUniqueFirst({ 1: { cp: 420, pv: ["e2e4"] }, 2: { cp: 80, pv: ["d2d4"] } }), true);
    assert.equal(isUniqueFirst({ 1: { cp: 320, pv: ["e2e4"] }, 2: { cp: 200, pv: ["d2d4"] } }), false);
    assert.equal(isUniqueFirst({ 1: { cp: 100000, pv: ["d1d8"] }, 2: { cp: 450, pv: ["a1a7"] } }), true);
    assert.equal(isUniqueFirst({ 1: { cp: 100000, pv: ["d1d8"] }, 2: { cp: 100000, pv: ["a1a7"] } }), false);

    assert.equal(
      isUniqueFollowup({
        1: { cp: 100000, pv: ["d1d8"], score: { type: "mate", value: 1 } },
        2: { cp: 100000, pv: ["a1a7"], score: { type: "mate", value: 3 } }
      }),
      true
    );
    assert.equal(isUniqueFollowup({ 1: { cp: 450, pv: ["e2e4"] }, 2: { cp: 180, pv: ["d2d4"] } }), true);
    assert.equal(isUniqueFollowup({ 1: { cp: 300, pv: ["e2e4"] }, 2: { cp: 220, pv: ["d2d4"] } }), false);
  });

  test("classifyGeneratedPuzzle detects Mate in 1, Back Rank Mate, Promotion, Fork, Quiet Move, and Endgame", () => {
    const backRank = classifyGeneratedPuzzle(
      "6k1/5ppp/8/8/8/8/3Q1PPP/4R1K1 b - - 0 1",
      ["g8h8", "e1e8"]
    );
    assert.ok(backRank.themes.includes("Mate in 1"));
    assert.ok(backRank.themes.includes("Back Rank Mate"));
    assert.ok(backRank.rating >= 750 && backRank.rating <= 1950);

    const promo = classifyGeneratedPuzzle(
      "7k/3P4/6K1/8/8/8/8/8 b - - 0 1",
      ["h8g8", "d7d8q"]
    );
    assert.ok(promo.themes.includes("Promotion"));

    const cleanFork = classifyGeneratedPuzzle(
      "r3k3/1p6/8/3N4/8/8/8/4K3 b - - 0 1",
      ["b7b6", "d5c7"]
    );
    assert.ok(cleanFork.themes.includes("Fork"));
    assert.ok(cleanFork.themes.includes("Endgame"));

    const quietTactic = classifyGeneratedPuzzle(
      "6k1/5ppp/8/8/8/3Q4/5PPP/6K1 b - - 0 1",
      ["g8h8", "d3c3"]
    );
    assert.ok(quietTactic.themes.includes("Quiet Move"));
    assert.ok(quietTactic.themes.includes("Endgame"));
    assert.ok(quietTactic.rating >= 750 && quietTactic.rating <= 1950);
  });

  test("forgeSinglePuzzle & forgeDailySet prioritize priorityIndex, stream callbacks, and produce unique FENs", async () => {
    const mockEngine = {
      async analyzeNodes(fen, nodes) {
        const chess = new Chess(fen);
        const legals = chess.moves({ verbose: true });
        if (!legals.length) return {};
        const ucis = legals.map((m) => `${m.from}${m.to}${m.promotion || ""}`);
        if (nodes <= 2000) {
          return { 1: { cp: 0, pv: [ucis[0]] } };
        }
        if (nodes <= 3400) {
          return { 1: { cp: 20, pv: [ucis[0]] } };
        }
        if (nodes === 8000) {
          return {};
        }
        // For verification checks (3500 / 22000), return deterministic unique mate claim on a legal non-trivial move
        const m0 = legals.find((m) => !m.captured) || legals[0];
        const m1 = legals.find((m) => m !== m0) || m0;
        return {
          1: { cp: 100000, pv: [`${m0.from}${m0.to}${m0.promotion || ""}`], score: { type: "mate", value: 1 } },
          2: { cp: 40, pv: [`${m1.from}${m1.to}${m1.promotion || ""}`] }
        };
      }
    };

    const usedFens = new Set();
    const single = await forgeSinglePuzzle(mockEngine, { dateKey: "2026-11-20", slotIndex: 2, usedFens });
    assert.ok(single);
    assert.equal(single.source, "aftermove-stockfish");
    assert.equal(single.hasSetupMove, true);
    assert.equal(single.id, "af-2026-11-20-s3");
    assert.ok(single.moves.length >= 2);
    assert.ok(single.themes.length >= 1);

    const forgedOrder = [];
    const existing = [
      { id: "af-2026-11-20-s1", fen: "pre-existing-fen-1", moves: ["e2e4", "e7e5"], hasSetupMove: true },
      null,
      null,
      null,
      null
    ];
    const daily = await forgeDailySet([mockEngine], "2026-11-20", {
      existingPuzzles: existing,
      priorityIndex: 3,
      totalCount: 5,
      onPuzzleForged: (slotIdx) => {
        forgedOrder.push(slotIdx);
      }
    });

    assert.equal(daily.puzzles.length, 5);
    assert.equal(forgedOrder[0], 3, "Expected requested priorityIndex slot 3 to forge first");
    const uniqueFens = new Set(daily.puzzles.map((p) => p.fen));
    assert.equal(uniqueFens.size, 5, "Forged puzzles must have distinct FENs");
  });
});

describe("puzzle-daily summarization & zero Chess.com copy", () => {
  test("summarizeDailyState handles unforged slots and forged progress statuses accurately", () => {
    const emptySummary = summarizeDailyState({
      date: "2026-11-20",
      version: DAILY_CACHE_VERSION,
      puzzles: Array(DAILY_PUZZLE_COUNT).fill(null),
      progress: {},
      profile: { rating: 1015, streak: 2 }
    });
    assert.equal(emptySummary.forgedCount, 0);
    assert.equal(emptySummary.solvedCount, 0);
    assert.equal(emptySummary.total, 10);
    assert.equal(emptySummary.nextUnsolvedIndex, 0);
    assert.equal(emptySummary.slots[0].status, "unforged");
    assert.equal(emptySummary.slots[0].ready, false);

    const puzzles = Array.from({ length: DAILY_PUZZLE_COUNT }, (_, i) => (
      i < 4 ? { id: `af-2026-11-20-s${i + 1}`, fen: "fen", moves: ["e2e4", "e7e5"] } : null
    ));
    const partialSummary = summarizeDailyState({
      date: "2026-11-20",
      puzzles,
      progress: {
        "af-2026-11-20-s1": { solved: true, clean: true },
        "af-2026-11-20-s2": { solved: true, clean: false },
        "af-2026-11-20-s3": { solved: false, failed: true }
      },
      profile: { rating: 1040, streak: 4 }
    });
    assert.equal(partialSummary.forgedCount, 4);
    assert.equal(partialSummary.solvedCount, 2);
    assert.equal(partialSummary.nextUnsolvedIndex, 2);
    assert.equal(partialSummary.slots[0].status, "solved");
    assert.equal(partialSummary.slots[1].status, "assisted");
    assert.equal(partialSummary.slots[2].status, "failed");
    assert.equal(partialSummary.slots[3].status, "unsolved");
    assert.equal(partialSummary.slots[4].status, "unforged");
    assert.equal(partialSummary.slots[4].ready, false);
  });

  test("src/puzzle-*.js contains zero references to api.chess.com/pub/puzzle", () => {
    for (const file of ["puzzle-engine.js", "puzzle-daily.js", "puzzle-generator.js", "puzzles.js"]) {
      const content = fs.readFileSync(path.join(rootDir, "src", file), "utf8");
      assert.equal(content.includes("pub/puzzle"), false, `Unexpected Chess.com daily fetch in src/${file}`);
    }
  });

  test("custom FEN puzzle PGNs with non-1 move numbers and Black-to-move round-trip cleanly for Game Review", () => {
    const startFen = "4r1k1/1p3ppp/p2q4/3p4/3P4/P2Q2P1/1P3P1P/4R1K1 b - - 0 28";
    const builder = new Chess(startFen);
    builder.header("Event", "Endgame Puzzle");
    builder.header("SetUp", "1");
    builder.header("FEN", startFen);
    builder.header("Result", "*");
    builder.move({ from: "e8", to: "e1" });
    builder.move({ from: "g1", to: "g2" });
    const pgn = builder.pgn({ maxWidth: 80 });

    const loaded = new Chess();
    loaded.loadPgn(pgn);
    const history = loaded.history({ verbose: true });
    assert.equal(history.length, 2);

    const replay = new Chess(startFen);
    for (const move of history) {
      assert.ok(replay.move({ from: move.from, to: move.to, promotion: move.promotion }));
    }
    assert.equal(replay.fen(), loaded.fen());
  });
});
