import { Chess } from "chess.js";
import { scoreFromInfo, whiteScore } from "./engine-logic.js";
import { dateKeyToOrdinal, isValidPuzzleMoveSequence, mulberry32 } from "./puzzle-engine.js";

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const PIECE_NAMES = {
  p: "Pawn",
  n: "Knight",
  b: "Bishop",
  r: "Rook",
  q: "Queen",
  k: "King"
};

export const SEED_CATALOG = [
  // 32 diverse sharp opening lines (middlegame forging)
  { kind: "middlegame", opening: "Italian Two Knights", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5", "exd5", "Na5"] },
  { kind: "middlegame", opening: "Evans Gambit", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "b4", "Bxb4", "c3", "Ba5", "d4", "exd4"] },
  { kind: "middlegame", opening: "Giuoco Piano", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d4", "exd4", "cxd4", "Bb4+"] },
  { kind: "middlegame", opening: "Scotch Gambit", moves: ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "Bc4", "Bc5", "c3", "Nf6"] },
  { kind: "middlegame", opening: "Scotch Mieses", moves: ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "Nxd4", "Bc5", "Be3", "Qf6", "c3", "Nge7"] },
  { kind: "middlegame", opening: "Ruy Lopez Closed", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "O-O"] },
  { kind: "middlegame", opening: "Ruy Lopez Berlin", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6", "O-O", "Nxe4", "d4", "Nd6", "Bxc6", "dxc6", "dxe5", "Nf5"] },
  { kind: "middlegame", opening: "King's Gambit Kieseritzky", moves: ["e4", "e5", "f4", "exf4", "Nf3", "g5", "h4", "g4", "Ne5", "Nf6"] },
  { kind: "middlegame", opening: "King's Gambit Accepted", moves: ["e4", "e5", "f4", "exf4", "Nf3", "g5", "Bc4", "Bg7", "O-O", "d6"] },
  { kind: "middlegame", opening: "Vienna Gambit", moves: ["e4", "e5", "Nc3", "Nf6", "f4", "d5", "fxe5", "Nxe4", "Nf3", "Be7", "d4", "O-O"] },
  { kind: "middlegame", opening: "Sicilian Najdorf", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6", "Bg5", "e6"] },
  { kind: "middlegame", opening: "Sicilian Dragon", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "g6", "Be3", "Bg7", "f3", "O-O"] },
  { kind: "middlegame", opening: "Smith-Morra Gambit", moves: ["e4", "c5", "d4", "cxd4", "c3", "dxc3", "Nxc3", "Nc6", "Nf3", "d6", "Bc4", "e6"] },
  { kind: "middlegame", opening: "Sicilian Alapin", moves: ["e4", "c5", "c3", "d5", "exd5", "Qxd5", "d4", "Nf6", "Nf3", "Bg4", "Be2", "e6"] },
  { kind: "middlegame", opening: "Sicilian Sveshnikov", moves: ["e4", "c5", "Nf3", "Nc6", "d4", "cxd4", "Nxd4", "e5", "Nb5", "d6", "N1c3", "a6"] },
  { kind: "middlegame", opening: "French Winawer", moves: ["e4", "e6", "d4", "d5", "Nc3", "Bb4", "e5", "c5", "a3", "Bxc3+", "bxc3", "Ne7"] },
  { kind: "middlegame", opening: "French Advance", moves: ["e4", "e6", "d4", "d5", "e5", "c5", "c3", "Nc6", "Nf3", "Qb6", "a3", "c4"] },
  { kind: "middlegame", opening: "Caro-Kann Classical", moves: ["e4", "c6", "d4", "d5", "Nc3", "dxe4", "Nxe4", "Bf5", "Ng3", "Bg6", "h4", "h6"] },
  { kind: "middlegame", opening: "Caro-Kann Fantasy", moves: ["e4", "c6", "d4", "d5", "f3", "dxe4", "fxe4", "e5", "Nf3", "Bg4", "Bc4", "Nd7"] },
  { kind: "middlegame", opening: "Scandinavian Mainline", moves: ["e4", "d5", "exd5", "Qxd5", "Nc3", "Qa5", "d4", "Nf6", "Nf3", "Bf5", "Bc4", "e6"] },
  { kind: "middlegame", opening: "Petrov Classical", moves: ["e4", "e5", "Nf3", "Nf6", "Nxe5", "d6", "Nf3", "Nxe4", "d4", "d5", "Bd3", "Nc6"] },
  { kind: "middlegame", opening: "Alekhine Four Pawns", moves: ["e4", "Nf6", "e5", "Nd5", "d4", "d6", "c4", "Nb6", "f4", "dxe5", "fxe5", "Nc6"] },
  { kind: "middlegame", opening: "Queen's Gambit Declined", moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Nbd7", "e3", "c6", "Nf3", "Qa5"] },
  { kind: "middlegame", opening: "Slav Defense", moves: ["d4", "d5", "c4", "c6", "Nf3", "Nf6", "Nc3", "dxc4", "a4", "Bf5", "e3", "e6"] },
  { kind: "middlegame", opening: "Queen's Gambit Accepted", moves: ["d4", "d5", "c4", "dxc4", "e4", "e5", "Nf3", "exd4", "Bxc4", "Nc6", "O-O", "Be6"] },
  { kind: "middlegame", opening: "Nimzo-Indian Classical", moves: ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4", "Qc2", "O-O", "a3", "Bxc3+", "Qxc3", "b6"] },
  { kind: "middlegame", opening: "King's Indian Four Pawns", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "Bg7", "e4", "d6", "f4", "O-O", "Nf3", "c5"] },
  { kind: "middlegame", opening: "Grunfeld Exchange", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "d5", "cxd5", "Nxd5", "e4", "Nxc3", "bxc3", "Bg7"] },
  { kind: "middlegame", opening: "Benko Gambit", moves: ["d4", "Nf6", "c4", "c5", "d5", "b5", "cxb5", "a6", "bxa6", "g6", "Nc3", "Bxa6"] },
  { kind: "middlegame", opening: "Pirc Austrian Attack", moves: ["e4", "d6", "d4", "Nf6", "Nc3", "g6", "f4", "Bg7", "Nf3", "O-O", "Bd3", "c5"] },
  { kind: "middlegame", opening: "Dutch Leningrad", moves: ["d4", "f5", "g3", "Nf6", "Bg2", "g6", "Nf3", "Bg7", "O-O", "O-O", "c4", "d6"] },
  { kind: "middlegame", opening: "Catalan Open", moves: ["d4", "Nf6", "c4", "e6", "g3", "d5", "Bg2", "dxc4", "Nf3", "a6", "O-O", "b5"] },

  // 12 realistic endgame & late-middlegame starting FENs
  { kind: "endgame", opening: "Rook & Pawns Endgame", fen: "2r3k1/pp3ppp/4p3/3pP3/1P1P4/P3R3/5PPP/6K1 w - - 0 28" },
  { kind: "endgame", opening: "Queen & Rook Endgame", fen: "4r1k1/1p3ppp/p2q4/3p4/3P4/P2Q2P1/1P3P1P/4R1K1 w - - 0 26" },
  { kind: "endgame", opening: "Opposite Bishops + Rooks", fen: "2r2rk1/pp3ppp/4b3/3p4/3P4/4B3/PP3PPP/2R2RK1 w - - 0 22" },
  { kind: "endgame", opening: "Knight vs Bishop Endgame", fen: "6k1/pp3ppp/3bp3/2p5/2P5/1P3N2/P4PPP/6K1 w - - 0 30" },
  { kind: "endgame", opening: "Passed Pawn Rook Race", fen: "r7/p4pkp/1p4p1/2pP4/4P3/P3R3/5PPP/6K1 w - - 0 34" },
  { kind: "endgame", opening: "Double Rook Endgame", fen: "3r2k1/1p3ppp/p1r5/P2p4/1P1P4/4R3/5PPP/2R3K1 w - - 0 29" },
  { kind: "endgame", opening: "Queen & Minor Endgame", fen: "2q3k1/pp3ppp/4b3/3p4/3P4/2NQ4/PP3PPP/6K1 w - - 0 24" },
  { kind: "endgame", opening: "Opposite-Side Castling Attack", fen: "2kr3r/ppp2ppp/2n1bn2/3q4/3P4/2NB1N2/PPP1QPPP/2KR3R w - - 0 14" },
  { kind: "endgame", opening: "Symmetric Piece Balance", fen: "2r2rk1/1p2bppp/p2pbn2/4p3/4P3/1NN1B3/PPP2PPP/2RR2K1 w - - 0 18" },
  { kind: "endgame", opening: "Minor Piece Tactics", fen: "6k1/1p2nppp/p2bp3/2p5/3P4/2P1B3/PP3PPP/5NK1 w - - 0 32" },
  { kind: "endgame", opening: "Queen & Opposite Bishops", fen: "3q2k1/1p3ppp/p2b4/3p4/3P4/1P2B3/P4PPP/2Q3K1 w - - 0 28" },
  { kind: "endgame", opening: "Two Bishops vs Two Knights", fen: "5bk1/1p3ppp/p1n1pn2/3p4/3P4/2PB1N2/PP3PPP/2B3K1 w - - 0 25" }
];

