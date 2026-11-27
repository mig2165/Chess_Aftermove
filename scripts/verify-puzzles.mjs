import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { scoreFromInfo, whiteScore } from "../src/engine-logic.js";
import { forgeDailySet } from "../src/puzzle-generator.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "aftermove-forge-"));
const sfCjs = path.join(tmpDir, "sf.cjs");
const sfWasm = path.join(tmpDir, "sf.wasm");
fs.copyFileSync(path.join(root, "vendor/stockfish/stockfish-19-lite-single.js"), sfCjs);
fs.copyFileSync(path.join(root, "vendor/stockfish/stockfish-19-lite-single.wasm"), sfWasm);

function createNodeStockfishEngine() {
  const proc = spawn("node", [sfCjs], { stdio: ["pipe", "pipe", "inherit"] });
  const rl = readline.createInterface({ input: proc.stdout });
  let waiter = null;
  rl.on("line", (line) => waiter?.(line.trim()));

  function send(cmd) {
    proc.stdin.write(`${cmd}\n`);
  }
  function waitFor(pred) {
    return new Promise((resolve) => {
      waiter = (line) => {
        if (pred(line)) {
          waiter = null;
          resolve(line);
        }
      };
    });
  }

  return {
    async start() {
      const p1 = waitFor((l) => l === "uciok");
      send("uci");
      await p1;
      send("setoption name Hash value 16");
      send("setoption name MultiPV value 3");
      const p2 = waitFor((l) => l === "readyok");
      send("isready");
      await p2;
    },
    analyzeNodes(fen, nodes, timeoutMs = 6000) {
      return new Promise((resolve) => {
        const lines = {};
        const turn = fen.split(/\s+/)[1] || "w";
        const timer = setTimeout(() => {
          waiter = null;
          try {
            send("stop");
          } catch {
            // Process exited
          }
          resolve(lines);
        }, timeoutMs);

        waiter = (line) => {
          if (line.startsWith("info ") && line.includes(" score ") && line.includes(" pv ")) {
            const mpv = Number((line.match(/\bmultipv (\d+)/) || [, "1"])[1]);
            const isBound = /\b(lowerbound|upperbound)\b/.test(line);
            const sc = scoreFromInfo(line, turn);
            const pvMatch = line.match(/\bpv\s+(.+)$/);
            const pv = pvMatch ? pvMatch[1].trim().split(/\s+/).filter(Boolean) : [];
            if (sc && pv.length && (!isBound || !lines[mpv])) {
              const wCp = whiteScore(sc, sc.turn || turn);
              lines[mpv] = { cp: turn === "w" ? wCp : -wCp, pv, score: sc };
            }
          }
          if (line.startsWith("bestmove ")) {
            clearTimeout(timer);
            waiter = null;
            resolve(lines);
          }
        };

        send(`position fen ${fen}`);
        send(`go nodes ${nodes}`);
      });
    },
    stop() {
      waiter = null;
      try {
        send("quit");
      } catch {
        // Ignore
      }
      rl.close();
      proc.kill();
    }
  };
}

function playUci(chess, uci) {
  const promo = uci[4]?.toLowerCase();
  return chess.move(promo ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo } : { from: uci.slice(0, 2), to: uci.slice(2, 4) });
}

const engines = [createNodeStockfishEngine(), createNodeStockfishEngine()];
let failed = 0;

try {
  await Promise.all(engines.map((e) => e.start()));
  const startedAt = Date.now();
  const forged = await forgeDailySet(engines, "2026-11-20", { totalCount: 10 });
  const elapsedMs = Date.now() - startedAt;

  // Shut down second worker and use first worker for independent verification
  engines[1].stop();
  const verifier = engines[0];

  const seenIds = new Set();
  const seenFens = new Set();
  let passed = 0;

  console.log(`Forged ${forged.puzzles.filter(Boolean).length}/10 puzzles in ${elapsedMs}ms:`);

  for (let idx = 0; idx < 10; idx += 1) {
    const puzzle = forged.puzzles[idx];
    const errors = [];
    if (!puzzle) {
      errors.push("slot is null");
    } else {
      if (!puzzle.id || seenIds.has(puzzle.id)) errors.push(`duplicate/missing id ${puzzle.id}`);
      seenIds.add(puzzle.id);
      if (!puzzle.fen || seenFens.has(puzzle.fen)) errors.push(`duplicate/missing fen`);
      seenFens.add(puzzle.fen);
      if (puzzle.source !== "aftermove-stockfish") errors.push(`unexpected source ${puzzle.source}`);
      if (puzzle.hasSetupMove !== true) errors.push("hasSetupMove must be true");

      const chess = new Chess(puzzle.fen);
      const sanLine = [];
      let setupMoveObj = null;
      let firstSolverMoveObj = null;

      for (let i = 0; i < puzzle.moves.length; i += 1) {
        const played = playUci(chess, puzzle.moves[i]);
        if (!played) {
          errors.push(`illegal move at index ${i}: ${puzzle.moves[i]}`);
          break;
        }
        sanLine.push(played.san);
        if (i === 0) setupMoveObj = played;
        if (i === 1) firstSolverMoveObj = played;
      }

      if (!errors.length) {
        const afterSetup = new Chess(puzzle.fen);
        playUci(afterSetup, puzzle.moves[0]);
        const fenAfterSetup = afterSetup.fen();

        const afterFirst = new Chess(fenAfterSetup);
        playUci(afterFirst, puzzle.moves[1]);

        if (firstSolverMoveObj.to === setupMoveObj.to && !afterFirst.isCheckmate()) {
          const checkEval = await verifier.analyzeNodes(fenAfterSetup, 35000);
          if ((checkEval[1]?.cp ?? 0) < 90000) {
            errors.push("trivial single-move recapture of setup square");
          }
        }

        if (!afterFirst.isCheckmate()) {
          const check = await verifier.analyzeNodes(fenAfterSetup, 35000);
          const oppCheck = await verifier.analyzeNodes(afterFirst.fen(), 28000);
          const cpTop = check[1]?.cp ?? -99999;
          const cpAfter = -(oppCheck[1]?.cp ?? 0);
          const matchesTop = check[1]?.pv?.[0]?.toLowerCase() === puzzle.moves[1].toLowerCase();
          const closeToTop = cpTop >= 90000 ? cpAfter >= 90000 : (cpTop - cpAfter) <= 60;
          if (cpAfter < 220 || (!matchesTop && !closeToTop)) {
            errors.push(`failed verification: top=${check[1]?.pv?.[0]} (${cpTop}cp), played=${puzzle.moves[1]} (${cpAfter}cp)`);
          }
        }

        if (!errors.length) {
          passed += 1;
          console.log(
            `  #${idx + 1} [${puzzle.rating}] ${puzzle.title} (${puzzle.opening}) | themes=[${puzzle.themes.join(", ")}] | ${sanLine.join(" ")}`
          );
        }
      }
    }

    if (errors.length) {
      failed += 1;
      console.error(`FAIL #${idx + 1}: ${errors.join("; ")}`);
    }
  }

  console.log(`Puzzle verification complete: ${passed} passed, ${failed} failed out of 10`);
} finally {
  for (const e of engines) e.stop();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

if (failed > 0) process.exit(1);
