import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { extractBlunderPuzzles, mergeBlunderDeck } from "../src/blunder-puzzles.js";
import { createGameHistoryEntry, summarizeHistoryTrends, upsertGameHistory } from "../src/game-history.js";

describe("blunder-puzzles extraction & deck merging", () => {
  test("extracts legal blunder puzzles with opponent setup move and deduplicates merges", () => {
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4?? (best is Bc5 or Nf6)
    const chess = new Chess();
    const positions = [chess.fen()];
    const moves = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nd4"];
    for (const san of moves) {
      chess.move(san);
      positions.push(chess.fen());
    }
    const gameHistory = chess.history({ verbose: true });

    const entries = [
      { ply: 6, turn: "b", actualSan: "Nd4", bestSan: "Nf6", bestMove: "g8f6", bestPv: ["g8f6", "d2d3", "f8c5"], loss: 260, category: "blunder" },
      { ply: 5, turn: "w", actualSan: "Bc4", bestSan: "Bc4", bestMove: "f1c4", bestPv: ["f1c4"], loss: 0, category: "best" }
    ];

    const extracted = extractBlunderPuzzles({
      entries,
      positions,
      gameHistory,
      headers: { White: "Alice", Black: "Bob" },
      playerSide: "b"
    });

    assert.equal(extracted.length, 1);
    const puzzle = extracted[0];
    assert.equal(puzzle.source, "your-games");
    assert.equal(puzzle.hasSetupMove, true);
    assert.equal(puzzle.playedSan, "Nd4");
    assert.equal(puzzle.bestSan, "Nf6");
    assert.equal(puzzle.moves[0], "f1c4"); // White's setup move before Black's blunder
    assert.deepEqual(puzzle.moves.slice(1), ["g8f6", "d2d3", "f8c5"]);

    // Verify all moves replay legally on chess.js
    const verify = new Chess(puzzle.fen);
    for (const uci of puzzle.moves) {
      assert.ok(verify.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
    }

    // Merge preserves solved status and avoids duplicates
    const existing = [{ ...puzzle, solved: true, attempts: 2 }];
    const merged = mergeBlunderDeck(existing, extracted);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].solved, true);
    assert.equal(merged[0].attempts, 2);
  });
});

describe("game-history persistence & trend analytics", () => {
  test("creates deterministic entries, upserts without duplicates, and computes accuracy trends", () => {
    const mkEntries = (lossW) => [
      { ply: 1, turn: "w", actualSan: "e4", loss: lossW, category: lossW >= 200 ? "blunder" : "best" },
      { ply: 2, turn: "b", actualSan: "e5", loss: 10, category: "best" }
    ];

    const g1 = createGameHistoryEntry({
      pgn: "1. e4 e5 *",
      headers: { White: "mig2165", Black: "Opp1", Date: "2026.11.20", Result: "1-0" },
      entries: mkEntries(250),
      opening: { eco: "C20", name: "King's Pawn" },
      username: "mig2165"
    });
    assert.equal(g1.userSide, "w");
    assert.equal(g1.userBlunders, 1);
    assert.equal(g1.opening, "King's Pawn");

    let history = upsertGameHistory([], g1);
    // Upserting same game replaces instead of duplicating
    history = upsertGameHistory(history, { ...g1, depth: 14 });
    assert.equal(history.length, 1);
    assert.equal(history[0].depth, 14);

    // Add 3 more games with higher accuracy to verify positive trendDelta
    for (let i = 2; i <= 4; i += 1) {
      const g = createGameHistoryEntry({
        pgn: `1. e4 e5 2. Nf3 Nc6 *`,
        headers: { White: "mig2165", Black: `Opp${i}`, Date: `2026.11.2${i}`, Result: "1-0" },
        entries: mkEntries(i >= 3 ? 0 : 220),
        opening: { eco: "C44", name: "Italian Game" },
        username: "mig2165"
      });
      history = upsertGameHistory(history, g);
    }

    const summary = summarizeHistoryTrends(history);
    assert.equal(summary.totalGames, 4);
    assert.ok(summary.avgAccuracy > 0);
    assert.ok(summary.trendDelta > 0, `Expected positive accuracy trend, got ${summary.trendDelta}`);
    assert.equal(summary.sparkline.length, 4);
    assert.equal(summary.topOpenings[0].name, "Italian Game");
  });

  test("hashes full PGN so two games with identical headers and first 6 moves never collide", () => {
    const headers = { White: "Alice", Black: "Bob", Date: "2026.11.27", Result: "1-0" };
    const entriesA = [
      { ply: 1, turn: "w", actualSan: "e4", loss: 0, category: "best" },
      { ply: 2, turn: "b", actualSan: "e5", loss: 0, category: "best" },
      { ply: 3, turn: "w", actualSan: "Nf3", loss: 0, category: "best" },
      { ply: 4, turn: "b", actualSan: "Nc6", loss: 0, category: "best" },
      { ply: 5, turn: "w", actualSan: "Bc4", loss: 0, category: "best" },
      { ply: 6, turn: "b", actualSan: "Bc5", loss: 0, category: "best" },
      { ply: 7, turn: "w", actualSan: "c3", loss: 0, category: "best" }
    ];
    const entriesB = [
      ...entriesA.slice(0, 6),
      { ply: 7, turn: "w", actualSan: "d3", loss: 0, category: "best" }
    ];

    const gameA = createGameHistoryEntry({
      pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 1-0",
      headers,
      entries: entriesA
    });
    const gameB = createGameHistoryEntry({
      pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 1-0",
      headers,
      entries: entriesB
    });

    assert.notEqual(gameA.id, gameB.id, "Games diverging after move 3 must not share a history ID");

    let history = upsertGameHistory([], gameA);
    history = upsertGameHistory(history, gameB);
    assert.equal(history.length, 2);
  });
});
