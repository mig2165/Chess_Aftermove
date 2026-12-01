import { Chess } from "chess.js";
import { evaluationAtPly, formatEvaluation, formatEvaluationSwing, whiteAdvantageShare } from "./advantage.js";
import { boardPoint, displaySquare } from "./board-view.js";
import { buildEvalGraphData, computeMaterialState, squareEdgeLabels } from "./board-extras.js";
import { adjacentMistakePly, adjacentPly, classifyPlayedMove, dispatchParallelTasks, isBadMove, moveMark, playerAccuracy, scoreFromInfo, whiteScore } from "./engine-logic.js";
import { identifyOpening } from "./openings.js";
import { detectGamePatterns, getHistoricalHabits, recordGamePatterns } from "./reflection.js";
import { PIECE_THEMES, BOARD_THEMES } from "./piece-svgs.js";
import { getLocalDateKey } from "./puzzle-engine.js";
import { loadCachedDailySet, summarizeDailyState } from "./puzzle-daily.js";
import { extractBlunderPuzzles, loadBlunderDeck, mergeBlunderDeck, saveBlunderDeck } from "./blunder-puzzles.js";
import { createGameHistoryEntry, loadGameHistory, saveGameHistory, summarizeHistoryTrends, upsertGameHistory } from "./game-history.js";
import { mountRatingPromptToast, recordPositiveMilestone } from "./rating-prompt.js";

const $ = (selector) => document.querySelector(selector);
const analyzeButton = $("#analyze-button");
const progressRegion = $("#progress-region");
const progressBar = $("#progress-bar");
const errorMessage = $("#error-message");
const findingsElement = $("#findings");
const entries = [];
const positions = [];
let gameHistory = [];
let pgn = "";
let detectedOpening = null;
let ready = false;
let pgnValid = false;
let gameLocked = false;
let analysisRunning = false;
let activeEngine;
let aiRequestController;
let moveSoundsEnabled = true;
let soundContext;
let currentPieceTheme = "modern";
let currentBoardTheme = "sage";
let bestMoveVisible = false;
let bestMoveDismissed = false;
let bestSequenceStep = 0;
let boardFlipped = false;
let whatIfGame = null;
let whatIfStartPly = null;
let whatIfSelectedSquare = "";
let whatIfBaseline = null;
let whatIfLastMove = null;
let whatIfRunning = false;
let whatIfRequest = 0;
let whatIfError = "";

function applyGate() {
  analyzeButton.disabled = gameLocked || !pgnValid || ready || analysisRunning;
  $("#coach-button").disabled = gameLocked || !pgnValid || !ready;
  const depthSelect = $("#engine-depth-select");
  if (depthSelect) depthSelect.disabled = gameLocked || !pgnValid || ready || analysisRunning;
}

async function updateCoachSettingsStatus() {
  const settings = await chrome.storage.local.get(["aiEnabled", "aiKey"]);
  const status = $("#review-ai-status");
  if (!settings.aiKey) {
    status.textContent = "AI is off. Add an API key here, tick Enable AI coach, and save.";
    return;
  }
  if (!settings.aiEnabled) {
    status.textContent = "Your key is saved, but AI coaching is switched off. Tick Enable AI coach and save.";
    return;
  }
  status.textContent = ready
    ? "AI coach is ready. Ask a question below."
    : "AI coach is saved. Run Stockfish analysis first, then ask a question.";
}

function renderReviewPuzzleSummary(dailySet) {
  const badge = $("#nav-puzzle-badge");
  const titleEl = $("#review-puzzles-title");
  const metaEl = $("#review-puzzles-meta");
  const ctaEl = $("#review-puzzles-cta");
  if (!badge && !titleEl && !metaEl && !ctaEl) return;

  const summary = summarizeDailyState(dailySet);
  if (badge) badge.textContent = `${summary.solvedCount}/${summary.total}`;

  const remaining = Math.max(0, summary.total - summary.solvedCount);
  if (titleEl) {
    if (summary.solvedCount >= summary.total) {
      titleEl.textContent = "All 10 daily puzzles complete — nice streak!";
    } else if (summary.forgedCount === 0) {
      titleEl.textContent = "10 fresh Stockfish puzzles ready for today";
    } else if (summary.solvedCount > 0) {
      titleEl.textContent = `${remaining} daily ${remaining === 1 ? "puzzle" : "puzzles"} left today`;
    } else {
      titleEl.textContent = "Today’s 10 fresh puzzles are ready";
    }
  }

  if (metaEl) {
    if (summary.forgedCount === 0) {
      metaEl.textContent = `0 / ${summary.total} ready · 🔥 ${summary.streak}d streak · ELO ${summary.rating}`;
    } else {
      metaEl.textContent = `${summary.solvedCount} / ${summary.total} solved · 🔥 ${summary.streak}d streak · ELO ${summary.rating}`;
    }
  }

  if (ctaEl) {
    if (summary.solvedCount >= summary.total) {
      ctaEl.textContent = `Review today’s ${summary.total}/${summary.total} →`;
      ctaEl.href = "puzzles.html";
    } else if (summary.forgedCount === 0) {
      ctaEl.textContent = `Forge & play today’s ${summary.total} puzzles →`;
      ctaEl.href = "puzzles.html";
    } else if (summary.solvedCount > 0) {
      ctaEl.textContent = `Continue puzzle #${summary.nextUnsolvedIndex + 1} →`;
      ctaEl.href = `puzzles.html?puzzle=${summary.nextUnsolvedIndex + 1}`;
    } else {
      ctaEl.textContent = `Play today’s ${summary.total} puzzles →`;
      ctaEl.href = "puzzles.html";
    }
  }
}

async function refreshReviewPuzzles() {
  const dailySet = await loadCachedDailySet(getLocalDateKey());
  renderReviewPuzzleSummary(dailySet);
}

function renderHistorySparkline(points) {
  const svg = $("#history-sparkline");
  if (!svg) return;
  if (!points.length) {
    svg.innerHTML = "";
    return;
  }
  const w = 160;
  const h = 32;
  const pad = 4;
  if (points.length === 1) {
    const y = h - pad - ((Math.max(0, Math.min(100, points[0].accuracy)) / 100) * (h - pad * 2));
    svg.innerHTML = `<circle cx="${w / 2}" cy="${y.toFixed(1)}" r="3.5" fill="#d8f36a" />`;
    return;
  }
  const stepX = (w - pad * 2) / (points.length - 1);
  const coords = points.map((pt, i) => {
    const x = pad + i * stepX;
    const clamped = Math.max(0, Math.min(100, pt.accuracy));
    const y = h - pad - (clamped / 100) * (h - pad * 2);
    return [x, y];
  });
  const poly = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  svg.innerHTML = `<polyline fill="none" stroke="#d8f36a" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${poly}" /><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="#d8f36a" />`;
}

async function renderGameHistorySection() {
  const section = $("#history-section");
  if (!section) return;
  const history = await loadGameHistory();
  if (!history.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;

  const trends = summarizeHistoryTrends(history);
  $("#history-total-games").textContent = String(trends.totalGames);
  $("#history-avg-accuracy").textContent = trends.avgAccuracy != null ? `${trends.avgAccuracy}%` : "—";

  const trendEl = $("#history-trend-delta");
  trendEl.classList.remove("is-up", "is-down");
  if (trends.trendDelta == null) {
    trendEl.textContent = "Need 4+ games";
  } else if (trends.trendDelta > 0.4) {
    trendEl.textContent = `+${trends.trendDelta}%`;
    trendEl.classList.add("is-up");
  } else if (trends.trendDelta < -0.4) {
    trendEl.textContent = `${trends.trendDelta}%`;
    trendEl.classList.add("is-down");
  } else {
    trendEl.textContent = "Steady";
  }

  const openingsEl = $("#history-openings-summary");
  if (openingsEl && trends.topOpenings.length) {
    openingsEl.textContent = `Top: ${trends.topOpenings.map((o) => `${o.name} (${o.avgAccuracy}%)`).join(" · ")}`;
  }

  renderHistorySparkline(trends.sparkline);

  const listEl = $("#history-list");
  listEl.replaceChildren(...history.slice(0, 15).map((item) => {
    const row = document.createElement("div");
    row.className = "history-row";

    const main = document.createElement("div");
    main.className = "history-row-main";
    const title = document.createElement("span");
    title.className = "history-row-title";
    title.textContent = `${item.white} vs ${item.black} (${item.result})`;
    const sub = document.createElement("span");
    sub.className = "history-row-sub";
    sub.textContent = `${item.eco ? `${item.eco} ` : ""}${item.opening} · ${Math.ceil((item.plies || 0) / 2)} moves · ${item.date}`;
    main.append(title, sub);

    const metrics = document.createElement("div");
    metrics.className = "history-row-metrics";
    const accPill = document.createElement("span");
    accPill.className = "history-acc-pill";
    accPill.textContent = `${item.userAccuracy}% acc`;
    metrics.append(accPill);

    if (item.userBlunders > 0) {
      const blunderPill = document.createElement("span");
      blunderPill.className = "history-blunder-pill";
      blunderPill.textContent = `${item.userBlunders} ${item.userBlunders === 1 ? "blunder" : "blunders"}`;
      metrics.append(blunderPill);
    }

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "history-open-btn";
    openBtn.textContent = "Load review";
    openBtn.disabled = Boolean(gameLocked || !item.pgn);
    openBtn.addEventListener("click", async () => {
      try {
        await ensureUnlocked();
        await chrome.storage.local.set({ reviewPgn: item.pgn });
        window.location.reload();
      } catch (err) {
        errorMessage.textContent = err.message;
        errorMessage.hidden = false;
      }
    });
    metrics.append(openBtn);

    row.append(main, metrics);
    return row;
  }));
}

async function persistReviewedGameAndBlunders(result, depth) {
  try {
    const stored = await chrome.storage.local.get(["username", "detectedUsername"]).catch(() => ({}));
    const username = stored.username || stored.detectedUsername || "";
    const headers = extractPgnHeaders(pgn);
    const entry = createGameHistoryEntry({
      pgn,
      headers,
      entries: result,
      opening: detectedOpening,
      depth,
      username
    });
    const existingHistory = await loadGameHistory();
    await saveGameHistory(upsertGameHistory(existingHistory, entry));
    await renderGameHistorySection();

    const newBlunders = extractBlunderPuzzles({
      entries: result,
      positions,
      gameHistory,
      headers,
      playerSide: entry.userSide
    });
    const banner = $("#blunder-drill-banner");
    const copyEl = $("#blunder-drill-copy");
    if (newBlunders.length > 0) {
      const existingDeck = await loadBlunderDeck();
      const mergedDeck = mergeBlunderDeck(existingDeck, newBlunders);
      await saveBlunderDeck(mergedDeck);
      if (banner && copyEl) {
        copyEl.textContent = `Added ${newBlunders.length} ${newBlunders.length === 1 ? "position" : "positions"} from this game (${mergedDeck.filter((p) => !p.solved).length} unsolved in your My Blunders deck).`;
        banner.hidden = false;
      }
    } else if (banner) {
      banner.hidden = true;
    }

    const { shouldPrompt } = await recordPositiveMilestone("review");
    if (shouldPrompt) {
      mountRatingPromptToast({ context: "review" });
    }
  } catch {
    // Non-fatal persistence error
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.supabaseSession) {
    const navAcc = $("#nav-account-tab");
    if (navAcc) navAcc.textContent = changes.supabaseSession.newValue?.user ? "Profile" : "Account";
  }
  if (changes.dailyPuzzles || changes.puzzleProfile) {
    refreshReviewPuzzles().catch(() => {});
  }
  if (changes.gameHistory || changes.recording) {
    renderGameHistorySection().catch(() => {});
  }
  if (changes.moveSounds) {
    moveSoundsEnabled = changes.moveSounds.newValue !== false;
    $("#move-sounds").checked = moveSoundsEnabled;
  }
  if (changes.aiEnabled || changes.aiKey || changes.aiModel) updateCoachSettingsStatus().catch(() => {});
  if (!changes.recording) return;
  gameLocked = Boolean(changes.recording.newValue);
  if (gameLocked) {
    ready = false;
    entries.splice(0);
    activeEngine?.stop();
    activeEngine = null;
    aiRequestController?.abort();
    pgn = "";
    pgnValid = false;
    gameHistory = [];
    positions.splice(0, positions.length, new Chess().fen());
    selectedPly = 0;
    exitWhatIf();
    $("#pgn-display").value = "";
    $("#coach-question").value = "";
    $("#coach-question").disabled = true;
    $("#pgn-display").disabled = true;
    $("#move-sounds").disabled = true;
    $("#flip-board").disabled = true;
    if ($("#first-move")) $("#first-move").disabled = true;
    if ($("#last-move")) $("#last-move").disabled = true;
    $("#move-list").replaceChildren();
    $("#move-summary").hidden = true;
    $("#advantage-panel").hidden = true;
    if ($("#eval-graph-card")) $("#eval-graph-card").hidden = true;
    if ($("#white-accuracy-badge")) $("#white-accuracy-badge").hidden = true;
    if ($("#black-accuracy-badge")) $("#black-accuracy-badge").hidden = true;
    if ($("#blunder-drill-banner")) $("#blunder-drill-banner").hidden = true;
    $("#selected-move-panel").textContent = "Review is locked while a game is being recorded.";
    renderBoard();
    renderAdvantage();
    findingsElement.textContent = "Review is locked while a game is being recorded. Aftermove stays silent until the result.";
    $("#finding-count").textContent = "Review locked";
    $("#coach-answer").textContent = "";
    $("#coach-privacy").textContent = "A game is in progress. Analysis and coaching are locked until its result is confirmed.";
    errorMessage.hidden = true;
  } else {
    $("#coach-privacy").textContent = "Built-in notes stay on this device. Optional AI is off until enabled in the extension settings.";
    $("#pgn-display").disabled = false;
    $("#coach-question").disabled = false;
    $("#move-sounds").disabled = false;
    $("#flip-board").disabled = false;
    if ($("#first-move")) $("#first-move").disabled = false;
    if ($("#last-move")) $("#last-move").disabled = false;
    initialize().catch(() => {});
  }
  applyGate();
});

