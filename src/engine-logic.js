import { Chess } from "chess.js";

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function whiteScore(score, turn) {
  if (!score) return 0;
  const value = score.type === "mate" ? Math.sign(score.value) * 100000 : score.value;
  return turn === "w" ? value : -value;
}

export function moveLoss(beforeScore, afterScore, turn) {
  const before = whiteScore(beforeScore, turn);
  const after = whiteScore(afterScore, turn === "w" ? "b" : "w");
  return turn === "w" ? before - after : after - before;
}

export function classify(loss) {
  if (loss >= 300) return "blunder";
  if (loss >= 150) return "mistake";
  if (loss >= 75) return "inaccuracy";
  if (loss <= -100) return "strong";
  return null;
}

export function isBadMove(categoryOrEntry) {
  if (!categoryOrEntry) return false;
  const category = typeof categoryOrEntry === "string" ? categoryOrEntry : categoryOrEntry.category;
  if (category) {
    return category === "blunder" || category === "mistake" || category === "inaccuracy" || category === "miss";
  }
  const loss = typeof categoryOrEntry === "object" ? categoryOrEntry.loss : null;
  return typeof loss === "number" && loss >= 75;
}

export function winPercentFromCp(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function moverWinPercent(score, turn) {
  if (!score) return 50;
  const whiteCp = whiteScore(score, score.turn || turn);
  const moverCp = turn === "w" ? whiteCp : -whiteCp;
  if (moverCp >= 99999) return 100;
  if (moverCp <= -99999) return 0;
  return winPercentFromCp(moverCp);
}

export function moveWinLoss(beforeScore, afterScore, turn) {
  const beforeWin = moverWinPercent(beforeScore, turn);
  const afterWin = moverWinPercent(
    { ...afterScore, turn: afterScore?.turn || (turn === "w" ? "b" : "w") },
    turn
  );
  return beforeWin - afterWin;
}

export function moveAccuracy(loss) {
  if (typeof loss !== "number" || isNaN(loss) || loss <= 0) return 100;
  const raw = 103.1668 * Math.exp(-0.049 * (loss / 10)) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function moveWinAccuracy(winLoss, cpLoss = null, { stillCrushing = false } = {}) {
  const cleanWinLoss = typeof winLoss === "number" && !isNaN(winLoss) ? Math.max(0, winLoss) : 0;
  const cleanCpLoss = typeof cpLoss === "number" && !isNaN(cpLoss) ? Math.max(0, cpLoss) : 0;

  if (cleanWinLoss <= 0.15 && (stillCrushing || cleanCpLoss <= 10)) return 100;

  // Prevent "free blunders" when Win% is already saturated (e.g. hanging pieces while down -4 or up +4),
  // while still allowing clean simplification when overwhelmingly ahead (stillCrushing).
  const cpWinEquiv = !stillCrushing && cleanCpLoss > 40
    ? Math.min(45, (cleanCpLoss - 40) * 0.105)
    : 0;
  const effectiveLoss = Math.max(cleanWinLoss, cpWinEquiv);
  if (effectiveLoss <= 0.15) return 100;

  const raw = 103.1668 * Math.exp(-0.068 * effectiveLoss) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function playerAccuracy(entries, turn) {
  const playerMoves = (entries || []).filter(
    (e) => e.turn === turn && (e.checkmate || e.category === "book" || typeof e.winLoss === "number" || typeof e.loss === "number")
  );
  if (!playerMoves.length) return null;

  let weightedSum = 0;
  let harmonicDenom = 0;
  let totalWeight = 0;

  for (const e of playerMoves) {
    let acc = 100;
    let weight = 1.0;

    if (e.category === "book") {
      acc = 100;
      // Book moves carry low weight so 4 memorized opening moves cannot pad a short blunderfest
      weight = 0.25;
    } else if (e.checkmate || e.category === "brilliant" || e.category === "excellent") {
      acc = 100;
      weight = 1.15;
    } else {
      const beforeWin = e.beforeScore ? moverWinPercent(e.beforeScore, turn) : 50;
      const oppTurn = turn === "w" ? "b" : "w";
      const afterWhiteCp = e.afterScore ? whiteScore(e.afterScore, e.afterScore.turn || oppTurn) : null;
      const afterMoverCp = afterWhiteCp !== null ? (turn === "w" ? afterWhiteCp : -afterWhiteCp) : null;
      const stillCrushing = afterMoverCp !== null && afterMoverCp >= 550 && (e.winLoss ?? 0) < 4.5;

      if (typeof e.winLoss === "number") {
        acc = moveWinAccuracy(e.winLoss, e.loss, { stillCrushing });
      } else {
        acc = moveAccuracy(e.loss);
      }

      // Small penalty if a non-best move had horizon-noise winLoss=0 despite positive cp loss
      if (
        acc === 100
        && e.category !== "best"
        && !stillCrushing
        && typeof e.loss === "number"
        && e.loss > 15
      ) {
        acc = moveAccuracy(e.loss);
      }

      // Volatility & criticality weighting:
      // - Errors always get full/elevated weight so they cannot be hidden
      // - Quiet garbage-time moves in already-decided positions (<12% or >88% Win%) get low weight (0.4)
      if (e.category === "blunder" || e.category === "miss" || (e.winLoss ?? 0) >= 20 || ( !stillCrushing && (e.loss ?? 0) >= 300 )) {
        weight = 1.9;
      } else if (e.category === "mistake" || (e.winLoss ?? 0) >= 12 || ( !stillCrushing && (e.loss ?? 0) >= 150 )) {
        weight = 1.5;
      } else if (e.category === "inaccuracy" || (e.winLoss ?? 0) >= 4.5 || ( !stillCrushing && (e.loss ?? 0) >= 75 )) {
        weight = 1.2;
      } else if (beforeWin < 12 || beforeWin > 88) {
        weight = 0.4;
      } else if (beforeWin >= 30 && beforeWin <= 70) {
        weight = 1.15;
      }
    }

    weightedSum += weight * acc;
    // Harmonic floor at 10 heavily penalizes blunders without dividing by zero
    harmonicDenom += weight / Math.max(10, acc);
    totalWeight += weight;
  }

  if (totalWeight <= 0) return null;
  const weightedMean = weightedSum / totalWeight;
  const harmonicMean = totalWeight / harmonicDenom;
  const blended = 0.52 * weightedMean + 0.48 * harmonicMean;
  return Math.max(0, Math.min(100, Math.round(blended * 10) / 10));
}

export function adjacentMistakePly(currentPly, direction, entries) {
  if (!entries || !entries.length) return currentPly;
  const isForward = direction === "next" || (typeof direction === "number" && direction >= 0);
  const step = isForward ? 1 : -1;
  let target = currentPly + step;
  while (target >= 1 && target <= entries.length) {
    const entry = entries[target - 1];
    if (isBadMove(entry)) {
      return target;
    }
    target += step;
  }
  return currentPly;
}

export function isSoundSacrifice({
  fenBefore,
  playedMove,
  beforeScore,
  winLoss,
  beforeWin,
  afterWin,
  turn
}) {
  if (!fenBefore || !playedMove) return false;
  const movedVal = PIECE_VALUES[playedMove.piece] || 0;
  if (movedVal < 3) return false;
  const soundForWinning = winLoss <= 7.5 && afterWin >= 65.0;
  const soundForEqual = winLoss <= 5.0 && afterWin >= 55.0;
  if (!soundForWinning && !soundForEqual) return false;
  if (beforeScore?.type === "mate") return false;
  const beforeWhiteCp = whiteScore(beforeScore, beforeScore?.turn || turn);
  const beforeMoverCp = turn === "w" ? beforeWhiteCp : -beforeWhiteCp;
  if (beforeMoverCp >= 1000 || beforeWin < 35) return false;

  const capturedVal = playedMove.captured ? (PIECE_VALUES[playedMove.captured] || 0) : 0;
  if (movedVal - capturedVal < 2) return false;

  try {
    const board = new Chess(fenBefore);
    const moveRes = board.move({ from: playedMove.from, to: playedMove.to, promotion: playedMove.promotion });
    if (!moveRes) return false;

    const oppCapturesOnDest = board.moves({ verbose: true }).filter((m) => m.to === moveRes.to && m.captured);
    if (!oppCapturesOnDest.length) return false;

    for (const oppCap of oppCapturesOnDest) {
      const capBoard = new Chess(board.fen());
      capBoard.move(oppCap);
      const ourRecaptures = capBoard.moves({ verbose: true }).filter((m) => m.to === moveRes.to && m.captured);
      const bestRecapGain = ourRecaptures.length
        ? Math.max(...ourRecaptures.map((r) => PIECE_VALUES[r.captured] || 0))
        : 0;
      const netSac = movedVal - capturedVal - bestRecapGain;
      if (netSac >= 2) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function classifyPlayedMove({
  beforeScore,
  afterScore,
  secondBestScore = null,
  fenBefore = null,
  playedMove = null,
  turn,
  actualSan = "",
  bestSan = "",
  checkmatedOpponent = false,
  legalMovesCount = null,
  isBook = false,
  prevEntry = null
}) {
  if (isBook) return { loss: 0, winLoss: 0, category: "book" };
  if (checkmatedOpponent) return { loss: -100000, category: "best" };
  const cleanActual = actualSan.replace(/[+#]$/, "");
  const cleanBest = bestSan.replace(/[+#]$/, "");
  const sameMove = Boolean(cleanActual && cleanBest && cleanActual === cleanBest);

  const beforeWin = moverWinPercent(beforeScore, turn);
  const afterWin = moverWinPercent(
    { ...afterScore, turn: afterScore?.turn || (turn === "w" ? "b" : "w") },
    turn
  );
  const rawWinLoss = beforeWin - afterWin;
  const winLoss = Math.max(0, Math.round(rawWinLoss * 10) / 10);
  const loss = Math.round(moveLoss(beforeScore, afterScore, turn));

  // If it was the only legal move available (forced)
  if (legalMovesCount === 1) {
    return { loss: 0, winLoss: 0, category: "best" };
  }

  // Brilliant: a sound piece sacrifice that maintains a strong/winning position
  if (isSoundSacrifice({ fenBefore, playedMove, beforeScore, winLoss, beforeWin, afterWin, turn })) {
    return { loss: Math.min(0, loss), winLoss: Math.min(winLoss, 2), category: "brilliant" };
  }

  // Check uniqueness gap between #1 engine move and #2 engine move (MultiPV=2)
  const secondWin = secondBestScore ? moverWinPercent({ ...secondBestScore, turn: secondBestScore.turn || turn }, turn) : null;
  const uniqueGap = secondWin !== null ? beforeWin - secondWin : 0;

  // If the move played matches Stockfish's best move
  if (sameMove) {
    const prevWasError = prevEntry && ["mistake", "blunder", "miss"].includes(prevEntry.category);
    const isImmediateRecapture = Boolean(
      playedMove?.captured && prevEntry?.captured && prevEntry?.to && prevEntry.to === playedMove.to
    );
    // Chess.com-style "Great": only good move (not an obvious recapture), or punishing an opponent's error
    if (
      (!isImmediateRecapture && uniqueGap >= 10.0)
      || (prevWasError && afterWin >= 60)
      || (beforeWin >= 25 && beforeWin <= 65 && rawWinLoss <= -2)
    ) {
      return { loss: Math.min(0, loss), winLoss: 0, category: "excellent" };
    }
    return { loss: 0, winLoss: 0, category: "best" };
  }

  if (rawWinLoss <= -5 || loss <= -100) {
    return { loss, winLoss: 0, category: "excellent" };
  }

  // Walking into a forced mate when you didn't already face one
  const oppTurn = turn === "w" ? "b" : "w";
  const afterWhiteCp = whiteScore(afterScore, afterScore?.turn || oppTurn);
  const afterMoverCp = turn === "w" ? afterWhiteCp : -afterWhiteCp;
  if (afterMoverCp <= -99999 && beforeScore?.type !== "mate") {
    return { loss, winLoss: Math.max(winLoss, 15), category: beforeWin >= 15 ? "blunder" : "mistake" };
  }

  if (winLoss < 4.5 && (afterMoverCp >= 500 || loss < 85)) {
    return { loss, winLoss, category: "good" };
  }

  // Miss: had a clearly winning advantage / opponent blunder and threw it away below 60%
  const prevWasBlunder = prevEntry && prevEntry.category === "blunder";
  if ((beforeWin >= 75 && afterWin < 60 && winLoss >= 18.0) || (prevWasBlunder && winLoss >= 18.0 && beforeWin >= 75)) {
    return { loss, winLoss, category: "miss" };
  }

  // Centipawn hang guard when not dead-won/dead-lost (catches hanging pieces when down -3..-6)
  const beforeWhiteCp = whiteScore(beforeScore, beforeScore?.turn || turn);
  const beforeMoverCp = turn === "w" ? beforeWhiteCp : -beforeWhiteCp;
  if (afterMoverCp < 250 && beforeMoverCp > -650) {
    if (loss >= 350) return { loss, winLoss, category: "blunder" };
    if (loss >= 200) return { loss, winLoss, category: "mistake" };
  }

  if (winLoss >= 20.0) return { loss, winLoss, category: "blunder" };
  if (winLoss >= 12.0) return { loss, winLoss, category: "mistake" };
  return { loss, winLoss, category: "inaccuracy" };
}

export function scoreFromInfo(line, turn) {
  const match = line.match(/score (cp|mate) (-?\d+)/);
  if (!match) return null;
  return { type: match[1], value: Number(match[2]), turn };
}

export function moveMark(category, checkmate = false) {
  if (checkmate) return { icon: "♚", label: "checkmate" };
  switch (category) {
    case "book": return { icon: "📖", label: "book" };
    case "blunder": return { icon: "‼", label: "blunder" };
    case "mistake": return { icon: "!", label: "mistake" };
    case "inaccuracy": return { icon: "?!", label: "inaccuracy" };
    case "excellent":
    case "great": return { icon: "✦", label: "great" };
    case "brilliant": return { icon: "✧", label: "brilliant" };
    case "miss": return { icon: "×", label: "miss" };
    case "best": return { icon: "✓", label: "best" };
    default: return { icon: "·", label: "good" };
  }
}

export function adjacentPly(current, key, moveCount) {
  if (!["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(key)) return current;
  const direction = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
  return Math.max(0, Math.min(moveCount, current + direction));
}

export async function dispatchParallelTasks(items, workers, processItem, onProgress) {
  if (!items.length) return [];
  if (!workers.length) throw new Error("At least one worker is required.");
  const results = new Array(items.length);
  let nextIndex = 0;
  let completed = 0;

  async function workerLoop(worker) {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await processItem(worker, items[idx], idx);
      completed++;
      if (onProgress) onProgress(completed, items.length);
    }
  }

  await Promise.all(workers.map((worker) => workerLoop(worker)));
  return results;
}