function playUciMove(chess, uci) {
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

export function createStockfishWorkerEngine(workerUrl) {
  const worker = new Worker(workerUrl);
  let waiter = null;
  let needsSync = false;

  worker.addEventListener("message", (event) => {
    const line = typeof event.data === "string" ? event.data.trim() : String(event.data).trim();
    waiter?.(line);
  });
  worker.addEventListener("error", (event) => {
    waiter?.(null, new Error(event.message || "Stockfish worker failed to load."));
  });

  function send(cmd) {
    worker.postMessage(cmd);
  }

  function waitFor(predicate, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiter = null;
        reject(new Error("Stockfish engine did not respond in time."));
      }, timeoutMs);
      waiter = (line, error) => {
        if (error) {
          clearTimeout(timer);
          waiter = null;
          reject(error);
        } else if (predicate(line)) {
          clearTimeout(timer);
          waiter = null;
          resolve(line);
        }
      };
    });
  }

  return {
    async start() {
      const uciPromise = waitFor((l) => l === "uciok");
      send("uci");
      await uciPromise;
      send("setoption name Hash value 16");
      send("setoption name MultiPV value 3");
      const readyPromise = waitFor((l) => l === "readyok");
      send("isready");
      await readyPromise;
    },

    async analyzeNodes(fen, nodes, timeoutMs = 5000) {
      if (needsSync) {
        needsSync = false;
        try {
          const syncPromise = waitFor((l) => l === "readyok", 3000);
          send("isready");
          await syncPromise;
        } catch {
          return {};
        }
      }

      return new Promise((resolve) => {
        const lines = {};
        const turn = fen.split(/\s+/)[1] || "w";
        const timer = setTimeout(() => {
          waiter = null;
          needsSync = true;
          try {
            send("stop");
          } catch {
            // Worker already stopped
          }
          resolve({});
        }, timeoutMs);

        waiter = (line, error) => {
          if (error) {
            clearTimeout(timer);
            waiter = null;
            resolve({});
            return;
          }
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
      worker.terminate();
    }
  };
}

export function isNaturalBlunderMove(moveObj) {
  if (!moveObj) return false;
  if (!moveObj.captured && !moveObj.san?.includes("+")) {
    const file = moveObj.to?.[0];
    const rank = Number(moveObj.to?.[1]);
    if ((moveObj.piece === "n" || moveObj.piece === "b") && (file === "a" || file === "h") && (rank === 1 || rank === 3 || rank === 6 || rank === 8)) {
      return false;
    }
  }
  return true;
}

export function isUniqueFirst(lines) {
  if (!lines?.[1]) return false;
  const cp1 = lines[1].cp;
  const cp2 = lines[2] ? lines[2].cp : -99999;
  if (cp1 >= 90000) return cp2 < 90000;
  return cp1 >= 280 && cp2 <= 120 && (cp1 - cp2) >= 240;
}

export function isUniqueFollowup(lines) {
  if (!lines?.[1]) return false;
  const cp1 = lines[1].cp;
  const cp2 = lines[2] ? lines[2].cp : -99999;
  if (cp1 >= 90000) {
    const fasterMate =
      lines[1].score?.type === "mate"
      && lines[2]?.score?.type === "mate"
      && Math.abs(lines[1].score.value) < Math.abs(lines[2].score.value);
    return cp2 < 90000 || fasterMate;
  }
  return cp1 >= 250 && (cp1 - cp2) >= 200;
}

function findSquareOfKing(chess, color) {
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (cell && cell.type === "k" && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

function squareCoords(sq) {
  return [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
}

function coordToSquare(fileIdx, rankIdx) {
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) return null;
  return `${String.fromCharCode(97 + fileIdx)}${rankIdx + 1}`;
}

function countAttackedHighValueTargets(chess, attackerSq, targetColor) {
  // Use chess.attackers from target squares (available in chess.js v1.4) or ray scan via temp moves
  const board = chess.board();
  let targets = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (!cell || cell.color !== targetColor) continue;
      if (PIECE_VALUES[cell.type] < 3 && cell.type !== "k") continue;
      const attackers = typeof chess.attackers === "function"
        ? chess.attackers(cell.square, chess.get(attackerSq)?.color)
        : [];
      if (attackers.includes(attackerSq)) {
        targets += 1;
      }
    }
  }
  return targets;
}

function hasSliderPinOrSkewer(chess, sliderSq, moverColor) {
  const piece = chess.get(sliderSq);
  if (!piece || piece.color !== moverColor) return false;
  if (!["b", "r", "q"].includes(piece.type)) return false;

  const diagDirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const orthoDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const dirs = piece.type === "b" ? diagDirs : piece.type === "r" ? orthoDirs : [...diagDirs, ...orthoDirs];
  const [f0, r0] = squareCoords(sliderSq);

  for (const [df, dr] of dirs) {
    let firstEnemy = null;
    for (let step = 1; step < 8; step += 1) {
      const sq = coordToSquare(f0 + df * step, r0 + dr * step);
      if (!sq) break;
      const occupant = chess.get(sq);
      if (!occupant) continue;
      if (occupant.color === moverColor) break;
      if (!firstEnemy) {
        firstEnemy = occupant;
      } else {
        if (occupant.type === "k" || PIECE_VALUES[occupant.type] > PIECE_VALUES[firstEnemy.type]) {
          return true;
        }
        break;
      }
    }
  }
  return false;
}

function nonPawnMaterial(chess) {
  let total = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (!cell || cell.type === "k" || cell.type === "p") continue;
      total += PIECE_VALUES[cell.type];
    }
  }
  return total;
}