function setProgress(message, done, total) {
  $("#progress-message").textContent = message;
  $("#progress-number").textContent = total ? `${done} / ${total}` : "";
  progressBar.style.transform = `scaleX(${total ? Math.round((done / total) * 100) / 100 : 0.08})`;
}

class UciEngine {
  constructor(worker) {
    this.worker = worker;
    this.waiter = null;
    worker.addEventListener("message", (event) => {
      const line = typeof event.data === "string" ? event.data : String(event.data);
      this.waiter?.(line);
    });
    worker.addEventListener("error", (event) => {
      this.waiter?.(null, new Error(event.message || "Stockfish worker failed to load."));
    });
  }

  waitFor(predicate, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.waiter = null;
        reject(new Error("Stockfish did not respond in time."));
      }, timeoutMs);
      this.waiter = (line, error) => {
        if (error) {
          clearTimeout(timeout);
          this.waiter = null;
          reject(error);
        } else if (predicate(line)) {
          clearTimeout(timeout);
          this.waiter = null;
          resolve(line);
        }
      };
    });
  }

  async start() {
    const uci = this.waitFor((line) => line === "uciok");
    this.worker.postMessage("uci");
    await uci;
    this.worker.postMessage("setoption name MultiPV value 2");
    const ready = this.waitFor((line) => line === "readyok");
    this.worker.postMessage("isready");
    await ready;
  }

  analyze(fen, depth = 10) {
    return new Promise((resolve, reject) => {
      let latestScore = null;
      let secondScore = null;
      let latestPv = [];
      const turn = fen.split(" ")[1];
      const timeout = setTimeout(() => {
        this.waiter = null;
        reject(new Error("Stockfish analysis timed out. Try a shorter game."));
      }, 60000);
      this.waiter = (line, error) => {
        if (error) {
          clearTimeout(timeout);
          this.waiter = null;
          reject(error);
          return;
        }
        if (line.startsWith("info ") && line.includes(" score ")) {
          const mpvMatch = line.match(/\bmultipv (\d+)/);
          const mpv = mpvMatch ? Number(mpvMatch[1]) : 1;
          const isBound = /\b(lowerbound|upperbound)\b/.test(line);
          const sc = scoreFromInfo(line, turn);
          if (mpv === 1) {
            if (sc && (!isBound || !latestScore)) latestScore = sc;
            const pv = line.match(/\bpv\s+(.+)$/);
            if (pv && (!isBound || !latestPv.length)) latestPv = pv[1].trim().split(/\s+/).filter(Boolean);
          } else if (mpv === 2 && sc && (!isBound || !secondScore)) {
            secondScore = sc;
          }
        }
        if (line.startsWith("bestmove ")) {
          clearTimeout(timeout);
          this.waiter = null;
          if (!latestScore) {
            reject(new Error("Stockfish returned no evaluation for a position."));
            return;
          }
          resolve({ score: latestScore, secondScore, bestmove: line.split(/\s+/)[1], pv: latestPv });
        }
      };
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  stop() {
    this.waiter?.(null, new Error("Review paused because a game is being recorded."));
    this.waiter = null;
    this.worker.terminate();
  }
}

function getOptimalPoolSize() {
  const cores = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  return Math.min(4, Math.max(2, Math.floor(cores / 2)));
}

class EnginePool {
  constructor(size = getOptimalPoolSize()) {
    this.size = size;
    this.engines = [];
    this.stopped = false;
  }

  async start() {
    this.engines = [];
    const startPromises = [];
    for (let i = 0; i < this.size; i++) {
      const worker = new Worker(chrome.runtime.getURL("vendor/stockfish/stockfish-19-lite-single.js"));
      const engine = new UciEngine(worker);
      this.engines.push(engine);
      startPromises.push(engine.start());
    }
    await Promise.all(startPromises);
  }

  stop() {
    this.stopped = true;
    for (const engine of this.engines) {
      engine.stop();
    }
    this.engines = [];
  }
}

function uciToSan(fen, move) {
  if (!move || move === "(none)" || move === "0000") return "";
  const board = new Chess(fen);
  try {
    const played = board.move({
      from: move.slice(0, 2),
      to: move.slice(2, 4),
      promotion: move[4]?.toLowerCase()
    });
    return played.san;
  } catch {
    return "";
  }
}

function uciLineToSan(fen, moves, limit = 5) {
  const board = new Chess(fen);
  const line = [];
  for (const move of (moves || []).slice(0, limit)) {
    try {
      const played = board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4]?.toLowerCase() });
      if (!played) break;
      line.push(played.san);
    } catch {
      break;
    }
  }
  return line;
}

function humanNote(entry) {
  const move = entry.actualSan;
  const best = entry.bestSan;
  if (entry.checkmate) return `${move} ends the game by checkmate.`;

  const pawnLoss = typeof entry.loss === "number" && entry.loss > 0 ? (entry.loss / 100).toFixed(1) : null;
  const consequence = entry.consequenceLine && entry.consequenceLine.length > 0 ? entry.consequenceLine[0] : null;

  if (entry.category === "blunder") {
    let note = `${move} is a blunder`;
    if (pawnLoss) note += ` losing about ${pawnLoss} pawns of advantage.`;
    else note += ".";
    if (consequence) {
      note += ` It allows ${consequence}${entry.consequenceLine.length > 1 ? ` (line: ${entry.consequenceLine.slice(0, 3).join(" ")})` : ""}.`;
    }
    if (best) note += ` Best was ${best}.`;
    return note;
  }

  if (entry.category === "mistake") {
    let note = `${move} is a mistake`;
    if (pawnLoss) note += ` conceding ${pawnLoss} pawns.`;
    else note += ".";
    if (best) note += ` Stockfish preferred ${best} to keep the advantage.`;
    if (consequence) note += ` Opponent can respond with ${consequence}.`;
    return note;
  }

  if (entry.category === "inaccuracy") {
    let note = `${move} is an inaccuracy`;
    if (pawnLoss) note += ` (-${pawnLoss} pawns).`;
    else note += ".";
    if (best) note += ` A sharper move was ${best}.`;
    return note;
  }

  if (entry.category === "book") {
    return `${move} is a standard opening book move${detectedOpening ? ` (${detectedOpening.name})` : ""}.`;
  }

  if (entry.category === "miss") {
    let note = `${move} missed a strong tactical chance`;
    if (best) note += ` — ${best} would have pressed the advantage.`;
    else note += ".";
    return note;
  }

  if (entry.category === "excellent" || entry.category === "great") {
    return `${move} was a great move that maintained strong pressure and protected your position.`;
  }

  if (entry.category === "brilliant") {
    return `${move} was brilliant, finding the best tactical resource in the position!`;
  }

  if (entry.category === "best") {
    return `${move} is the best move in this position, finding Stockfish’s top engine choice.`;
  }

  return `${move} is a solid, playable move.`;
}

