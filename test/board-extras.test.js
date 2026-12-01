import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import {
  buildEvalGraphData,
  computeMaterialState,
  squareEdgeLabels
} from "../src/board-extras.js";

describe("board-extras coordinates, material tracker, and eval graph", () => {
  test("squareEdgeLabels returns rank on col 0 and file on row 7 for both orientations", () => {
    // Unflipped: top-left (0,0) is a8 -> rank "8", bottom-left (7,0) is a1 -> rank "1" & file "a", bottom-right (7,7) -> file "h"
    assert.deepEqual(squareEdgeLabels(0, 0, false), { rankLabel: "8", fileLabel: "" });
    assert.deepEqual(squareEdgeLabels(7, 0, false), { rankLabel: "1", fileLabel: "a" });
    assert.deepEqual(squareEdgeLabels(7, 7, false), { rankLabel: "", fileLabel: "h" });
    assert.deepEqual(squareEdgeLabels(3, 4, false), { rankLabel: "", fileLabel: "" });

    // Flipped (Black at bottom): top-left (0,0) is h1 -> rank "1", bottom-left (7,0) is h8 -> rank "8" & file "h", bottom-right (7,7) -> file "a"
    assert.deepEqual(squareEdgeLabels(0, 0, true), { rankLabel: "1", fileLabel: "" });
    assert.deepEqual(squareEdgeLabels(7, 0, true), { rankLabel: "8", fileLabel: "h" });
    assert.deepEqual(squareEdgeLabels(7, 7, true), { rankLabel: "", fileLabel: "a" });
  });

  test("computeMaterialState tracks captured pieces and net material differential", () => {
    const game = new Chess();
    const startMat = computeMaterialState(game.fen());
    assert.equal(startMat.diff, 0);
    assert.equal(startMat.capturedByWhite.length, 0);
    assert.equal(startMat.capturedByBlack.length, 0);

    // 1. e4 d5 2. exd5 (White captures a black pawn -> +1)
    game.move("e4");
    game.move("d5");
    game.move("exd5");
    const afterPawnCap = computeMaterialState(game.fen());
    assert.equal(afterPawnCap.diff, 1);
    assert.deepEqual(afterPawnCap.capturedByWhite, ["♟"]);
    assert.equal(afterPawnCap.capturedByBlack.length, 0);
  });

  test("buildEvalGraphData generates valid SVG paths and critical move markers", () => {
    const entries = [
      { ply: 1, turn: "w", actualSan: "e4", category: "book", beforeScore: { type: "cp", value: 20, turn: "w" }, afterScore: { type: "cp", value: -25, turn: "b" } },
      { ply: 2, turn: "b", actualSan: "f6", category: "inaccuracy", beforeScore: { type: "cp", value: -25, turn: "b" }, afterScore: { type: "cp", value: 90, turn: "w" } },
      { ply: 3, turn: "w", actualSan: "Qh5+", category: "best", beforeScore: { type: "cp", value: 90, turn: "w" }, afterScore: { type: "cp", value: -350, turn: "b" } },
      { ply: 4, turn: "b", actualSan: "g6", category: "blunder", beforeScore: { type: "cp", value: -350, turn: "b" }, afterScore: { type: "cp", value: 650, turn: "w" } }
    ];
    const graph = buildEvalGraphData(entries, 300, 64);
    assert.ok(graph);
    assert.equal(graph.points.length, 5); // ply 0..4
    assert.ok(graph.linePath.startsWith("M "));
    assert.equal(graph.markers.length, 1);
    assert.equal(graph.markers[0].ply, 4);
    assert.equal(graph.markers[0].category, "blunder");
  });
});