export function classifyGeneratedPuzzle(fen, moves, meta = {}) {
  const chess = new Chess(fen);
  const setupMove = playUciMove(chess, moves[0]);
  const solverColor = chess.turn();
  const oppColor = solverColor === "w" ? "b" : "w";

  const played = [];
  for (let i = 1; i < moves.length; i += 1) {
    const isSolverTurn = (i - 1) % 2 === 0;
    const m = playUciMove(chess, moves[i]);
    if (!m) break;
    played.push({ move: m, isSolverTurn, fenAfter: chess.fen(), isMate: chess.isCheckmate(), inCheck: chess.inCheck() });
  }

  const solverMoves = played.filter((entry) => entry.isSolverTurn);
  const firstSolver = solverMoves[0]?.move || null;
  const themeSet = new Set();

  // Checkmate depth & pattern detection
  const lastEntry = played[played.length - 1];
  let mateDepth = null;
  if (lastEntry?.isMate) {
    mateDepth = solverMoves.length;
    if (mateDepth === 1) themeSet.add("Mate in 1");
    else if (mateDepth === 2) themeSet.add("Mate in 2");
    else themeSet.add(`Mate in ${mateDepth}`);

    const matedKingSq = findSquareOfKing(chess, oppColor);
    if (matedKingSq) {
      const [kf, kr] = squareCoords(matedKingSq);
      if (kr === 0 || kr === 7) {
        const escapeRank = kr === 0 ? 1 : 6;
        let blockedOwnPawns = 0;
        for (const df of [-1, 0, 1]) {
          const sq = coordToSquare(kf + df, escapeRank);
          if (!sq) continue;
          const p = chess.get(sq);
          if (p && p.color === oppColor && p.type === "p") blockedOwnPawns += 1;
        }
        if (blockedOwnPawns >= 2) themeSet.add("Back Rank Mate");
      }
      if (lastEntry.move.piece === "n") {
        let surrounded = true;
        for (const df of [-1, 0, 1]) {
          for (const dr of [-1, 0, 1]) {
            if (df === 0 && dr === 0) continue;
            const sq = coordToSquare(kf + df, kr + dr);
            if (!sq) continue;
            const p = chess.get(sq);
            if (!p || p.color !== oppColor) surrounded = false;
          }
        }
        if (surrounded) themeSet.add("Smothered Mate");
      }
    }
  }

  // Promotion detection
  if (solverMoves.some((e) => Boolean(e.move.promotion))) {
    themeSet.add("Promotion");
  }

  // Sacrifice detection: solver plays a piece worth >= 3 and opponent immediately recaptures it on next ply
  let hasSacrifice = false;
  for (let i = 0; i < played.length - 1; i += 1) {
    const cur = played[i];
    const nxt = played[i + 1];
    if (
      cur.isSolverTurn
      && !nxt.isSolverTurn
      && PIECE_VALUES[cur.move.piece] >= 3
      && nxt.move.to === cur.move.to
      && PIECE_VALUES[cur.move.piece] > PIECE_VALUES[cur.move.captured || "p"]
    ) {
      hasSacrifice = true;
      break;
    }
  }
  if (hasSacrifice) themeSet.add("Sacrifice");

  // Fork, Discovered Check / Double Check, Pin / Skewer on solver moves
  let hasFork = false;
  let hasDiscoveredOrDoubleCheck = false;
  let hasPinSkewer = false;
  for (const entry of solverMoves) {
    const state = new Chess(entry.fenAfter);
    if (countAttackedHighValueTargets(state, entry.move.to, oppColor) >= 2) {
      hasFork = true;
    }
    if (entry.inCheck) {
      const oppKingSq = findSquareOfKing(state, oppColor);
      if (oppKingSq && typeof state.attackers === "function") {
        const kingAttackers = state.attackers(oppKingSq, solverColor);
        if (kingAttackers.length >= 2) {
          hasDiscoveredOrDoubleCheck = true;
        } else if (kingAttackers.length === 1 && kingAttackers[0] !== entry.move.to) {
          hasDiscoveredOrDoubleCheck = true;
        }
      }
    }
    if (hasSliderPinOrSkewer(state, entry.move.to, solverColor)) {
      hasPinSkewer = true;
    }
  }
  if (hasFork) themeSet.add("Fork");
  if (hasDiscoveredOrDoubleCheck) themeSet.add("Discovered Attack");
  if (hasPinSkewer) themeSet.add("Pin & Skewer");

  // Quiet move detection
  if (firstSolver && !firstSolver.captured && !played[0]?.inCheck && mateDepth !== 1) {
    themeSet.add("Quiet Move");
  }

  // Endgame tag
  if (meta.kind === "endgame" || nonPawnMaterial(new Chess(fen)) <= 20) {
    themeSet.add("Endgame");
  }

  if (themeSet.size === 0 || (themeSet.size === 1 && themeSet.has("Endgame"))) {
    themeSet.add(solverMoves.length >= 2 ? "Winning Combination" : "Tactical Strike");
  }

  const themes = [...themeSet].slice(0, 4);

  // Estimate difficulty rating cleanly in [750, 1950]
  let rating = solverMoves.length <= 1 ? 920 : solverMoves.length === 2 ? 1290 : 1560;
  if (mateDepth === 1) rating -= 160;
  if (themeSet.has("Back Rank Mate")) rating -= 60;
  if (themeSet.has("Quiet Move")) rating += 220;
  if (hasSacrifice) rating += 210;
  if (themeSet.has("Promotion")) rating += 130;
  if (themeSet.has("Endgame")) rating += 90;
  if (typeof meta.slotIndex === "number") rating += meta.slotIndex * 25;
  rating = Math.max(750, Math.min(1950, Math.round(rating / 10) * 10));

  // Build crisp human title
  const pieceWord = firstSolver ? (PIECE_NAMES[firstSolver.piece] || "Tactical") : "Tactical";
  let title = `${pieceWord} Tactical Strike`;
  if (themeSet.has("Smothered Mate")) title = "Smothered Mate Combination";
  else if (themeSet.has("Back Rank Mate")) title = `${pieceWord} Back Rank Mate`;
  else if (mateDepth === 1) title = `${pieceWord} Checkmate in 1`;
  else if (mateDepth && mateDepth >= 2) title = `Forced Mate in ${mateDepth}`;
  else if (hasSacrifice) title = `${pieceWord} Sacrifice Combination`;
  else if (themeSet.has("Promotion")) title = "Pawn Promotion Breakthrough";
  else if (hasFork) title = `${pieceWord} Double Attack`;
  else if (hasDiscoveredOrDoubleCheck) title = "Discovered Attack Strike";
  else if (hasPinSkewer) title = `${pieceWord} Pin & Skewer`;
  else if (themeSet.has("Quiet Move")) title = `Quiet ${pieceWord} Decider`;
  else if (themeSet.has("Endgame")) title = "Endgame Precision Strike";
  else if (solverMoves.length >= 2) title = `${pieceWord} Winning Combination`;

  return { title, themes, rating, setupSan: setupMove?.san || "" };
}