function bestMoveReason(entry) {
  if (entry.checkmate) return `${entry.actualSan} delivers checkmate.`;
  if (entry.category === "book") return `${entry.actualSan} follows established opening theory.`;
  if (!entry.bestSan) return "Stockfish did not return an alternative for this position.";
  const actual = entry.actualSan.replace(/[+#]$/, "");
  const best = entry.bestSan.replace(/[+#]$/, "");
  if (actual === best) return `${entry.bestSan} is Stockfish’s top choice in this position.`;
  
  const pawnLoss = typeof entry.loss === "number" && entry.loss > 0 ? (entry.loss / 100).toFixed(1) : null;
  const consequence = entry.consequenceLine && entry.consequenceLine.length > 0 ? entry.consequenceLine.slice(0, 3).join(" ") : null;

  if (isBadMove(entry)) {
    let reason = `Stockfish preferred ${entry.bestSan}`;
    if (pawnLoss) reason += ` (avoiding ${pawnLoss} pawns of lost value).`;
    else reason += ".";
    if (consequence) reason += ` After ${entry.actualSan}, the tactical reply was ${consequence}.`;
    return reason;
  }
  if (entry.loss <= -75) {
    return `The played move ${entry.actualSan} scored higher than Stockfish’s initial choice at this depth.`;
  }
  return `Stockfish preferred ${entry.bestSan}, though ${entry.actualSan} was closely evaluated.`;
}

function tacticalExplanation(entry) {
  const bestLine = entry.bestLine?.join(" ");
  const consequenceLine = entry.consequenceLine?.join(" ");
  const parts = [humanNote(entry), bestMoveReason(entry)];
  if (bestLine && bestLine !== entry.actualSan) parts.push(`Better plan: ${bestLine}.`);
  if (consequenceLine) parts.push(`After ${entry.actualSan}, Stockfish’s concrete reply is: ${consequenceLine}.`);
  if (!consequenceLine && isBadMove(entry)) parts.push("The local engine did not return a full reply line, so this review can show the evaluation swing but not responsibly invent a tactic.");
  return parts.join(" ");
}

function startPositionMeta() {
  const baseFen = positions[0] || "";
  const parts = baseFen.trim().split(/\s+/);
  const initialTurn = parts[1] === "b" ? "b" : "w";
  const parsedMove = Number(parts[5]);
  const initialFullMove = Number.isFinite(parsedMove) && parsedMove >= 1 ? parsedMove : 1;
  return { initialTurn, initialFullMove };
}

function plyMoveMeta(ply) {
  const { initialTurn, initialFullMove } = startPositionMeta();
  const offset = initialTurn === "b" ? 1 : 0;
  const zeroBased = Math.max(0, ply - 1) + offset;
  const fullMove = initialFullMove + Math.floor(zeroBased / 2);
  const turn = zeroBased % 2 === 1 ? "b" : "w";
  return { fullMove, turn };
}

function moveNumber(entry) {
  const { fullMove } = plyMoveMeta(entry.ply);
  const isBlack = (entry.turn || plyMoveMeta(entry.ply).turn) === "b";
  return `${fullMove}${isBlack ? "..." : "."} ${entry.actualSan}`;
}

const pieceGlyph = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟"
};
const pieceName = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
let selectedPly = 0;

function getBestContinuationSequence(entry, ply) {
  if (!entry || !entry.bestMove) return null;
  const startFen = positions[ply - 1] || new Chess().fen();
  const testGame = new Chess(startFen);
  const uciMoves = entry.bestPv || [];
  const steps = [];

  const movesToTry = uciMoves.length > 0 ? uciMoves : (entry.bestLine || []);

  for (let i = 0; i < Math.min(3, movesToTry.length); i++) {
    const rawMove = movesToTry[i];
    let played = null;
    try {
      if (typeof rawMove === "string" && rawMove.length >= 4 && /^[a-h][1-8][a-h][1-8]/.test(rawMove)) {
        played = testGame.move({
          from: rawMove.slice(0, 2),
          to: rawMove.slice(2, 4),
          promotion: rawMove[4]?.toLowerCase()
        });
      } else {
        played = testGame.move(rawMove);
      }
    } catch {
      break;
    }
    if (!played) break;
    steps.push({
      stepNumber: i + 1,
      san: played.san,
      uci: `${played.from}${played.to}${played.promotion || ""}`,
      from: played.from,
      to: played.to,
      fen: testGame.fen(),
      color: played.color
    });
  }

  if (steps.length === 0 && entry.bestSan) {
    try {
      const g = new Chess(startFen);
      const played = g.move(entry.bestSan) || g.move({ from: entry.bestMove.slice(0, 2), to: entry.bestMove.slice(2, 4) });
      if (played) {
        steps.push({
          stepNumber: 1,
          san: played.san,
          uci: `${played.from}${played.to}`,
          from: played.from,
          to: played.to,
          fen: g.fen(),
          color: played.color
        });
      }
    } catch {}
  }

  return steps.length > 0 ? steps : null;
}

function renderBoard() {
  const boardElement = $("#chessboard");
  const selectedEntry = entries[selectedPly - 1];
  const freeplay = Boolean(whatIfGame);

  const continuation = !freeplay && isBadMove(selectedEntry)
    ? getBestContinuationSequence(selectedEntry, selectedPly)
    : null;
  const inContinuationPreview = Boolean(continuation && bestSequenceStep > 0);
  const previewStepData = inContinuationPreview
    ? continuation[Math.min(bestSequenceStep, continuation.length) - 1]
    : null;

  const position = inContinuationPreview
    ? new Chess(previewStepData.fen)
    : freeplay
    ? whatIfGame
    : new Chess(positions[selectedPly] || new Chess().fen());

  const board = position.board();
  const playedMove = freeplay || inContinuationPreview ? null : gameHistory[selectedPly - 1];

  let arrowMove = null;
  if (inContinuationPreview) {
    arrowMove = previewStepData.uci;
  } else if (!freeplay && selectedEntry?.bestMove) {
    const bad = isBadMove(selectedEntry);
    if ((bad && !bestMoveDismissed) || (!bad && bestMoveVisible)) {
      arrowMove = selectedEntry.bestMove;
    }
  }

  let originGhost = null;
  if (arrowMove && !inContinuationPreview) {
    const arrowFrom = arrowMove.slice(0, 2);
    const pieceAtFrom = position.get(arrowFrom);
    const prevPosition = new Chess(positions[selectedPly - 1] || new Chess().fen());
    const orig = prevPosition.get(arrowFrom);
    if (orig && (!pieceAtFrom || pieceAtFrom.color !== orig.color || pieceAtFrom.type !== orig.type)) {
      originGhost = { square: arrowFrom, piece: orig };
    }
  }

  const legalMoves = freeplay && whatIfSelectedSquare
    ? position.moves({ square: whatIfSelectedSquare, verbose: true })
    : [];
  const legalSquares = new Set(legalMoves.map((move) => move.to));
  const cells = [];

  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const displayed = displaySquare(row, column, boardFlipped);
      const piece = board[displayed.row][displayed.column];
      const square = displayed.name;
      const cell = document.createElement("div");
      cell.className = `square ${(displayed.row + displayed.column) % 2 ? "dark" : "light"}`;

      if (freeplay) {
        cell.classList.add("freeplay");
        cell.tabIndex = 0;
        if (square === whatIfSelectedSquare) cell.classList.add("is-selected");
        if (legalSquares.has(square)) {
          cell.classList.add("is-legal");
          if (piece) cell.classList.add("has-piece");
        }
        cell.addEventListener("click", () => handleWhatIfSquare(square));
        cell.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleWhatIfSquare(square);
          }
        });
      }

      if (playedMove?.from === square) cell.classList.add("last-from");
      if (playedMove?.to === square) cell.classList.add("last-to");

      if (arrowMove && arrowMove.slice(2, 4) === square) {
        cell.classList.add("best-target-square");
      }

      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${pieceName[piece.type]}` : ""}${playedMove?.to === square ? ", move destination" : ""}`);
      const activeTheme = PIECE_THEMES[currentPieceTheme] || PIECE_THEMES.modern;
      if (piece) {
        if (activeTheme.isGlyph) {
          cell.classList.add("theme-classic", piece.color === "w" ? "piece-white" : "piece-black");
          cell.textContent = pieceGlyph[piece.color + piece.type] || "";
        } else {
          const svgStr = activeTheme[piece.color + piece.type];
          if (svgStr) cell.innerHTML = svgStr;
          else cell.textContent = pieceGlyph[piece.color + piece.type] || "";
        }
      }

      if (originGhost && originGhost.square === square) {
        const ghost = document.createElement("span");
        ghost.className = "square-ghost-origin";
        if (activeTheme.isGlyph) {
          ghost.classList.add("theme-classic", originGhost.piece.color === "w" ? "piece-white" : "piece-black");
          ghost.textContent = pieceGlyph[originGhost.piece.color + originGhost.piece.type];
        } else {
          const gSvg = activeTheme[originGhost.piece.color + originGhost.piece.type];
          if (gSvg) ghost.innerHTML = gSvg;
          else ghost.textContent = pieceGlyph[originGhost.piece.color + originGhost.piece.type];
        }
        ghost.setAttribute("aria-hidden", "true");
        cell.append(ghost);
      }

      if (!inContinuationPreview && playedMove?.to === square && selectedEntry) {
        const badge = document.createElement("span");
        badge.className = "square-quality";
        badge.dataset.category = selectedEntry.category || "good";
        badge.setAttribute("aria-hidden", "true");
        badge.textContent = moveMark(selectedEntry.category, selectedEntry.checkmate).icon;
        cell.append(badge);
      } else if (inContinuationPreview && previewStepData && previewStepData.to === square) {
        const badge = document.createElement("span");
        badge.className = "square-quality best-destination";
        badge.setAttribute("aria-hidden", "true");
        badge.textContent = "✓";
        cell.append(badge);
      }

      const { rankLabel, fileLabel } = squareEdgeLabels(row, column, boardFlipped);
      if (rankLabel) {
        const rEl = document.createElement("span");
        rEl.className = "coord-rank";
        rEl.setAttribute("aria-hidden", "true");
        rEl.textContent = rankLabel;
        cell.append(rEl);
      }
      if (fileLabel) {
        const fEl = document.createElement("span");
        fEl.className = "coord-file";
        fEl.setAttribute("aria-hidden", "true");
        fEl.textContent = fileLabel;
        cell.append(fEl);
      }

      cells.push(cell);
    }
  }

  boardElement.replaceChildren(...cells);
  if (arrowMove) appendBestArrow(boardElement, arrowMove);
  renderBoardPlayerStrips(position.fen());

  boardElement.setAttribute("aria-label", `Chess position after the selected move, shown from ${boardFlipped ? "Black" : "White"}'s perspective`);
  const firstMoveBtn = $("#first-move");
  const lastMoveBtn = $("#last-move");
  if (firstMoveBtn) firstMoveBtn.disabled = gameLocked || freeplay || inContinuationPreview || selectedPly === 0;
  if (lastMoveBtn) lastMoveBtn.disabled = gameLocked || freeplay || inContinuationPreview || selectedPly >= gameHistory.length;
  $("#previous-move").disabled = gameLocked || freeplay || inContinuationPreview || selectedPly === 0;
  $("#next-move").disabled = gameLocked || freeplay || inContinuationPreview || selectedPly >= gameHistory.length;

  const prevMistakeBtn = $("#prev-mistake");
  const nextMistakeBtn = $("#next-mistake");
  if (prevMistakeBtn && nextMistakeBtn) {
    if (gameLocked || freeplay || inContinuationPreview || entries.length === 0) {
      prevMistakeBtn.disabled = true;
      nextMistakeBtn.disabled = true;
    } else {
      prevMistakeBtn.disabled = adjacentMistakePly(selectedPly, "prev", entries) === selectedPly;
      nextMistakeBtn.disabled = adjacentMistakePly(selectedPly, "next", entries) === selectedPly;
    }
  }

  const selectedMeta = selectedPly > 0 ? plyMoveMeta(selectedPly) : null;
  $("#move-position").textContent = freeplay
    ? `Freeplay · ${whatIfGame.turn() === "w" ? "White" : "Black"} to move`
    : inContinuationPreview
    ? `Best continuation (${previewStepData.stepNumber} of ${continuation.length}) · ${previewStepData.san}`
    : selectedPly === 0
    ? "Start position"
    : `${selectedMeta.fullMove}${selectedMeta.turn === "b" ? "..." : "."} ${gameHistory[selectedPly - 1].san} · ${selectedPly} of ${gameHistory.length}`;
}

function appendBestArrow(boardElement, uciMove) {
  const from = uciMove.slice(0, 2);
  const to = uciMove.slice(2, 4);
  const [x1, y1] = boardPoint(from, boardFlipped).split(",").map(Number);
  const [x2, y2] = boardPoint(to, boardFlipped).split(",").map(Number);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const endX = x2 - (dx / len) * 2.6;
  const endY = y2 - (dy / len) * 2.6;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("best-arrow");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS(svg.namespaceURI, "defs");
  const marker = document.createElementNS(svg.namespaceURI, "marker");
  marker.setAttribute("id", "best-arrowhead");
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("refX", "4.5");
  marker.setAttribute("refY", "3");
  marker.setAttribute("markerUnits", "userSpaceOnUse");
  marker.setAttribute("orient", "auto");
  const head = document.createElementNS(svg.namespaceURI, "path");
  head.setAttribute("d", "M0,0.5 L5.5,3 L0,5.5 Z");
  head.setAttribute("class", "arrow-head");
  marker.append(head);
  defs.append(marker);
  const line = document.createElementNS(svg.namespaceURI, "path");
  line.setAttribute("class", "arrow-line");
  line.setAttribute("d", `M ${x1} ${y1} L ${endX.toFixed(2)} ${endY.toFixed(2)}`);
  line.setAttribute("marker-end", "url(#best-arrowhead)");
  svg.append(defs, line);
  boardElement.append(svg);
}

function renderBoardPlayerStrips(currentFen) {
  const headers = extractPgnHeaders(pgn);
  const whiteName = headers.White || "White";
  const blackName = headers.Black || "Black";
  const whiteElo = headers.WhiteElo ? `(${headers.WhiteElo})` : "";
  const blackElo = headers.BlackElo ? `(${headers.BlackElo})` : "";
  const whiteAcc = ready && entries.length ? playerAccuracy(entries, "w") : null;
  const blackAcc = ready && entries.length ? playerAccuracy(entries, "b") : null;
  const mat = computeMaterialState(currentFen);

  const topSide = boardFlipped ? "w" : "b";
  const bottomSide = boardFlipped ? "b" : "w";

  const populate = (side, prefix) => {
    const isW = side === "w";
    const kingEl = $(`#${prefix}-player-king`);
    const nameEl = $(`#${prefix}-player-name`);
    const eloEl = $(`#${prefix}-player-elo`);
    const capEl = $(`#${prefix}-player-captured`);
    const accEl = $(`#${prefix}-player-acc`);

    if (kingEl) {
      kingEl.textContent = isW ? "♔" : "♚";
      kingEl.classList.toggle("is-white", isW);
      kingEl.classList.toggle("is-black", !isW);
    }
    if (nameEl) nameEl.textContent = isW ? whiteName : blackName;
    if (eloEl) eloEl.textContent = isW ? whiteElo : blackElo;
    if (capEl) {
      capEl.replaceChildren();
      const glyphs = isW ? mat.capturedByWhiteText : mat.capturedByBlackText;
      if (glyphs) {
        const g = document.createElement("span");
        g.textContent = glyphs;
        capEl.append(g);
      }
      const adv = isW ? mat.diff : -mat.diff;
      if (adv > 0) {
        const pill = document.createElement("span");
        pill.className = "strip-mat-adv";
        pill.textContent = `+${adv}`;
        capEl.append(pill);
      }
    }
    if (accEl) {
      const accVal = isW ? whiteAcc : blackAcc;
      if (accVal != null && !gameLocked) {
        accEl.textContent = `${accVal}%`;
        accEl.hidden = false;
      } else {
        accEl.hidden = true;
      }
    }
  };

  populate(topSide, "top");
  populate(bottomSide, "bottom");
}

function updateVerticalEvalBar({ waiting = false, share = 0.5, shortLabel = "—", leader = "even" } = {}) {
  const bar = $("#vertical-eval-bar");
  const fill = $("#vertical-eval-white");
  const lbl = $("#vertical-eval-label");
  if (!bar || !fill || !lbl) return;
  bar.classList.toggle("is-flipped", boardFlipped);
  if (waiting || gameLocked) {
    bar.dataset.state = "waiting";
    bar.dataset.leader = "even";
    fill.style.height = "50%";
    lbl.textContent = "—";
    return;
  }
  bar.dataset.state = "ready";
  bar.dataset.leader = leader;
  const pct = Math.max(3, Math.min(97, Math.round(share * 1000) / 10));
  fill.style.height = `${pct}%`;
  lbl.textContent = shortLabel;
}

function shortEvalBadge(score) {
  if (!score) return "0.0";
  if (score.type === "mate") {
    return `M${Math.abs(score.value)}`;
  }
  const wCp = whiteScore(score, score.turn);
  const pawns = Math.abs(wCp / 100);
  const formatted = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
  if (wCp > 0) return `+${formatted}`;
  if (wCp < 0) return `-${formatted}`;
  return "0.0";
}

function renderEvalGraph() {
  const card = $("#eval-graph-card");
  const svg = $("#eval-graph-svg");
  const readout = $("#eval-graph-readout");
  if (!card || !svg) return;

  if (gameLocked || !ready || !entries.length) {
    card.hidden = true;
    svg.innerHTML = "";
    return;
  }

  const graph = buildEvalGraphData(entries, 320, 68);
  if (!graph) {
    card.hidden = true;
    return;
  }

  card.hidden = false;
  const activePt = graph.points[Math.min(selectedPly, graph.points.length - 1)] || graph.points[0];
  if (readout) {
    readout.textContent = selectedPly === 0
      ? "Start · 0.0"
      : `${plyMoveMeta(selectedPly).fullMove}${plyMoveMeta(selectedPly).turn === "b" ? "..." : "."} ${activePt.san || ""}`;
  }

  const markerDots = graph.markers.map((m) => {
    const color = m.category === "brilliant"
      ? "#83dcda"
      : m.category === "blunder"
      ? "#f87171"
      : "#fbbf24";
    return `<circle cx="${m.x}" cy="${m.y}" r="2.8" fill="${color}" stroke="#0c1210" stroke-width="1" />`;
  }).join("");

  svg.innerHTML = `
    <defs>
      <linearGradient id="evalWhiteGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#d8f36a" stop-opacity="0.42" />
        <stop offset="100%" stop-color="#d8f36a" stop-opacity="0.05" />
      </linearGradient>
    </defs>
    <line x1="0" y1="${graph.midY}" x2="${graph.width}" y2="${graph.midY}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="3,3" stroke-width="1" />
    <path d="${graph.whiteAreaPath}" fill="url(#evalWhiteGrad)" />
    <path d="${graph.linePath}" fill="none" stroke="#e8efe9" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    ${markerDots}
    <line x1="${activePt.x}" y1="0" x2="${activePt.x}" y2="${graph.height}" stroke="#d8f36a" stroke-width="1.6" />
    <circle cx="${activePt.x}" cy="${activePt.y}" r="3.6" fill="#d8f36a" stroke="#0c1210" stroke-width="1.3" />
  `;
}

function jumpToPly(ply) {
  if (gameLocked || whatIfGame) return;
  const previousPly = selectedPly;
  selectedPly = Math.max(0, Math.min(gameHistory.length, ply));
  const listEl = $("#move-list");
  let activeBtn = null;
  for (const button of listEl.querySelectorAll(".move-token")) {
    const isCurrent = Number(button.dataset.ply) === selectedPly;
    button.setAttribute("aria-current", isCurrent ? "true" : "false");
    if (isCurrent) activeBtn = button;
  }
  if (activeBtn && listEl) {
    const btnTop = activeBtn.offsetTop - listEl.offsetTop;
    const btnBottom = btnTop + activeBtn.offsetHeight;
    if (btnTop < listEl.scrollTop || btnBottom > listEl.scrollTop + listEl.clientHeight) {
      listEl.scrollTop = Math.max(0, btnTop - listEl.clientHeight / 2 + activeBtn.offsetHeight / 2);
    }
  }
  bestMoveVisible = false;
  bestMoveDismissed = false;
  bestSequenceStep = 0;
  renderBoard();
  renderAdvantage();
  renderEvalGraph();
  renderSelectedMovePanel();
  if (selectedPly !== previousPly) playMoveCue(selectedPly);
}

function renderSelectedMovePanel() {
  const panel = $("#selected-move-panel");
  panel.replaceChildren();
  const entry = entries[selectedPly - 1];
  if (!ready || !entry) {
    const placeholder = document.createElement("p");
    placeholder.className = "move-panel-placeholder";
    placeholder.textContent = pgnValid
      ? "You can explore this position now, or analyze the full game for move-by-move ratings."
      : "Analyze the completed game to see move ratings and engine alternatives.";
    panel.append(placeholder);
    if (pgnValid) panel.append(createExploreButton());
    return;
  }

  const mark = moveMark(entry.category, entry.checkmate);
  const heading = document.createElement("div");
  heading.className = "move-panel-heading";
  const title = document.createElement("h3");
  title.className = "move-panel-title";
  title.textContent = `${moveNumber(entry)} · ${mark.label}`;
  const label = document.createElement("span");
  label.className = "move-panel-category";
  label.textContent = entry.checkmate ? "MATE" : mark.label;
  heading.append(title, label);
  panel.append(heading);

  const reason = document.createElement("p");
  reason.className = "move-panel-reason";
  reason.textContent = entry.checkmate ? humanNote(entry) : bestMoveReason(entry);
  panel.append(reason);

  const badMove = isBadMove(entry);
  const continuation = badMove ? getBestContinuationSequence(entry, selectedPly) : null;

  if (continuation && continuation.length > 0) {
    const continuationCard = document.createElement("div");
    continuationCard.className = "best-line-card";

    const cardHeader = document.createElement("div");
    cardHeader.className = "best-line-header";
    cardHeader.innerHTML = `
      <span class="best-line-badge">BEST CONTINUATION</span>
      <span class="best-line-note">${continuation.length} moves ahead</span>
    `;
    continuationCard.append(cardHeader);

    const stepsContainer = document.createElement("div");
    stepsContainer.className = "best-line-steps";

    continuation.forEach((step, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `best-line-chip ${bestSequenceStep === step.stepNumber ? "is-active" : ""}`;
      const { fullMove: moveNum } = plyMoveMeta(selectedPly + idx);
      const isWhite = step.color === "w";
      const prefix = isWhite ? `${moveNum}. ` : idx === 0 ? `${moveNum}... ` : "";
      chip.textContent = `${prefix}${step.san}`;
      chip.title = `Click to preview step ${step.stepNumber}: ${step.san}`;
      chip.addEventListener("click", () => {
        bestSequenceStep = bestSequenceStep === step.stepNumber ? 0 : step.stepNumber;
        renderBoard();
        renderSelectedMovePanel();
      });
      stepsContainer.append(chip);
    });
    continuationCard.append(stepsContainer);

    const actionsContainer = document.createElement("div");
    actionsContainer.className = "best-line-actions";

    if (bestSequenceStep === 0) {
      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "best-line-btn-primary";
      previewBtn.innerHTML = `Preview 3-move sequence ▶`;
      previewBtn.addEventListener("click", () => {
        bestSequenceStep = 1;
        renderBoard();
        renderSelectedMovePanel();
      });
      actionsContainer.append(previewBtn);
    } else {
      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "best-line-nav-btn";
      prevBtn.setAttribute("aria-label", "Previous move in continuation");
      prevBtn.textContent = "◀";
      prevBtn.disabled = bestSequenceStep <= 1;
      prevBtn.addEventListener("click", () => {
        if (bestSequenceStep > 1) {
          bestSequenceStep -= 1;
          renderBoard();
          renderSelectedMovePanel();
        }
      });
      actionsContainer.append(prevBtn);

      const stepIndicator = document.createElement("span");
      stepIndicator.style.fontSize = "11px";
      stepIndicator.style.fontWeight = "700";
      stepIndicator.style.color = "#4ade80";
      stepIndicator.textContent = `Step ${bestSequenceStep} of ${continuation.length}`;
      actionsContainer.append(stepIndicator);

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "best-line-nav-btn";
      nextBtn.setAttribute("aria-label", "Next move in continuation");
      nextBtn.textContent = "▶";
      nextBtn.disabled = bestSequenceStep >= continuation.length;
      nextBtn.addEventListener("click", () => {
        if (bestSequenceStep < continuation.length) {
          bestSequenceStep += 1;
          renderBoard();
          renderSelectedMovePanel();
        }
      });
      actionsContainer.append(nextBtn);

      const exitBtn = document.createElement("button");
      exitBtn.type = "button";
      exitBtn.className = "best-line-exit-btn";
      exitBtn.textContent = "Exit preview ✕";
      exitBtn.addEventListener("click", () => {
        bestSequenceStep = 0;
        renderBoard();
        renderSelectedMovePanel();
      });
      actionsContainer.append(exitBtn);
    }

    continuationCard.append(actionsContainer);
    panel.append(continuationCard);
  }

  const actions = document.createElement("div");
  actions.className = "move-panel-actions";

  if (entry.bestMove && !entry.checkmate) {
    const bestButton = document.createElement("button");
    bestButton.className = "move-panel-best";
    bestButton.type = "button";
    if (badMove) {
      bestButton.textContent = bestMoveDismissed
        ? `Show best arrow: ${entry.bestSan || ""}`
        : `Hide best arrow`;
      bestButton.addEventListener("click", () => {
        bestMoveDismissed = !bestMoveDismissed;
        renderBoard();
        renderSelectedMovePanel();
      });
    } else {
      bestButton.textContent = bestMoveVisible
        ? "Hide best move"
        : entry.bestSan
        ? `Show best: ${entry.bestSan}`
        : "Best move unavailable";
      bestButton.addEventListener("click", () => {
        bestMoveVisible = !bestMoveVisible;
        renderBoard();
        renderSelectedMovePanel();
      });
    }
    actions.append(bestButton);
  }

  const exploreButton = document.createElement("button");
  exploreButton.className = "move-panel-explore";
  exploreButton.type = "button";
  exploreButton.disabled = gameLocked || !pgnValid;
  exploreButton.textContent = bestSequenceStep > 0
    ? `Explore from continuation step ${bestSequenceStep}`
    : "Explore alternatives from here";
  exploreButton.addEventListener("click", () => {
    if (bestSequenceStep > 0 && continuation) {
      const stepData = continuation[bestSequenceStep - 1];
      startWhatIf(stepData.fen);
    } else {
      startWhatIf();
    }
  });
  actions.append(exploreButton);

  const coachButton = document.createElement("button");
  coachButton.className = "move-panel-coach";
  coachButton.type = "button";
  coachButton.disabled = gameLocked;
  coachButton.textContent = "Ask coach why";
  coachButton.addEventListener("click", async () => {
    const question = `Why was ${moveNumber(entry)} played instead of ${entry.bestSan || "another move"}? Explain the engine's alternative and the position.`;
    const answer = $("#coach-answer");
    answer.textContent = "Thinking through this move…";
    $("#coach-question").value = question;
    try {
      answer.textContent = await askCoach(question, entry);
      answer.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
      answer.textContent = error.message;
    }
  });
  actions.append(coachButton);
  panel.append(actions);
}

function createExploreButton() {
  const button = document.createElement("button");
  button.className = "move-panel-explore";
  button.type = "button";
  button.disabled = gameLocked || !pgnValid;
  button.textContent = "Explore alternatives from here";
  button.addEventListener("click", () => startWhatIf());
  return button;
}

function startWhatIf(customFen) {
  if (gameLocked || !pgnValid) return;
  whatIfGame = new Chess(customFen || positions[selectedPly] || new Chess().fen());
  whatIfStartPly = selectedPly;
  whatIfSelectedSquare = "";
  whatIfBaseline = null;
  whatIfLastMove = null;
  whatIfError = "";
  bestMoveVisible = false;
  bestSequenceStep = 0;
  renderBoard();
  renderWhatIfPanel();
  renderAdvantage();
  analyzeWhatIfPosition();
}

function exitWhatIf() {
  whatIfRequest += 1;
  whatIfGame = null;
  whatIfStartPly = null;
  whatIfSelectedSquare = "";
  whatIfBaseline = null;
  whatIfLastMove = null;
  whatIfError = "";
  whatIfRunning = false;
  const panel = $("#what-if-panel");
  if (panel) panel.hidden = true;
  $("#selected-move-panel").hidden = false;
  renderAdvantage();
}