function initializeSeedBoard(seed) {
  if (seed.fen) return new Chess(seed.fen);
  const chess = new Chess();
  for (const san of seed.moves || []) {
    chess.move(san);
  }
  return chess;
}

export async function forgeSinglePuzzle(
  engine,
  { dateKey, slotIndex, usedFens = new Set(), maxAttempts = 8, shouldCancel = null }
) {
  const seedInt = dateKeyToOrdinal(dateKey) * 104729 + slotIndex * 7919 + 42;
  const rand = mulberry32(seedInt);

  const shuffledSeeds = [...SEED_CATALOG];
  for (let i = shuffledSeeds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [shuffledSeeds[i], shuffledSeeds[j]] = [shuffledSeeds[j], shuffledSeeds[i]];
  }

  // Slots 7 and 9 prioritize endgame seeds first
  if (slotIndex === 7 || slotIndex === 9) {
    shuffledSeeds.sort((a, b) => (b.kind === "endgame" ? 1 : 0) - (a.kind === "endgame" ? 1 : 0));
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (shouldCancel?.()) return null;
    const seed = shuffledSeeds[attempt % shuffledSeeds.length];
    const chess = initializeSeedBoard(seed);

    const advancePlies = seed.kind === "endgame"
      ? 4 + Math.floor(rand() * 7)
      : 6 + Math.floor(rand() * 11);

    for (let p = 0; p < advancePlies && !chess.isGameOver(); p += 1) {
      if (shouldCancel?.()) return null;
      const res = await engine.analyzeNodes(chess.fen(), 1600);
      const choices = [res[1], res[2], res[3]].filter((entry) => entry?.pv?.[0]);
      if (!choices.length) break;
      const picked = choices[Math.floor(rand() * choices.length)];
      if (!playUciMove(chess, picked.pv[0])) break;
    }

    for (let step = 0; step < 6 && !chess.isGameOver(); step += 1) {
      if (shouldCancel?.()) return null;
      const fenBefore = chess.fen();
      if (usedFens.has(fenBefore)) {
        const res = await engine.analyzeNodes(fenBefore, 2000);
        if (!res[1]?.pv?.[0] || !playUciMove(chess, res[1].pv[0])) break;
        continue;
      }

      const base = await engine.analyzeNodes(fenBefore, 3200);
      if (!base[1]?.pv?.[0]) break;
      if (Math.abs(base[1].cp) > 200) {
        if (!playUciMove(chess, base[1].pv[0])) break;
        continue;
      }

      const legals = chess.moves({ verbose: true }).filter(isNaturalBlunderMove);
      for (let i = legals.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rand() * (i + 1));
        [legals[i], legals[j]] = [legals[j], legals[i]];
      }
      const candidates = legals
        .sort((a, b) => (a.captured ? 1 : 0) - (b.captured ? 1 : 0))
        .slice(0, 7);

      const requireRich = slotIndex >= 3 && attempt < 3;

      for (const cand of candidates) {
        if (shouldCancel?.()) return null;
        const setupUci = `${cand.from}${cand.to}${cand.promotion || ""}`;
        if (setupUci === base[1].pv[0]) continue;

        const test = new Chess(fenBefore);
        const sm = test.move(cand);
        if (!sm || test.isGameOver()) continue;

        const quick = await engine.analyzeNodes(test.fen(), 3500);
        if (!quick[1]?.pv?.[0]) continue;
        const q1 = quick[1].cp;
        const q2 = quick[2] ? quick[2].cp : -99999;
        const quickPass = (q1 >= 250 && q2 <= 160 && (q1 - q2) >= 180) || (q1 >= 90000 && q2 < 90000);
        if (!quickPass) continue;
        if (quick[1].pv[0].slice(2, 4) === cand.to && q1 < 90000) continue;

        // Deep verification on promising blunder candidate
        const v1 = await engine.analyzeNodes(test.fen(), 22000);
        if (!isUniqueFirst(v1)) continue;

        const firstUci = v1[1].pv[0];
        const afterFirst = new Chess(test.fen());
        const fm = playUciMove(afterFirst, firstUci);
        if (!fm) continue;

        if (fm.to === sm.to && !afterFirst.isCheckmate() && v1[1].cp < 90000) continue;

        const moves = [setupUci, firstUci];
        for (let ext = 0; ext < 3 && !afterFirst.isGameOver(); ext += 1) {
          const opp = await engine.analyzeNodes(afterFirst.fen(), 8000);
          if (!opp[1]?.pv?.[0]) break;
          const replyUci = opp[1].pv[0];
          const nextPos = new Chess(afterFirst.fen());
          if (!playUciMove(nextPos, replyUci) || nextPos.isGameOver()) break;
          const vNext = await engine.analyzeNodes(nextPos.fen(), 22000);
          if (!isUniqueFollowup(vNext) || !vNext[1]?.pv?.[0]) break;
          playUciMove(afterFirst, replyUci);
          if (!playUciMove(afterFirst, vNext[1].pv[0])) break;
          moves.push(replyUci, vNext[1].pv[0]);
        }

        const isRich =
          moves.length >= 4
          || !fm.captured
          || afterFirst.isCheckmate()
          || Boolean(fm.promotion)
          || seed.kind === "endgame";

        if (requireRich && !isRich) continue;
        if (!isValidPuzzleMoveSequence(fenBefore, moves)) continue;

        const { title, themes, rating } = classifyGeneratedPuzzle(fenBefore, moves, {
          kind: seed.kind,
          opening: seed.opening,
          slotIndex
        });

        usedFens.add(fenBefore);
        return {
          id: `af-${dateKey}-s${slotIndex + 1}`,
          title,
          fen: fenBefore,
          moves,
          hasSetupMove: true,
          rating,
          themes,
          opening: seed.opening,
          kind: seed.kind,
          source: "aftermove-stockfish"
        };
      }

      if (!playUciMove(chess, base[1].pv[0])) break;
    }
  }

  return null;
}