function renderWhatIfPanel() {
  const panel = $("#what-if-panel");
  panel.hidden = !whatIfGame;
  if (!whatIfGame) return;
  const evaluation = $("#what-if-evaluation");
  const status = $("#what-if-status");
  const line = $("#what-if-line");
  const undo = $("#what-if-undo");
  undo.disabled = whatIfRunning || whatIfGame.history().length === 0;
  if (whatIfRunning) {
    evaluation.textContent = "Stockfish is thinking…";
    status.textContent = "Evaluating this exact position locally…";
    line.textContent = "";
    return;
  }
  if (whatIfError) {
    evaluation.textContent = "Evaluation unavailable";
    status.textContent = `Stockfish could not evaluate this line: ${whatIfError}`;
    line.textContent = "Try another move, or reload the extension after running npm run build.";
    return;
  }
  evaluation.textContent = whatIfBaseline?.result?.score ? formatEvaluation(whatIfBaseline.result.score) : "Evaluation unavailable";
  if (whatIfLastMove?.rating) {
    const mark = moveMark(whatIfLastMove.rating.category);
    status.textContent = `${whatIfLastMove.move.san}: ${mark.icon} ${mark.label}. ${whatIfLastMove.rating.loss > 0 ? `It gives away about ${(whatIfLastMove.rating.loss / 100).toFixed(1)} pawn${Math.abs(whatIfLastMove.rating.loss) === 100 ? "" : "s"} of value.` : "It holds or improves the position."}`;
  } else {
    status.textContent = `Started from move ${whatIfStartPly === 0 ? "1" : whatIfStartPly}. Click a piece, then a highlighted square; each alternate move is scored by Stockfish.`;
  }
  const result = whatIfBaseline?.result;
  const best = result ? uciToSan(whatIfGame.fen(), result.bestmove) : "";
  const pv = result ? uciLineToSan(whatIfGame.fen(), result.pv, 4).join(" ") : "";
  line.textContent = best ? `Stockfish now prefers ${best}${pv ? ` · line: ${pv}` : ""}` : "";
}

function handleWhatIfSquare(square) {
  if (!whatIfGame || whatIfRunning) return;
  const piece = whatIfGame.get(square);
  if (!whatIfSelectedSquare) {
    if (piece?.color === whatIfGame.turn()) {
      whatIfSelectedSquare = square;
      renderBoard();
    }
    return;
  }
  if (piece?.color === whatIfGame.turn()) {
    whatIfSelectedSquare = square;
    renderBoard();
    return;
  }
  const move = whatIfGame.moves({ square: whatIfSelectedSquare, verbose: true }).find((candidate) => candidate.to === square);
  if (!move) {
    whatIfSelectedSquare = "";
    renderBoard();
    return;
  }
  const beforeScore = whatIfBaseline?.result?.score || evaluationAtPly(entries, whatIfStartPly)?.score;
  let before = whatIfBaseline;
  if (!before && beforeScore) {
    before = { fen: positions[whatIfStartPly] || whatIfGame.fen(), result: { score: beforeScore, bestmove: "" } };
  }
  const played = whatIfGame.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
  whatIfSelectedSquare = "";
  whatIfLastMove = { move: played, rating: null, previousScore: beforeScore };
  renderBoard();
  renderWhatIfPanel();
  renderAdvantage();
  analyzeWhatIfPosition(before, played);
}

async function analyzeWhatIfPosition(previous = null, played = null) {
  if (!whatIfGame) return;
  const request = ++whatIfRequest;
  const fen = whatIfGame.fen();
  whatIfError = "";
  whatIfRunning = true;
  renderWhatIfPanel();
  renderAdvantage();
  let engine;
  try {
    engine = new UciEngine(new Worker(chrome.runtime.getURL("vendor/stockfish/stockfish-19-lite-single.js")));
    await engine.start();
    const result = await engine.analyze(fen, 12);
    if (request !== whatIfRequest || !whatIfGame || whatIfGame.fen() !== fen) return;
    const rating = previous?.result && played
      ? classifyPlayedMove({
          beforeScore: previous.result.score,
          afterScore: result.score,
          secondBestScore: previous.result.secondScore || null,
          fenBefore: previous.fen,
          playedMove: played,
          turn: played.color,
          actualSan: played.san,
          bestSan: uciToSan(previous.fen, previous.result.bestmove),
          checkmatedOpponent: whatIfGame.isCheckmate()
        })
      : null;
    whatIfBaseline = { fen, result };
    if (played) {
      whatIfLastMove = {
        move: played,
        rating,
        previousScore: previous?.result?.score || whatIfLastMove?.previousScore
      };
    }
  } catch (error) {
    if (request === whatIfRequest) {
      whatIfBaseline = null;
      whatIfLastMove = { move: played || whatIfLastMove?.move, rating: null, previousScore: previous?.result?.score };
      whatIfError = error.message;
    }
  } finally {
    engine?.stop();
    if (request === whatIfRequest) {
      whatIfRunning = false;
      renderBoard();
      renderWhatIfPanel();
      renderAdvantage();
    }
  }
}

function playMoveCue(ply) {
  if (!moveSoundsEnabled || gameLocked || document.hidden || ply < 1) return;
  const entry = entries[ply - 1];
  const cue = entry?.checkmate ? "mate" : entry?.category === "blunder" ? "blunder" : null;
  if (!cue) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      $("#sound-status").textContent = "Move sounds are not supported by this browser.";
      return;
    }
    soundContext ||= new AudioContextClass();
    const now = soundContext.currentTime;
    const notes = cue === "mate"
      ? [{ frequency: 523.25, start: 0, duration: 0.24 }, { frequency: 659.25, start: 0.09, duration: 0.28 }, { frequency: 783.99, start: 0.18, duration: 0.42 }]
      : [{ frequency: 190, start: 0, duration: 0.12 }, { frequency: 142, start: 0.13, duration: 0.16 }];
    for (const note of notes) {
      const oscillator = soundContext.createOscillator();
      const volume = soundContext.createGain();
      oscillator.type = cue === "mate" ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(note.frequency, now + note.start);
      volume.gain.setValueAtTime(0.0001, now + note.start);
      volume.gain.exponentialRampToValueAtTime(cue === "mate" ? 0.035 : 0.045, now + note.start + 0.015);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
      oscillator.connect(volume);
      volume.connect(soundContext.destination);
      oscillator.start(now + note.start);
      oscillator.stop(now + note.start + note.duration + 0.01);
    }
    $("#sound-status").textContent = cue === "mate" ? "Checkmate sound played." : "Blunder sound played.";
  } catch (error) {
    $("#sound-status").textContent = `Move sound could not play: ${error.message}`;
  }
}

function renderMoveList(analysis = []) {
  const list = $("#move-list");
  const cells = [];
  const { initialTurn, initialFullMove } = startPositionMeta();
  const startOffset = initialTurn === "b" ? 1 : 0;
  const totalSlots = gameHistory.length + startOffset;

  for (let rowStart = 0; rowStart < totalSlots; rowStart += 2) {
    const number = document.createElement("span");
    number.className = "move-number";
    number.textContent = `${initialFullMove + Math.floor(rowStart / 2)}.`;
    cells.push(number);

    for (const colOffset of [0, 1]) {
      const slot = rowStart + colOffset;
      const histIndex = slot - startOffset;
      const cell = document.createElement("div");
      cell.className = "move-cell";

      if (histIndex < 0) {
        const dots = document.createElement("span");
        dots.className = "move-number";
        dots.textContent = "…";
        cell.append(dots);
      } else if (histIndex < gameHistory.length) {
        const ply = histIndex + 1;
        const entry = analysis[histIndex];
        const move = document.createElement("button");
        move.className = "move-token";
        move.type = "button";
        move.dataset.ply = String(ply);
        move.setAttribute("aria-current", "false");
        move.addEventListener("click", () => jumpToPly(ply));

        const san = document.createElement("span");
        san.textContent = gameHistory[histIndex].san;
        move.append(san);

        if (entry) {
          move.dataset.category = entry.checkmate ? "checkmate" : entry.category || "good";
          const mark = moveMark(entry.category, entry.checkmate);
          move.title = `${mark.label} move`;
          move.setAttribute("aria-label", `${gameHistory[histIndex].san}, ${mark.label}`);
          const icon = document.createElement("span");
          icon.className = "move-icon";
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = mark.icon;
          move.append(icon);
          if (entry.checkmate) {
            const tag = document.createElement("span");
            tag.className = "move-tag";
            tag.textContent = "MATE";
            move.append(tag);
          }
        } else {
          move.setAttribute("aria-label", gameHistory[histIndex].san);
        }
        cell.append(move);
      }
      cells.push(cell);
    }
  }
  list.replaceChildren(...cells);
  jumpToPly(selectedPly);
}

let selectedReflectionSide = "w";
let patternsRecordedForGame = false;

async function renderReflection(analysis, forcedSide = null) {
  const section = $("#reflection-section");
  if (!section) return;
  const cardsContainer = $("#reflection-cards");
  const habitsBanner = $("#reflection-habits-banner");
  const habitsSummary = $("#habits-summary");

  if (forcedSide) {
    selectedReflectionSide = forcedSide;
  } else if (!selectedReflectionSide) {
    selectedReflectionSide = boardFlipped ? "b" : "w";
  }

  // Update tabs
  const tabWhite = $("#perspective-white");
  const tabBlack = $("#perspective-black");
  if (tabWhite && tabBlack) {
    tabWhite.classList.toggle("is-active", selectedReflectionSide === "w");
    tabBlack.classList.toggle("is-active", selectedReflectionSide === "b");
  }

  const headers = extractPgnHeaders(pgn);
  const patterns = detectGamePatterns(analysis, gameHistory, { focusSide: selectedReflectionSide, pgnHeaders: headers });
  if (!patternsRecordedForGame) {
    patternsRecordedForGame = true;
    await recordGamePatterns(patterns);
  }
  const habits = await getHistoricalHabits();

  if (habits && habits.length > 0) {
    const topHabit = habits[0];
    habitsSummary.textContent = `"${topHabit.title}" has appeared across ${topHabit.count} of your reviewed games. Focus on this in your next match!`;
    habitsBanner.hidden = false;
  } else {
    habitsBanner.hidden = true;
  }

  if (!patterns.length) {
    const sideName = selectedReflectionSide === "w" ? "White" : "Black";
    cardsContainer.innerHTML = `<p class="empty-state">No major systemic patterns detected for ${sideName} in this game. Solid play!</p>`;
    section.hidden = false;
    return;
  }

  const cards = patterns.map((p) => {
    const card = document.createElement("article");
    card.className = "reflection-card";

    const header = document.createElement("div");
    header.className = "reflection-header";

    const title = document.createElement("div");
    title.className = "reflection-title";
    title.innerHTML = `<span class="reflection-icon">${p.icon}</span> <span>${p.title}</span>`;

    const badge = document.createElement("span");
    badge.className = `reflection-badge ${p.severity}`;
    badge.textContent = p.severity === "high" ? "Critical Pattern" : "Key Takeaway";

    header.append(title, badge);

    const summary = document.createElement("p");
    summary.className = "reflection-summary";
    summary.textContent = p.summary;

    const movesRow = document.createElement("div");
    movesRow.className = "reflection-moves";
    const movesLabel = document.createElement("span");
    movesLabel.style.fontSize = "11px";
    movesLabel.style.color = "var(--muted)";
    movesLabel.textContent = "Seen on moves:";
    movesRow.append(movesLabel);

    p.plies.forEach((ply) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "reflection-move-tag";
      const moveNum = Math.ceil(ply / 2);
      const isBlack = ply % 2 === 0;
      const historyMove = gameHistory[ply - 1];
      btn.textContent = `${moveNum}${isBlack ? "..." : "."} ${historyMove ? historyMove.san : ""}`;
      btn.title = `Jump to move ${ply}`;
      btn.addEventListener("click", () => {
        jumpToPly(ply);
        const board = $("#chessboard");
        if (board) board.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      movesRow.append(btn);
    });

    const advice = document.createElement("div");
    advice.className = "reflection-advice";
    advice.innerHTML = `<strong>Coach's Advice:</strong> ${p.advice}`;

    card.append(header, summary, movesRow, advice);
    return card;
  });

  cardsContainer.replaceChildren(...cards);
  section.hidden = false;
}

function renderFindings(analysis) {
  const notable = analysis
    .filter((entry) => ["brilliant", "blunder", "mistake", "miss", "inaccuracy", "excellent", "best"].includes(entry.category))
    .sort((a, b) => (b.winLoss ?? b.loss ?? 0) - (a.winLoss ?? a.loss ?? 0));
  const chosen = notable.slice(0, 16).sort((a, b) => a.ply - b.ply);
  $("#finding-count").textContent = `${analysis.length} moves reviewed · ${notable.length} noteworthy`;
  if (!chosen.length) {
    findingsElement.innerHTML = '<p class="empty-state">No big swings this time. A quietly solid game — Stockfish had very little to complain about.</p>';
    return;
  }
  findingsElement.replaceChildren(...chosen.map((entry) => {
    const row = document.createElement("article");
    row.className = "finding";
    row.style.cursor = "pointer";
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", `Jump to ${moveNumber(entry)}`);
    
    const jumpToThisMove = () => {
      jumpToPly(entry.ply);
      const board = $("#chessboard");
      if (board) {
        board.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };

    row.addEventListener("click", jumpToThisMove);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        jumpToThisMove();
      }
    });

    const move = document.createElement("div");
    move.className = "move-label";
    move.textContent = moveNumber(entry);
    const copy = document.createElement("div");
    const title = document.createElement("p");
    title.className = "finding-title";
    title.textContent = entry.checkmate ? "Checkmate" : ({
      brilliant: "Brilliant move",
      best: "Engine’s top choice",
      excellent: "Great move",
      miss: "Missed chance",
      inaccuracy: "An inaccuracy",
      mistake: "A mistake",
      blunder: "A blunder"
    }[entry.category] || "A strong moment");
    const description = document.createElement("p");
    description.className = "finding-copy";
    description.textContent = humanNote(entry);
    copy.append(title, description);
    const badge = document.createElement("span");
    badge.className = "finding-tag";
    badge.textContent = entry.category;
    row.append(move, copy, badge);
    return row;
  }));
}

function renderMoveSummary(analysis) {
  const summary = $("#move-summary");

  const whiteAcc = playerAccuracy(analysis, "w");
  const blackAcc = playerAccuracy(analysis, "b");

  if (whiteAcc != null) {
    const el = $("#white-acc-val");
    if (el) el.textContent = `${whiteAcc}%`;
    const badge = $("#white-accuracy-badge");
    if (badge) badge.hidden = false;
  }
  if (blackAcc != null) {
    const el = $("#black-acc-val");
    if (el) el.textContent = `${blackAcc}%`;
    const badge = $("#black-accuracy-badge");
    if (badge) badge.hidden = false;
  }

  const whiteMoves = analysis.filter((entry) => entry.turn === "w");
  const blackMoves = analysis.filter((entry) => entry.turn === "b");

  const countCat = (moves, cat) => moves.filter((e) => e.category === cat).length;

  const rows = [
    { label: "Brilliant", icon: "✧", cat: "brilliant", white: countCat(whiteMoves, "brilliant"), black: countCat(blackMoves, "brilliant") },
    { label: "Great", icon: "✦", cat: "excellent", white: countCat(whiteMoves, "excellent"), black: countCat(blackMoves, "excellent") },
    { label: "Best", icon: "✓", cat: "best", white: countCat(whiteMoves, "best"), black: countCat(blackMoves, "best") },
    { label: "Book", icon: "📖", cat: "book", white: countCat(whiteMoves, "book"), black: countCat(blackMoves, "book") },
    { label: "Good", icon: "·", cat: "good", white: countCat(whiteMoves, "good"), black: countCat(blackMoves, "good") },
    { label: "Inaccuracies", icon: "?!", cat: "inaccuracy", white: countCat(whiteMoves, "inaccuracy"), black: countCat(blackMoves, "inaccuracy") },
    { label: "Mistakes", icon: "!", cat: "mistake", white: countCat(whiteMoves, "mistake"), black: countCat(blackMoves, "mistake") },
    { label: "Blunders", icon: "‼", cat: "blunder", white: countCat(whiteMoves, "blunder"), black: countCat(blackMoves, "blunder") },
    { label: "Misses", icon: "×", cat: "miss", white: countCat(whiteMoves, "miss"), black: countCat(blackMoves, "miss") }
  ];

  const table = document.createElement("div");
  table.className = "breakdown-table";
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", "Move classification breakdown for White and Black");

  const header = document.createElement("div");
  header.className = "breakdown-row breakdown-header";
  header.setAttribute("role", "row");
  header.innerHTML = `
    <span class="col-side col-white" role="columnheader">WHITE ${whiteAcc != null ? `<strong>${whiteAcc}%</strong>` : ""}</span>
    <span class="col-category" role="columnheader">MOVE QUALITY</span>
    <span class="col-side col-black" role="columnheader">BLACK ${blackAcc != null ? `<strong>${blackAcc}%</strong>` : ""}</span>
  `;
  table.append(header);

  for (const row of rows) {
    const tr = document.createElement("div");
    tr.className = `breakdown-row row-${row.cat}`;
    tr.setAttribute("role", "row");

    const wCol = document.createElement("span");
    wCol.className = "col-side col-white-val";
    wCol.setAttribute("role", "cell");
    wCol.textContent = String(row.white);

    const catCol = document.createElement("span");
    catCol.className = "col-category-val";
    catCol.setAttribute("role", "cell");
    catCol.innerHTML = `<span class="cat-icon cat-${row.cat}">${row.icon}</span> <span class="cat-label">${row.label}</span>`;

    const bCol = document.createElement("span");
    bCol.className = "col-side col-black-val";
    bCol.setAttribute("role", "cell");
    bCol.textContent = String(row.black);

    tr.append(wCol, catCol, bCol);
    table.append(tr);
  }

  const note = document.createElement("p");
  note.className = "summary-note";
  note.textContent = "Accuracy blends volatility-weighted Win% precision with a harmonic blunder penalty — blunders and mistakes drop your score sharply, and garbage-time moves can't pad it.";

  summary.replaceChildren(table, note);
  summary.hidden = false;
}

function renderAdvantage() {
  const panel = $("#advantage-panel");
  panel.hidden = gameLocked;
  if (gameLocked) {
    updateVerticalEvalBar({ waiting: true });
    return;
  }

  const label = $("#advantage-evaluation");
  const track = $("#advantage-track");
  const fill = $("#advantage-white");
  const swing = $("#advantage-swing");

  // If in free play mode
  if (whatIfGame) {
    track.dataset.state = "ready";

    if (whatIfGame.isCheckmate()) {
      const winner = whatIfGame.turn() === "w" ? "Black" : "White";
      const share = winner === "White" ? 0.97 : 0.03;
      label.textContent = `${winner} wins · checkmate`;
      fill.style.transform = `scaleX(${share})`;
      fill.dataset.leader = winner.toLowerCase();
      track.setAttribute("aria-label", `${winner} wins by checkmate`);
      swing.textContent = `${whatIfLastMove?.move?.san || "Move"} delivers checkmate.`;
      updateVerticalEvalBar({ share, shortLabel: "#", leader: winner.toLowerCase() });
      return;
    }

    if (whatIfGame.isDraw()) {
      label.textContent = "Draw · 0.0";
      fill.style.transform = "scaleX(0.5)";
      fill.dataset.leader = "even";
      track.setAttribute("aria-label", "Drawn position");
      swing.textContent = "Position is a draw.";
      updateVerticalEvalBar({ share: 0.5, shortLabel: "0.0", leader: "even" });
      return;
    }

    const currentScore = whatIfBaseline?.result?.score;
    if (currentScore) {
      const score = whiteScore(currentScore, currentScore.turn);
      const share = whiteAdvantageShare(currentScore);
      const evaluation = formatEvaluation(currentScore);
      const leader = score > 0 ? "white" : score < 0 ? "black" : "even";
      label.textContent = evaluation;
      fill.style.transform = `scaleX(${share})`;
      fill.dataset.leader = leader;
      track.setAttribute("aria-label", `${evaluation}. White advantage scale at ${Math.round(share * 100)} percent.`);
      updateVerticalEvalBar({ share, shortLabel: shortEvalBadge(currentScore), leader });

      if (whatIfLastMove?.previousScore) {
        const moveSwing = (currentScore.type !== "mate" && whatIfLastMove.previousScore.type !== "mate")
          ? whiteScore(currentScore, currentScore.turn) - whiteScore(whatIfLastMove.previousScore, whatIfLastMove.previousScore.turn)
          : null;
        swing.textContent = formatEvaluationSwing(moveSwing, whatIfLastMove.previousScore, currentScore);
      } else {
        swing.textContent = `Alternate line · ${whatIfGame.history().length} move${whatIfGame.history().length === 1 ? "" : "s"} explored.`;
      }
      return;
    }

    if (whatIfRunning) {
      label.textContent = "Stockfish thinking…";
      track.dataset.state = "waiting";
      swing.textContent = whatIfLastMove?.move?.san
        ? `Evaluating ${whatIfLastMove.move.san} with Stockfish…`
        : "Evaluating alternate position…";
      updateVerticalEvalBar({ waiting: true });
      return;
    }

    const baseEntry = evaluationAtPly(entries, whatIfStartPly);
    if (baseEntry?.score) {
      const score = whiteScore(baseEntry.score, baseEntry.score.turn);
      const share = whiteAdvantageShare(baseEntry.score);
      const evaluation = formatEvaluation(baseEntry.score);
      const leader = score > 0 ? "white" : score < 0 ? "black" : "even";
      label.textContent = evaluation;
      fill.style.transform = `scaleX(${share})`;
      fill.dataset.leader = leader;
      track.setAttribute("aria-label", `${evaluation}. White advantage scale at ${Math.round(share * 100)} percent.`);
      swing.textContent = "Exploring alternative moves from this position.";
      updateVerticalEvalBar({ share, shortLabel: shortEvalBadge(baseEntry.score), leader });
      return;
    }

    label.textContent = "Not analyzed yet";
    track.dataset.state = "waiting";
    fill.style.transform = "scaleX(0.5)";
    fill.dataset.leader = "even";
    swing.textContent = "Make a move on the board to see Stockfish's evaluation.";
    updateVerticalEvalBar({ waiting: true });
    return;
  }

  // Normal mainline review mode:
  const position = evaluationAtPly(entries, selectedPly);
  if (!ready || !position) {
    label.textContent = "Not analyzed yet";
    track.dataset.state = "waiting";
    track.setAttribute("aria-label", "Position advantage is not yet available.");
    fill.style.transform = "scaleX(0)";
    swing.textContent = pgnValid
      ? "Select Analyze with Stockfish to see the evaluation and move-by-move change."
      : "Load a completed PGN, then select Analyze with Stockfish to see the evaluation and move-by-move change.";
    updateVerticalEvalBar({ waiting: true });
    return;
  }

  track.dataset.state = "ready";

  if (position.checkmate) {
    const winner = position.entry.turn === "w" ? "White" : "Black";
    const share = winner === "White" ? 0.97 : 0.03;
    label.textContent = `${winner} wins · checkmate`;
    fill.style.transform = `scaleX(${share})`;
    fill.dataset.leader = winner.toLowerCase();
    track.setAttribute("aria-label", `${winner} wins by checkmate`);
    swing.textContent = "The game ends here.";
    updateVerticalEvalBar({ share, shortLabel: "#", leader: winner.toLowerCase() });
    return;
  }

  if (!position.score) {
    label.textContent = "Evaluation unavailable";
    fill.style.transform = "scaleX(.5)";
    fill.dataset.leader = "even";
    track.setAttribute("aria-label", "Stockfish did not return an evaluation for this position.");
    swing.textContent = "No evaluation change is available for this position.";
    updateVerticalEvalBar({ share: 0.5, shortLabel: "0.0", leader: "even" });
    return;
  }

  const score = whiteScore(position.score, position.score.turn);
  const share = whiteAdvantageShare(position.score);
  const evaluation = formatEvaluation(position.score);
  const leader = score > 0 ? "white" : score < 0 ? "black" : "even";
  label.textContent = evaluation;
  fill.style.transform = `scaleX(${share})`;
  fill.dataset.leader = leader;
  track.setAttribute("aria-label", `${evaluation}. White advantage scale at ${Math.round(share * 100)} percent.`);
  swing.textContent = selectedPly === 0
    ? "Starting position."
    : formatEvaluationSwing(position.swing, position.beforeScore, position.score);
  updateVerticalEvalBar({ share, shortLabel: shortEvalBadge(position.score), leader });
}