export async function forgeDailySet(
  engines,
  dateKey,
  { existingPuzzles = [], priorityIndex = 0, totalCount = 10, onPuzzleForged = null, shouldCancel = null } = {}
) {
  const pool = Array.isArray(engines) && engines.length ? engines : [engines].filter(Boolean);
  const puzzles = Array.from({ length: totalCount }, (_, i) => existingPuzzles[i] || null);
  const usedFens = new Set(puzzles.filter(Boolean).map((p) => p.fen));

  const missing = [];
  for (let i = 0; i < totalCount; i += 1) {
    if (!puzzles[i]) missing.push(i);
  }

  // Prioritize the requested puzzle slot first
  missing.sort((a, b) => (a === priorityIndex ? -1 : b === priorityIndex ? 1 : a - b));

  let cursor = 0;
  async function runWorker(engine) {
    while (cursor < missing.length) {
      if (shouldCancel?.()) return;
      const slotIndex = missing[cursor];
      cursor += 1;
      const puzzle = await forgeSinglePuzzle(engine, {
        dateKey,
        slotIndex,
        usedFens,
        shouldCancel
      });
      if (shouldCancel?.()) return;
      if (puzzle) {
        puzzles[slotIndex] = puzzle;
        usedFens.add(puzzle.fen);
        await onPuzzleForged?.(slotIndex, puzzle, puzzles);
      }
    }
  }

  await Promise.all(pool.map((engine) => runWorker(engine)));
  return {
    date: dateKey,
    version: 3,
    puzzles
  };
}