async function analyzeGame() {
  errorMessage.hidden = true;
  analyzeButton.disabled = true;
  analyzeButton.textContent = "Reviewing the game…";
  analysisRunning = true;
  analyzeButton.classList.add("is-loading");
  analyzeButton.setAttribute("aria-busy", "true");
  applyGate();
  progressRegion.hidden = false;
  setProgress("Loading the local engine pool…", 0, 0);

  const depth = Number($("#engine-depth-select")?.value) || 12;
  await chrome.storage.local.set({ analysisDepth: depth }).catch(() => {});

  const poolSize = getOptimalPoolSize();
  let pool;
  try {
    const parsed = new Chess();
    parsed.loadPgn(pgn);
    const history = parsed.history({ verbose: true });
    if (!history.length) throw new Error("This PGN contains no playable moves.");
    if (history.length > 250) throw new Error("This game is unusually long. Import a single completed game (250 plies or fewer).");
    await ensureUnlocked();

    setProgress(`Starting ${poolSize} parallel engine workers…`, 0, 1);
    pool = new EnginePool(poolSize);
    activeEngine = pool;
    await pool.start();

    const headers = extractPgnHeaders(pgn);
    const startFen = headers.FEN || new Chess().fen();
    const replayPre = new Chess(startFen);
    const fensToAnalyze = [replayPre.fen()];
    let checkmatePly = null;
    for (let i = 0; i < history.length; i++) {
      replayPre.move({ from: history[i].from, to: history[i].to, promotion: history[i].promotion });
      if (replayPre.isCheckmate()) {
        checkmatePly = i + 1;
        break;
      }
      fensToAnalyze.push(replayPre.fen());
    }

    setProgress(`Analyzing moves (depth ${depth}) across ${poolSize} workers…`, 0, fensToAnalyze.length);

    const evaluations = await dispatchParallelTasks(
      fensToAnalyze,
      pool.engines,
      async (workerEngine, fen) => {
        await ensureUnlocked();
        return workerEngine.analyze(fen, depth);
      },
      (done, total) => {
        setProgress(`Evaluated ${done} of ${total} positions (depth ${depth})…`, done, total);
      }
    );

    const replayGame = new Chess(startFen);
    const result = [];
    const limit = checkmatePly !== null ? checkmatePly : history.length;
    detectedOpening = headers.FEN ? null : identifyOpening(history.slice(0, limit).map((m) => m.san), headers);
    const bookPlies = detectedOpening ? detectedOpening.bookPlies : 0;

    for (let index = 0; index < limit; index += 1) {
      const playedMove = history[index];
      const fen = replayGame.fen();
      const turn = replayGame.turn();
      const legalMovesCount = replayGame.moves().length;
      const before = evaluations[index];
      const bestSan = uciToSan(fen, before.bestmove);
      const bestLine = uciLineToSan(fen, before.pv);
      const actual = replayGame.move({ from: playedMove.from, to: playedMove.to, promotion: playedMove.promotion });
      const checkmate = replayGame.isCheckmate();
      const isBook = !checkmate && (index + 1) <= bookPlies;
      const prevEntry = index > 0 ? result[index - 1] : null;
      if (checkmate) {
        const classification = classifyPlayedMove({
          beforeScore: before.score,
          turn,
          actualSan: actual.san,
          bestSan,
          checkmatedOpponent: true
        });
        result.push({
          ply: index + 1,
          turn,
          actualSan: actual.san,
          bestSan,
          bestMove: before.bestmove,
          bestLine,
          bestPv: before.pv || [],
          consequenceLine: [],
          ...classification,
          checkmate: true,
          beforeScore: before.score,
          afterScore: null
        });
        break;
      }
      const after = evaluations[index + 1];
      const { loss, winLoss, category } = classifyPlayedMove({
        beforeScore: before.score,
        afterScore: after.score,
        secondBestScore: before.secondScore || null,
        fenBefore: fen,
        playedMove: actual,
        turn,
        actualSan: actual.san,
        bestSan,
        legalMovesCount,
        isBook,
        prevEntry
      });
      result.push({
        ply: index + 1,
        turn,
        to: actual.to,
        captured: actual.captured || null,
        actualSan: actual.san,
        bestSan,
        bestMove: before.bestmove,
        bestLine,
        bestPv: before.pv || [],
        consequenceLine: uciLineToSan(replayGame.fen(), after.pv),
        loss: Math.round(loss),
        winLoss,
        category,
        checkmate: false,
        beforeScore: before.score,
        afterScore: after.score
      });
    }

    entries.splice(0, entries.length, ...result);
    gameHistory = history.slice(0, result.length);
    positions.splice(0, positions.length, startFen);
    const replayPositions = new Chess(startFen);
    for (const move of gameHistory) {
      replayPositions.move({ from: move.from, to: move.to, promotion: move.promotion });
      positions.push(replayPositions.fen());
    }
    renderMoveList(result);
    renderFindings(result);
    patternsRecordedForGame = false;
    await renderReflection(result);
    await persistReviewedGameAndBlunders(result, depth);
    ready = true;
    renderMoveSummary(result);
    renderBoard();
    renderAdvantage();
    renderEvalGraph();
    renderSelectedMovePanel();
    setProgress("Review complete.", result.length, result.length);
    updateCoachSettingsStatus().catch(() => {});
    $("#review-title").textContent = "Here’s what happened.";
    $("#review-summary").textContent = `${result.length} half-moves reviewed at depth ${depth} across ${poolSize} parallel engine workers.`;
    analyzeButton.textContent = "Analysis complete";
  } catch (error) {
    if (!gameLocked) {
      errorMessage.textContent = error.message.includes("Failed to construct")
        ? "Stockfish is missing. From the project folder, run `npm run setup:engine`, then `npm run build` and reload the unpacked extension."
        : `Review could not finish: ${error.message}`;
      errorMessage.hidden = false;
      analyzeButton.textContent = "Try analysis again";
    }
  } finally {
    pool?.stop();
    if (activeEngine === pool) activeEngine = null;
    analysisRunning = false;
    analyzeButton.classList.remove("is-loading");
    analyzeButton.removeAttribute("aria-busy");
    applyGate();
  }
}

async function ensureUnlocked() {
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    await chrome.runtime.sendMessage({ type: "VALIDATE_RECORDING" }).catch(() => {});
  }
  const state = await chrome.storage.local.get(["recording"]);
  if (!state.recording) gameLocked = false;
  if (state.recording || gameLocked) throw new Error("Analysis is locked until the active game ends.");
}

function aiContext(focusEntry = null) {
  return {
    pgn,
    findings: entries.map(({ ply, turn, actualSan, bestSan, loss, category }) => ({
      ply, side: turn === "w" ? "White" : "Black", played: actualSan, engineChoice: bestSan, centipawnSwing: loss, label: category
    })),
    selectedMove: focusEntry ? {
      ply: focusEntry.ply,
      notation: moveNumber(focusEntry),
      played: focusEntry.actualSan,
      engineChoice: focusEntry.bestSan,
      centipawnSwing: focusEntry.loss,
      label: moveMark(focusEntry.category, focusEntry.checkmate).label,
      explanation: tacticalExplanation(focusEntry),
      bestLine: focusEntry.bestLine,
      consequenceLine: focusEntry.consequenceLine
    } : null
  };
}

async function askCoach(question, focusEntry = null) {
  await ensureUnlocked();
  if (!ready) throw new Error("Run Stockfish analysis before asking the coach.");
  const settings = await chrome.storage.local.get(["aiEnabled", "aiKey", "aiModel", "aiProvider"]);
  if (!settings.aiEnabled || !settings.aiKey) {
    const selectedDepth = Number($("#engine-depth-select")?.value) || 12;
    if (focusEntry) {
      if (focusEntry.category === "best") return `${moveNumber(focusEntry)} matches Stockfish’s top choice at depth ${selectedDepth}. The engine confirms the move, but it can’t know the thought behind it.`;
      return tacticalExplanation(focusEntry);
    }
    const moveNumberMatch = question.match(/\b(\d+)\s*\.{1,3}/);
    const requestedNumber = moveNumberMatch ? Number(moveNumberMatch[1]) : null;
    const requestsBlack = Boolean(question.match(/\b\d+\s*\.{2,3}/));
    const worstBad = entries
      .filter((entry) => isBadMove(entry))
      .sort((a, b) => (b.winLoss ?? b.loss ?? 0) - (a.winLoss ?? a.loss ?? 0))[0];
    const key = requestedNumber !== null
      ? entries.find((entry) => Math.ceil(entry.ply / 2) === requestedNumber && (!requestsBlack || entry.turn === "b")) || worstBad
      : worstBad;
    return key
      ? tacticalExplanation(key)
      : "No major engine swing stood out in this game. Enable AI in the extension settings for a free-form discussion of your plans.";
  }
  if (!ready) throw new Error("Run Stockfish analysis before asking the AI coach.");

  const google = settings.aiProvider === "google" || (!settings.aiProvider && /^AIzaSy/.test(settings.aiKey || ""));
  $("#coach-privacy").textContent = `You asked for AI coaching: this completed PGN and its engine findings are being sent to ${google ? "Google Gemini" : "OpenAI"}.`;
  aiRequestController = new AbortController();
  const prompt = `Question: ${question}\n\nCompleted game and engine findings:\n${JSON.stringify(aiContext(focusEntry))}`;
  const system = "You are a kind chess coach. This is a completed game only. For a weak move, name the concrete opponent reply from consequenceLine and explain the immediate threat; contrast it with bestLine. Do not invent lines not supplied.";
  const model = settings.aiModel || (google ? "gemini-2.0-flash" : "gpt-4o-mini");
  const response = await fetch(google
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.aiKey)}`
    : "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(google ? {} : { "Authorization": `Bearer ${settings.aiKey}` })
    },
    body: JSON.stringify({
      ...(google ? { contents: [{ parts: [{ text: `${system}\n\n${prompt}` }] }], generationConfig: { temperature: 0.5 } } : { model, temperature: 0.5, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] })
    }),
    signal: aiRequestController.signal
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw new Error(details.error?.message || `${google ? "Google Gemini" : "OpenAI"} returned ${response.status}. Check the key and model in extension settings.`);
  }
  const data = await response.json();
  return google ? (data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "The coach did not return a reply.") : (data.choices?.[0]?.message?.content || "The coach did not return a reply.");
}

function extractPgnHeaders(pgnText) {
  const headers = {};
  const regex = /\[(\w+)\s+"([^"]*)"\]/g;
  let match;
  while ((match = regex.exec(pgnText)) !== null) {
    headers[match[1]] = match[2];
  }
  return headers;
}

function renderMatchBanner(headers = {}) {
  const banner = $("#match-banner");
  if (!banner) return;
  const whiteName = headers.White || "White";
  const blackName = headers.Black || "Black";
  const whiteElo = headers.WhiteElo ? `(${headers.WhiteElo})` : "";
  const blackElo = headers.BlackElo ? `(${headers.BlackElo})` : "";
  const result = headers.Result || "*";
  const date = headers.Date || headers.UTCDate || "";

  const wNameEl = $("#player-white-name");
  const wEloEl = $("#player-white-elo");
  const bNameEl = $("#player-black-name");
  const bEloEl = $("#player-black-elo");
  const dateEl = $("#match-date");

  if (wNameEl) wNameEl.textContent = whiteName;
  if (wEloEl) wEloEl.textContent = whiteElo;
  if (bNameEl) bNameEl.textContent = blackName;
  if (bEloEl) bEloEl.textContent = blackElo;
  if (dateEl) dateEl.textContent = date && date !== "????.??.??" ? date : "";

  const openingEl = $("#match-opening");
  if (openingEl) {
    if (detectedOpening) {
      openingEl.textContent = `📖 ${detectedOpening.eco ? `${detectedOpening.eco} · ` : ""}${detectedOpening.name}`;
      openingEl.title = openingEl.textContent;
      openingEl.hidden = false;
    } else {
      openingEl.hidden = true;
    }
  }

  const badge = $("#match-result-badge");
  if (badge) {
    badge.className = "result-badge";
    if (result === "1-0") {
      badge.textContent = "1-0 · White wins";
      badge.classList.add("white-win");
    } else if (result === "0-1") {
      badge.textContent = "0-1 · Black wins";
      badge.classList.add("black-win");
    } else if (result === "1/2-1/2" || result === "½-½") {
      badge.textContent = "½-½ · Draw";
      badge.classList.add("draw");
    } else {
      badge.textContent = result !== "*" ? result : "VS";
    }
  }

  banner.hidden = false;
}

function applyBoardTheme(themeKey) {
  currentBoardTheme = themeKey;
  const theme = BOARD_THEMES[themeKey] || BOARD_THEMES.sage;
  const root = document.documentElement;
  root.style.setProperty("--board-light", theme.light);
  root.style.setProperty("--board-dark", theme.dark);
}

async function initialize() {
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    await chrome.runtime.sendMessage({ type: "VALIDATE_RECORDING" }).catch(() => {});
  }
  const state = await chrome.storage.local.get([
    "reviewPgn", "recording", "moveSounds", "aiEnabled", "aiKey", "aiModel", "aiProvider", "analysisDepth",
    "boardPieceTheme", "boardColorTheme", "supabaseSession"
  ]);
  const navAcc = $("#nav-account-tab");
  if (navAcc) navAcc.textContent = state.supabaseSession?.user ? "Profile" : "Account";
  pgn = state.reviewPgn || "";
  gameLocked = Boolean(state.recording);
  moveSoundsEnabled = state.moveSounds !== false;
  $("#move-sounds").checked = moveSoundsEnabled;
  $("#review-ai-enabled").checked = Boolean(state.aiEnabled);
  $("#review-ai-key").value = state.aiKey || "";
  const providerSelect = $("#review-ai-provider");
  if (providerSelect) providerSelect.value = state.aiProvider || "google";
  $("#review-ai-model").value = state.aiModel || (state.aiProvider === "openai" ? "gpt-4o-mini" : "gemini-2.0-flash");
  if (state.analysisDepth) {
    const depthSelect = $("#engine-depth-select");
    if (depthSelect) depthSelect.value = String(state.analysisDepth);
  }

  // Load custom piece and board appearance
  currentPieceTheme = state.boardPieceTheme || "modern";
  currentBoardTheme = state.boardColorTheme || "sage";
  const pieceSelect = $("#board-piece-select");
  const colorSelect = $("#board-color-select");
  if (pieceSelect) pieceSelect.value = currentPieceTheme;
  if (colorSelect) colorSelect.value = currentBoardTheme;
  applyBoardTheme(currentBoardTheme);
  refreshReviewPuzzles().catch(() => {});
  renderGameHistorySection().catch(() => {});
  await updateCoachSettingsStatus();
  $("#move-sounds").disabled = gameLocked;
  $("#flip-board").disabled = gameLocked;
  if ($("#first-move")) $("#first-move").disabled = gameLocked;
  if ($("#last-move")) $("#last-move").disabled = gameLocked;
  $("#pgn-display").value = pgn;
  if (!pgn) {
    $("#review-summary").textContent = "No game PGN was found. Open Aftermove and fetch a public game, record a Chess.com game, or paste a PGN.";
    analyzeButton.disabled = true;
    renderBoard();
    renderAdvantage();
    applyGate();
    return;
  }
  try {
    errorMessage.hidden = true;
    const game = new Chess();
    game.loadPgn(pgn);
    gameHistory = game.history({ verbose: true });
    if (!gameHistory.length) throw new Error("No moves");
    const headers = extractPgnHeaders(pgn);
    const startFen = headers.FEN || new Chess().fen();
    detectedOpening = headers.FEN ? null : identifyOpening(gameHistory.map((m) => m.san), headers);
    positions.splice(0, positions.length, startFen);
    const replay = new Chess(startFen);
    for (const move of gameHistory) {
      replay.move({ from: move.from, to: move.to, promotion: move.promotion });
      positions.push(replay.fen());
    }
    selectedPly = gameHistory.length;
    pgnValid = true;
    renderMatchBanner(headers);
    if (!gameLocked) {
      renderMoveList([]);
    } else {
      renderBoard();
      renderSelectedMovePanel();
    }
    $("#review-summary").textContent = detectedOpening
      ? `${gameHistory.length} half-moves ready · ${detectedOpening.eco ? `${detectedOpening.eco} ` : ""}${detectedOpening.name}`
      : `${gameHistory.length} half-moves ready for local Stockfish review.`;
    if (gameLocked) {
      $("#coach-privacy").textContent = "A game is in progress. Analysis and coaching are locked until its result is confirmed.";
      findingsElement.textContent = "Review is locked while a game is being recorded. Aftermove stays silent until the result.";
    }
  } catch (error) {
    errorMessage.textContent = `This PGN could not be read: ${error.message}`;
    errorMessage.hidden = false;
    analyzeButton.disabled = true;
  }
  renderAdvantage();
  applyGate();
}

analyzeButton.addEventListener("click", analyzeGame);
$("#history-clear-btn")?.addEventListener("click", async () => {
  if (!window.confirm("Clear all saved game history and accuracy trends on this device?")) return;
  await saveGameHistory([]);
  await renderGameHistorySection();
});
$("#engine-depth-select")?.addEventListener("change", async (event) => {
  const depth = Number(event.currentTarget.value) || 12;
  await chrome.storage.local.set({ analysisDepth: depth }).catch(() => {});
});

$("#board-piece-select")?.addEventListener("change", async (event) => {
  currentPieceTheme = event.currentTarget.value;
  await chrome.storage.local.set({ boardPieceTheme: currentPieceTheme }).catch(() => {});
  renderBoard();
});

$("#board-color-select")?.addEventListener("change", async (event) => {
  currentBoardTheme = event.currentTarget.value;
  applyBoardTheme(currentBoardTheme);
  await chrome.storage.local.set({ boardColorTheme: currentBoardTheme }).catch(() => {});
});
$("#first-move")?.addEventListener("click", () => jumpToPly(0));
$("#last-move")?.addEventListener("click", () => jumpToPly(gameHistory.length));
$("#previous-move").addEventListener("click", () => jumpToPly(adjacentPly(selectedPly, "ArrowLeft", gameHistory.length)));
$("#next-move").addEventListener("click", () => jumpToPly(adjacentPly(selectedPly, "ArrowRight", gameHistory.length)));

const evalGraphSvg = $("#eval-graph-svg");
if (evalGraphSvg) {
  let scrubbingGraph = false;
  const scrubFromClientX = (clientX) => {
    if (gameLocked || !ready || !entries.length || whatIfGame) return;
    const rect = evalGraphSvg.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetPly = Math.round(ratio * entries.length);
    jumpToPly(targetPly);
  };
  evalGraphSvg.addEventListener("pointerdown", (e) => {
    scrubbingGraph = true;
    scrubFromClientX(e.clientX);
  });
  window.addEventListener("pointermove", (e) => {
    if (scrubbingGraph) scrubFromClientX(e.clientX);
  });
  window.addEventListener("pointerup", () => {
    scrubbingGraph = false;
  });
  window.addEventListener("pointercancel", () => {
    scrubbingGraph = false;
  });
}
$("#prev-mistake")?.addEventListener("click", () => {
  const nextPly = adjacentMistakePly(selectedPly, "prev", entries);
  if (nextPly != null) jumpToPly(nextPly);
});
$("#next-mistake")?.addEventListener("click", () => {
  const nextPly = adjacentMistakePly(selectedPly, "next", entries);
  if (nextPly != null) jumpToPly(nextPly);
});
$("#flip-board").addEventListener("click", () => {
  boardFlipped = !boardFlipped;
  $("#flip-board").setAttribute("aria-pressed", String(boardFlipped));
  renderBoard();
  // Automatically switch reflection tab to match perspective if analyzing
  if (ready && entries.length) {
    renderReflection(entries, boardFlipped ? "b" : "w");
  }
});

$("#perspective-white")?.addEventListener("click", () => {
  if (ready && entries.length) {
    renderReflection(entries, "w");
  }
});

$("#perspective-black")?.addEventListener("click", () => {
  if (ready && entries.length) {
    renderReflection(entries, "b");
  }
});
$("#what-if-undo").addEventListener("click", () => {
  if (!whatIfGame || whatIfRunning || !whatIfGame.history().length) return;
  whatIfGame.undo();
  whatIfSelectedSquare = "";
  whatIfLastMove = null;
  whatIfBaseline = null;
  whatIfError = "";
  renderBoard();
  renderWhatIfPanel();
  renderAdvantage();
  analyzeWhatIfPosition();
});
$("#what-if-exit").addEventListener("click", () => {
  exitWhatIf();
  renderBoard();
  renderSelectedMovePanel();
  renderAdvantage();
});
document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || gameLocked || whatIfGame) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"))) return;
  if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    const dir = event.key === "ArrowRight" ? "next" : "prev";
    const nextPly = adjacentMistakePly(selectedPly, dir, entries);
    if (nextPly != null) jumpToPly(nextPly);
    return;
  }
  const nextPly = adjacentPly(selectedPly, event.key, gameHistory.length);
  if (nextPly === selectedPly) return;
  event.preventDefault();
  jumpToPly(nextPly);
});
$("#move-sounds").addEventListener("change", async (event) => {
  moveSoundsEnabled = event.currentTarget.checked;
  try {
    await chrome.storage.local.set({ moveSounds: moveSoundsEnabled });
    $("#sound-status").textContent = moveSoundsEnabled ? "Move sounds on." : "Move sounds off.";
  } catch (error) {
    moveSoundsEnabled = !moveSoundsEnabled;
    event.currentTarget.checked = moveSoundsEnabled;
    $("#sound-status").textContent = `Could not save sound preference: ${error.message}`;
  }
});
$("#coach-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = $("#coach-question").value.trim();
  if (!question) return;
  const button = $("#coach-button");
  button.disabled = true;
  $("#coach-answer").textContent = "Thinking through the finished game…";
  try {
    const answer = await askCoach(question);
    if (!gameLocked) $("#coach-answer").textContent = answer;
  } catch (error) {
    if (!gameLocked) $("#coach-answer").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

const reviewProviderSelect = $("#review-ai-provider");
if (reviewProviderSelect) {
  reviewProviderSelect.addEventListener("change", (event) => {
    const isGoogle = event.currentTarget.value === "google";
    const modelInput = $("#review-ai-model");
    if (!modelInput.value || modelInput.value === "gpt-4o-mini" || modelInput.value === "gemini-2.0-flash") {
      modelInput.value = isGoogle ? "gemini-2.0-flash" : "gpt-4o-mini";
    }
  });
}

$("#review-ai-key").addEventListener("input", (event) => {
  const val = event.currentTarget.value.trim();
  if (val) {
    $("#review-ai-enabled").checked = true;
    if (val.startsWith("AIzaSy") && reviewProviderSelect) {
      reviewProviderSelect.value = "google";
      const modelInput = $("#review-ai-model");
      if (!modelInput.value || modelInput.value === "gpt-4o-mini") modelInput.value = "gemini-2.0-flash";
    } else if (val.startsWith("sk-") && reviewProviderSelect) {
      reviewProviderSelect.value = "openai";
      const modelInput = $("#review-ai-model");
      if (!modelInput.value || modelInput.value === "gemini-2.0-flash") modelInput.value = "gpt-4o-mini";
    }
  }
});

$("#review-save-ai").addEventListener("click", async () => {
  const key = $("#review-ai-key").value.trim();
  const provider = $("#review-ai-provider") ? $("#review-ai-provider").value : "google";
  const defaultModel = provider === "google" ? "gemini-2.0-flash" : "gpt-4o-mini";
  await chrome.storage.local.set({
    aiEnabled: $("#review-ai-enabled").checked && Boolean(key),
    aiProvider: provider,
    aiKey: key,
    aiModel: $("#review-ai-model").value.trim() || defaultModel
  });
  await updateCoachSettingsStatus();
});

const dropOverlay = $("#review-drop-overlay");
if (dropOverlay) {
  let dragCounter = 0;
  const hasFileDrag = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");

  document.addEventListener("dragenter", (e) => {
    if (!hasFileDrag(e) || gameLocked || analysisRunning) return;
    e.preventDefault();
    dragCounter += 1;
    dropOverlay.hidden = false;
  });

  document.addEventListener("dragover", (e) => {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
  });

  document.addEventListener("dragleave", (e) => {
    if (!hasFileDrag(e)) return;
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) dropOverlay.hidden = true;
  });

  document.addEventListener("drop", async (e) => {
    if (!hasFileDrag(e)) return;
    e.preventDefault();
    dragCounter = 0;
    dropOverlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (!file || gameLocked || analysisRunning) return;
    try {
      const text = (await file.text()).trim();
      if (!text) throw new Error("The dropped file is empty.");
      if (typeof exitWhatIf === "function") exitWhatIf();
      entries.splice(0);
      ready = false;
      pgnValid = false;
      detectedOpening = null;
      patternsRecordedForGame = false;
      $("#move-summary").hidden = true;
      if ($("#eval-graph-card")) $("#eval-graph-card").hidden = true;
      if ($("#white-accuracy-badge")) $("#white-accuracy-badge").hidden = true;
      if ($("#black-accuracy-badge")) $("#black-accuracy-badge").hidden = true;
      if ($("#blunder-drill-banner")) $("#blunder-drill-banner").hidden = true;
      $("#move-list").replaceChildren();
      $("#reflection-section").hidden = true;
      $("#coach-answer").textContent = "";
      findingsElement.innerHTML = '<p class="empty-state">The engine is ready when you are. Analysis begins only on this completed-game screen.</p>';
      analyzeButton.textContent = "Analyze with Stockfish";
      await chrome.storage.local.set({ reviewPgn: text });
      await initialize();
    } catch (err) {
      errorMessage.textContent = `Could not load ${file.name}: ${err.message}`;
      errorMessage.hidden = false;
    }
  });
}

document.addEventListener("click", (event) => {
  const popover = document.querySelector("details.key-popover[open]");
  if (popover && !popover.contains(event.target)) {
    popover.open = false;
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    const popover = document.querySelector("details.key-popover[open]");
    if (popover) popover.open = false;
  }
});

initialize().catch((error) => {
  errorMessage.textContent = `Could not open this game: ${error.message}`;
  errorMessage.hidden = false;
});
