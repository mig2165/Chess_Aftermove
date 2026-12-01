import { Chess } from "chess.js";
import { displaySquare, boardPoint } from "./board-view.js";
import { computeMaterialState, squareEdgeLabels } from "./board-extras.js";
import { PIECE_THEMES, BOARD_THEMES } from "./piece-svgs.js";
import {
  applyOpponentReply,
  applySetupMove,
  computeEloDelta,
  createPuzzleSession,
  expectedMoveUci,
  getProgressiveHint,
  getSolverColor,
  tryPlayerMove,
  updateDailyStreak
} from "./puzzle-engine.js";
import { loadCachedDailySet, saveDailyProgress, summarizeDailyState } from "./puzzle-daily.js";
import { createStockfishWorkerEngine, forgeDailySet } from "./puzzle-generator.js";
import { loadBlunderDeck, saveBlunderDeck } from "./blunder-puzzles.js";
import { mountRatingPromptToast, recordPositiveMilestone } from "./rating-prompt.js";

const $ = (selector) => document.querySelector(selector);
const boardEl = $("#puzzle-board");
const pieceSelect = $("#puzzle-piece-select");
const colorSelect = $("#puzzle-color-select");
const pieceGlyph = { wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔", bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚" };

let currentPieceTheme = "modern";
let currentBoardTheme = "sage";
let moveSoundsEnabled = true;
let soundContext = null;

let dailySet = null;
let currentIndex = 0;
let session = null;
let boardFlipped = false;
let animatingReply = false;
let selectedSquare = "";
let hintState = null;
let feedbackMarker = null; // { square, type: "good" | "bad" }
let themesRevealed = false;
let solutionRevealed = false;
let ratingSettledForPuzzle = false;
let lastDelta = null;
let replayStates = [];
let replayStep = 0;
let timers = [];
let countdownTimer = null;

let dragState = null;
let forgingActive = false;
let forgeEngines = [];
let forgeAborted = false;
let waitingForSlot = null;
let activeMode = "daily"; // "daily" | "blunders"
let blunderDeck = [];
let blunderIndex = 0;

function clearPendingTimers() {
  for (const id of timers) clearTimeout(id);
  timers = [];
}

function scheduleTimer(fn, delayMs) {
  const id = setTimeout(fn, delayMs);
  timers.push(id);
  return id;
}

function applyBoardTheme(themeKey) {
  currentBoardTheme = themeKey;
  const theme = BOARD_THEMES[themeKey] || BOARD_THEMES.sage;
  document.documentElement.style.setProperty("--board-light", theme.light);
  document.documentElement.style.setProperty("--board-dark", theme.dark);
}

function playSound(kind = "move") {
  if (!moveSoundsEnabled || typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    soundContext = soundContext || new AudioCtx();
    if (soundContext.state === "suspended") soundContext.resume().catch(() => {});
    const now = soundContext.currentTime;
    const tone = (freq, start, dur, vol = 0.04, type = "triangle") => {
      const osc = soundContext.createOscillator();
      const gain = soundContext.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(vol, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(soundContext.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    if (kind === "capture") {
      tone(290, now, 0.09, 0.055);
    } else if (kind === "wrong") {
      tone(210, now, 0.12, 0.05, "sawtooth");
      tone(165, now + 0.08, 0.16, 0.045, "sawtooth");
    } else if (kind === "solved") {
      tone(523.25, now, 0.12, 0.045);
      tone(659.25, now + 0.08, 0.14, 0.045);
      tone(783.99, now + 0.16, 0.22, 0.05);
    } else if (kind === "good") {
      tone(587.33, now, 0.11, 0.04);
    } else {
      tone(380, now, 0.075, 0.04);
    }
  } catch {
    // Audio playback blocked or unavailable
  }
}

function buildReplayStates(puzzle) {
  const states = [];
  const c = new Chess(puzzle.fen);
  states.push({ fen: c.fen(), lastMove: null, san: null });
  for (const uci of puzzle.moves) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci[4]?.toLowerCase();
    try {
      const m = c.move(promotion ? { from, to, promotion } : { from, to });
      if (!m) break;
      states.push({ fen: c.fen(), lastMove: { from: m.from, to: m.to }, san: m.san });
    } catch {
      break;
    }
  }
  return states;
}

function buildReplayStatesFromPlayed(currentSession) {
  const states = [];
  const c = new Chess(currentSession.puzzle.fen);
  states.push({ fen: c.fen(), lastMove: null, san: null });
  for (const played of currentSession.playedMoves || []) {
    try {
      const m = c.move(played.promotion
        ? { from: played.from, to: played.to, promotion: played.promotion }
        : { from: played.from, to: played.to });
      if (!m) break;
      states.push({ fen: c.fen(), lastMove: { from: m.from, to: m.to }, san: m.san });
    } catch {
      break;
    }
  }
  return states.length > 1 ? states : buildReplayStates(currentSession.puzzle);
}

function legalDestinationsFrom(chess, fromSquare) {
  if (!fromSquare) return new Map();
  const map = new Map();
  const moves = chess.moves({ square: fromSquare, verbose: true });
  for (const m of moves) {
    if (!map.has(m.to)) map.set(m.to, m);
  }
  return map;
}

function appendHintArrow(fromSq, toSq, displayChess) {
  if (!fromSq || !toSq) return;
  if (displayChess) {
    const legal = displayChess.moves({ square: fromSq, verbose: true }).some((m) => m.to === toSq);
    if (!legal) return;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "hint-arrow");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", "hint-arrowhead");
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "7");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "4.5");
  marker.setAttribute("markerHeight", "4.5");
  marker.setAttribute("orient", "auto");
  const tri = document.createElementNS("http://www.w3.org/2000/svg", "path");
  tri.setAttribute("d", "M 0 1.2 L 8.5 5 L 0 8.8 z");
  tri.setAttribute("fill", "rgba(246, 224, 118, 0.92)");
  marker.append(tri);
  defs.append(marker);
  svg.append(defs);

  const [x1, y1] = boardPoint(fromSq, boardFlipped).split(",").map(Number);
  const [x2, y2] = boardPoint(toSq, boardFlipped).split(",").map(Number);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const endX = x2 - (dx / len) * 2.5;
  const endY = y2 - (dy / len) * 2.5;

  const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  line.setAttribute("class", "hint-arrow-line");
  line.setAttribute("d", `M ${x1} ${y1} L ${endX.toFixed(2)} ${endY.toFixed(2)}`);
  svg.append(line);
  boardEl.append(svg);
}

function activeDisplayState() {
  if (session?.status === "solved" && replayStates.length && replayStep < replayStates.length) {
    const step = replayStates[replayStep];
    return { fen: step.fen, lastMove: step.lastMove };
  }
  return {
    fen: session?.chess?.fen() || dailySet.puzzles[currentIndex]?.fen,
    lastMove: session?.lastMove || null
  };
}

function appendCoordLabels(cell, row, col) {
  const { rankLabel, fileLabel } = squareEdgeLabels(row, col, boardFlipped);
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
}

function renderPuzzlePlayerStrips(fen, solverColor = "w") {
  const topColor = boardFlipped ? "w" : "b";
  const bottomColor = boardFlipped ? "b" : "w";
  const mat = computeMaterialState(fen);

  const fillStrip = (side, kingId, labelId, capId) => {
    const kingEl = $(kingId);
    const labelEl = $(labelId);
    const capEl = $(capId);
    if (kingEl) kingEl.textContent = side === "w" ? "♔" : "♚";
    if (labelEl) {
      const sideWord = side === "w" ? "White" : "Black";
      labelEl.textContent = side === solverColor ? `You (${sideWord})` : `Opponent (${sideWord})`;
    }
    if (capEl) {
      capEl.replaceChildren();
      const glyphs = side === "w" ? mat.capturedByWhiteText : mat.capturedByBlackText;
      if (glyphs) {
        const gSpan = document.createElement("span");
        gSpan.textContent = glyphs;
        capEl.append(gSpan);
      }
      const adv = side === "w" ? mat.diff : -mat.diff;
      if (adv > 0) {
        const pill = document.createElement("span");
        pill.className = "strip-adv";
        pill.textContent = `+${adv}`;
        capEl.append(pill);
      }
    }
  };

  fillStrip(topColor, "#puzzle-top-king", "#puzzle-top-label", "#puzzle-top-captured");
  fillStrip(bottomColor, "#puzzle-bottom-king", "#puzzle-bottom-label", "#puzzle-bottom-captured");
}

function renderBoard() {
  const activeTheme = PIECE_THEMES[currentPieceTheme] || PIECE_THEMES.modern;
  if (!session) {
    const idleChess = new Chess();
    renderPuzzlePlayerStrips(idleChess.fen(), "w");
    const cells = [];
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const sq = displaySquare(row, col, boardFlipped);
        const piece = idleChess.get(sq.name);
        const isLight = (sq.row + sq.column) % 2 === 0;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = `square ${isLight ? "light" : "dark"}`;
        cell.dataset.square = sq.name;
        cell.setAttribute("role", "gridcell");
        cell.disabled = true;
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
        appendCoordLabels(cell, row, col);
        cells.push(cell);
      }
    }
    boardEl.replaceChildren(...cells);
    $("#puzzle-prev-step").disabled = true;
    $("#puzzle-next-step").disabled = true;
    $("#puzzle-step-label").textContent = "Forging puzzle…";
    return;
  }

  const { fen, lastMove } = activeDisplayState();
  const displayChess = new Chess(fen);
  const solver = getSolverColor(session);
  renderPuzzlePlayerStrips(fen, solver);
  const canInteract = session.status === "playing" && !animatingReply && !solutionRevealed;
  const legalTargets = canInteract ? legalDestinationsFrom(session.chess, selectedSquare) : new Map();

  const cells = [];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const sq = displaySquare(row, col, boardFlipped);
      const piece = displayChess.get(sq.name);
      const isLight = (sq.row + sq.column) % 2 === 0;
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `square ${isLight ? "light" : "dark"}`;
      cell.dataset.square = sq.name;
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `${sq.name}${piece ? ` ${piece.color === "w" ? "White" : "Black"} ${piece.type}` : ""}`);

      if (lastMove?.from === sq.name) cell.classList.add("last-from");
      if (lastMove?.to === sq.name) cell.classList.add("last-to");
      if (selectedSquare === sq.name) cell.classList.add("is-selected");
      if (legalTargets.has(sq.name)) cell.classList.add("is-legal");
      if (piece) cell.classList.add("has-piece");
      if (hintState?.from === sq.name) cell.classList.add("is-hint-from");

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

      if (feedbackMarker?.square === sq.name) {
        const badge = document.createElement("span");
        badge.className = `square-feedback-badge ${feedbackMarker.type === "good" ? "is-good" : "is-bad"}`;
        badge.textContent = feedbackMarker.type === "good" ? "✓" : "✗";
        badge.setAttribute("aria-hidden", "true");
        cell.append(badge);
      }

      appendCoordLabels(cell, row, col);
      cell.disabled = !canInteract && session.status !== "solved";
      cells.push(cell);
    }
  }

  boardEl.replaceChildren(...cells);
  if (hintState?.from && hintState?.to && canInteract) {
    appendHintArrow(hintState.from, hintState.to, displayChess);
  }

  // Update step controls
  const inSolvedReplay = session.status === "solved" && replayStates.length > 0;
  $("#puzzle-prev-step").disabled = !inSolvedReplay || replayStep <= 0;
  $("#puzzle-next-step").disabled = !inSolvedReplay || replayStep >= replayStates.length - 1;
  $("#puzzle-step-label").textContent = inSolvedReplay
    ? `Move ${replayStep} / ${replayStates.length - 1}`
    : (session.status === "setup" ? "Watch opponent move…" : (solver === "w" ? "White to solve" : "Black to solve"));
}

function updateMovesLog() {
  if (!session) {
    $("#puzzle-moves-log").textContent = "Stockfish 19 is generating a unique tactical puzzle…";
    return;
  }
  const puzzle = session.puzzle;
  if (solutionRevealed || session.status === "solved") {
    const startIdx = puzzle.hasSetupMove ? 1 : 0;
    const solSans = replayStates.slice(1).map((s, idx) => {
      const label = idx === 0 && puzzle.hasSetupMove ? `Setup: ${s.san}` : s.san;
      return idx >= startIdx ? `<strong>${label}</strong>` : `<span>${label}</span>`;
    });
    $("#puzzle-moves-log").innerHTML = solSans.length ? solSans.join(" · ") : "Complete!";
    return;
  }

  const startIdx = puzzle.hasSetupMove ? 1 : 0;
  const userMoves = session.playedMoves.slice(startIdx).map((m) => m.san);
  $("#puzzle-moves-log").textContent = userMoves.length
    ? `Played: ${userMoves.join("  ")}`
    : "Find the winning continuation on the board…";
}

function renderSidebar() {
  const summary = summarizeDailyState(dailySet);
  const unsolvedBlunders = blunderDeck.filter((p) => !p.solved).length;
  const solvedBlunders = blunderDeck.length - unsolvedBlunders;

  $("#nav-puzzle-badge").textContent = `${summary.solvedCount}/${summary.total}`;
  const blundersBadge = $("#blunders-count-badge");
  if (blundersBadge) blundersBadge.textContent = String(unsolvedBlunders);

  const dailyBtn = $("#mode-daily-btn");
  const blundersBtn = $("#mode-blunders-btn");
  if (dailyBtn && blundersBtn) {
    dailyBtn.classList.toggle("is-active", activeMode === "daily");
    dailyBtn.setAttribute("aria-selected", String(activeMode === "daily"));
    blundersBtn.classList.toggle("is-active", activeMode === "blunders");
    blundersBtn.setAttribute("aria-selected", String(activeMode === "blunders"));
  }

  const kickerEl = $("#puzzle-mode-kicker");
  const clearBtn = $("#blunder-clear-solved-btn");
  const emptyCard = $("#blunder-empty-card");

  if (activeMode === "blunders") {
    if (kickerEl) kickerEl.textContent = "MY BLUNDERS DECK";
    $("#daily-date-label").textContent = `${blunderDeck.length} saved`;
    $("#daily-solved-stat").textContent = `${solvedBlunders} / ${blunderDeck.length}`;
    $("#daily-streak-stat").textContent = `🔥 ${summary.streak}d`;
    $("#daily-rating-stat").textContent = String(summary.rating);
    $("#rating-delta-badge").hidden = true;
    $("#daily-complete-card").hidden = true;
    if (clearBtn) clearBtn.hidden = solvedBlunders === 0;

    const slotsContainer = $("#daily-slots");
    const pageStart = Math.floor(blunderIndex / 10) * 10;
    const slice = blunderDeck.slice(pageStart, pageStart + 10);
    slotsContainer.replaceChildren(...slice.map((item, offset) => {
      const idx = pageStart + offset;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slot-pill";
      if (idx === blunderIndex) btn.classList.add("is-current");
      if (item.solved) btn.classList.add("is-solved");
      btn.textContent = String(idx + 1);
      btn.title = `${item.title} (${item.solved ? "solved" : "unsolved"})`;
      btn.addEventListener("click", () => loadBlunderAtIndex(idx));
      return btn;
    }));

    const puzzle = blunderDeck[blunderIndex];
    if (!puzzle || !session) {
      if (emptyCard) emptyCard.hidden = false;
      $("#puzzle-rating-pill").textContent = "★ —";
      $("#puzzle-source-label").textContent = "Your Reviewed Games";
      $("#puzzle-themes-list").replaceChildren();
      $("#toggle-theme-btn").hidden = true;
      $("#puzzle-next-btn").hidden = true;
      $("#puzzle-hint-btn").disabled = true;
      $("#puzzle-solution-btn").disabled = true;
      $("#puzzle-retry-btn").disabled = true;
      $("#puzzle-analyze-btn").disabled = true;
      updateMovesLog();
      return;
    }

    if (emptyCard) emptyCard.hidden = true;
    $("#puzzle-retry-btn").disabled = false;
    $("#puzzle-analyze-btn").disabled = false;
    $("#puzzle-rating-pill").textContent = `★ ${puzzle.rating || 1200}`;
    $("#puzzle-source-label").textContent = puzzle.playedSan
      ? `Your Game · Move ${puzzle.moveNumber} (played ${puzzle.playedSan})`
      : "Your Reviewed Games";

    const showThemes = themesRevealed || session.status === "solved" || solutionRevealed;
    const themesEl = $("#puzzle-themes-list");
    if (showThemes) {
      themesEl.replaceChildren(...(puzzle.themes || []).map((t) => {
        const chip = document.createElement("span");
        chip.className = "theme-chip";
        chip.textContent = t;
        return chip;
      }));
    } else {
      themesEl.replaceChildren();
    }
    const toggleBtn = $("#toggle-theme-btn");
    toggleBtn.hidden = session.status === "solved" || solutionRevealed;
    toggleBtn.textContent = themesRevealed ? "Hide motif" : "Show motif";

    const nextBtn = $("#puzzle-next-btn");
    const isDone = session.status === "solved" || solutionRevealed;
    nextBtn.hidden = !isDone;
    if (isDone) {
      nextBtn.textContent = blunderIndex < blunderDeck.length - 1
        ? `Next Blunder (${blunderIndex + 2} / ${blunderDeck.length}) →`
        : "Back to Unsolved Blunders →";
    }
    $("#puzzle-hint-btn").disabled = isDone || animatingReply || session.status === "setup";
    $("#puzzle-solution-btn").disabled = isDone || animatingReply || session.status === "setup";
    updateMovesLog();
    return;
  }

  if (kickerEl) kickerEl.textContent = "DAILY 10 PUZZLES";
  if (clearBtn) clearBtn.hidden = true;
  if (emptyCard) emptyCard.hidden = true;

  $("#daily-date-label").textContent = forgingActive && summary.forgedCount < summary.total
    ? `⚡ Forging ${summary.forgedCount}/${summary.total}`
    : dailySet.date;
  $("#daily-solved-stat").textContent = `${summary.solvedCount} / ${summary.total}`;
  $("#daily-streak-stat").textContent = `🔥 ${summary.streak}d`;
  $("#daily-rating-stat").textContent = String(summary.rating);

  const deltaEl = $("#rating-delta-badge");
  if (lastDelta !== null) {
    deltaEl.textContent = lastDelta >= 0 ? `+${lastDelta}` : String(lastDelta);
    deltaEl.className = `rating-delta ${lastDelta >= 0 ? "pos" : "neg"}`;
    deltaEl.hidden = false;
  } else {
    deltaEl.hidden = true;
  }

  // Render 10 slots
  const slotsContainer = $("#daily-slots");
  slotsContainer.replaceChildren(...summary.slots.map((slot) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-pill";
    if (slot.index === currentIndex) btn.classList.add("is-current");
    if (!slot.ready) {
      btn.classList.add("is-forging");
      btn.disabled = forgingActive;
      btn.title = `Forging original puzzle #${slot.index + 1} with Stockfish…`;
    } else {
      if (slot.status === "solved") btn.classList.add("is-solved");
      else if (slot.status === "assisted") btn.classList.add("is-assisted");
      else if (slot.status === "failed") btn.classList.add("is-failed");
      btn.title = `Puzzle ${slot.index + 1}`;
      btn.addEventListener("click", () => loadPuzzleAtIndex(slot.index));
    }
    btn.textContent = String(slot.index + 1);
    return btn;
  }));

  const puzzle = dailySet.puzzles[currentIndex];
  if (!puzzle || !session) {
    $("#puzzle-rating-pill").textContent = "★ —";
    $("#puzzle-source-label").textContent = "Stockfish 19 Forge";
    $("#puzzle-themes-list").replaceChildren();
    $("#toggle-theme-btn").hidden = true;
    $("#puzzle-next-btn").hidden = true;
    $("#puzzle-hint-btn").disabled = true;
    $("#puzzle-solution-btn").disabled = true;
    $("#puzzle-retry-btn").disabled = true;
    $("#puzzle-analyze-btn").disabled = true;
    $("#daily-complete-card").hidden = true;
    updateMovesLog();
    return;
  }

  $("#puzzle-retry-btn").disabled = false;
  $("#puzzle-analyze-btn").disabled = false;
  $("#puzzle-rating-pill").textContent = `★ ${puzzle.rating || 1200}`;
  $("#puzzle-source-label").textContent = puzzle.opening
    ? `Stockfish 19 · ${puzzle.opening}`
    : "Forged by Stockfish 19";

  const showThemes = themesRevealed || session.status === "solved" || solutionRevealed;
  const themesEl = $("#puzzle-themes-list");
  if (showThemes) {
    themesEl.replaceChildren(...(puzzle.themes || []).map((t) => {
      const chip = document.createElement("span");
      chip.className = "theme-chip";
      chip.textContent = t;
      return chip;
    }));
  } else {
    themesEl.replaceChildren();
  }
  const toggleBtn = $("#toggle-theme-btn");
  toggleBtn.hidden = session.status === "solved" || solutionRevealed;
  toggleBtn.textContent = themesRevealed ? "Hide motif" : "Show motif";

  // Show/hide Next button & Daily Complete banner
  const nextBtn = $("#puzzle-next-btn");
  const isDone = session.status === "solved" || solutionRevealed;
  nextBtn.hidden = !isDone;
  if (isDone) {
    nextBtn.textContent = currentIndex < dailySet.puzzles.length - 1
      ? `Next Puzzle (${currentIndex + 2} / ${dailySet.puzzles.length}) →`
      : `Review Unsolved / Replay →`;
  }

  $("#puzzle-hint-btn").disabled = isDone || animatingReply || session.status === "setup";
  $("#puzzle-solution-btn").disabled = isDone || animatingReply || session.status === "setup";

  const completeCard = $("#daily-complete-card");
  if (summary.solvedCount >= summary.total) {
    const cleanCount = Object.values(dailySet.progress || {}).filter((p) => p.solved && p.clean).length;
    $("#daily-complete-summary").textContent = `You solved all 10 daily puzzles (${cleanCount}/10 cleanly on the first try).`;
    completeCard.hidden = false;
    startCountdown();
  } else {
    completeCard.hidden = true;
  }

  updateMovesLog();
}

function setBanner({ state, title, subtitle, feedback }) {
  const banner = $("#puzzle-status-banner");
  banner.dataset.state = state;
  const solver = session ? getSolverColor(session) : "w";
  $("#turn-king-icon").textContent = solver === "w" ? "♔" : "♚";
  if (title !== undefined) $("#turn-status-title").textContent = title;
  if (subtitle !== undefined) $("#puzzle-subtitle").textContent = subtitle;
  if (feedback !== undefined) $("#puzzle-feedback-copy").textContent = feedback;
}

function startCountdown() {
  if (countdownTimer) return;
  const tick = () => {
    const el = $("#midnight-countdown");
    if (!el) return;
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const diff = Math.max(0, Math.floor((midnight - now) / 1000));
    const h = String(Math.floor(diff / 3600)).padStart(2, "0");
    const m = String(Math.floor((diff % 3600) / 60)).padStart(2, "0");
    const s = String(diff % 60).padStart(2, "0");
    el.textContent = `${h}:${m}:${s}`;
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

async function recordFailurePenaltyIfNeeded() {
  if (activeMode === "blunders") {
    const item = blunderDeck[blunderIndex];
    if (item) {
      item.attempts = (item.attempts || 0) + 1;
      await saveBlunderDeck(blunderDeck);
    }
    return;
  }
  const puzzle = session.puzzle;
  const existing = dailySet.progress[puzzle.id];
  if (existing?.solved || existing?.failed || ratingSettledForPuzzle) return;

  ratingSettledForPuzzle = true;
  const delta = computeEloDelta(dailySet.profile.rating, puzzle.rating || 1200, false);
  dailySet.profile.rating = Math.max(400, dailySet.profile.rating + delta);
  lastDelta = delta;
  dailySet.progress[puzzle.id] = {
    solved: Boolean(existing?.solved),
    clean: false,
    failed: true,
    attempts: session.attempts
  };
  await saveDailyProgress(dailySet.date, dailySet.puzzles, dailySet.progress, dailySet.profile);
}

async function recordSolveOutcome() {
  if (activeMode === "blunders") {
    const item = blunderDeck[blunderIndex];
    if (item) {
      item.solved = true;
      item.attempts = (item.attempts || 0) + session.attempts;
      await saveBlunderDeck(blunderDeck);
    }
    return;
  }
  const puzzle = session.puzzle;
  const existing = dailySet.progress[puzzle.id];
  const wasAlreadySolved = Boolean(existing?.solved);
  const clean = !existing?.failed && session.attempts === 0 && session.hintsUsed === 0 && !solutionRevealed;

  if (!wasAlreadySolved && !ratingSettledForPuzzle) {
    ratingSettledForPuzzle = true;
    const delta = computeEloDelta(dailySet.profile.rating, puzzle.rating || 1200, clean);
    dailySet.profile.rating = Math.max(400, dailySet.profile.rating + delta);
    lastDelta = delta;
  }

  dailySet.progress[puzzle.id] = {
    solved: true,
    clean: Boolean(existing?.solved ? existing.clean : clean),
    failed: Boolean(existing?.failed),
    attempts: session.attempts
  };

  if (!wasAlreadySolved) {
    dailySet.profile.totalSolved = (dailySet.profile.totalSolved || 0) + 1;
    dailySet.profile = updateDailyStreak(dailySet.profile, dailySet.date);
    const totalDone = Object.values(dailySet.progress).filter((p) => p.solved).length;
    if (totalDone === dailySet.puzzles.length) {
      dailySet.profile.completedDays = (dailySet.profile.completedDays || 0) + 1;
    }
    recordPositiveMilestone("puzzle")
      .then(({ shouldPrompt }) => {
        if (shouldPrompt) mountRatingPromptToast({ context: "puzzle" });
      })
      .catch(() => {});
  }

  await saveDailyProgress(dailySet.date, dailySet.puzzles, dailySet.progress, dailySet.profile);
}

let cancelPendingPromotion = null;

function dismissPromotionModal() {
  if (cancelPendingPromotion) {
    const fn = cancelPendingPromotion;
    cancelPendingPromotion = null;
    fn();
  }
  const modal = $("#promotion-modal");
  if (modal) modal.hidden = true;
}

function askPromotion(color) {
  dismissPromotionModal();
  const modal = $("#promotion-modal");
  const glyphs = color === "w"
    ? { q: "♕ Queen", r: "♖ Rook", b: "♗ Bishop", n: "♘ Knight" }
    : { q: "♛ Queen", r: "♜ Rook", b: "♝ Bishop", n: "♞ Knight" };
  for (const btn of modal.querySelectorAll("button[data-piece]")) {
    btn.textContent = glyphs[btn.dataset.piece];
  }
  modal.hidden = false;
  return new Promise((resolve) => {
    const onClick = (e) => {
      const btn = e.target.closest("button[data-piece]");
      if (!btn) return;
      modal.hidden = true;
      modal.removeEventListener("click", onClick);
      cancelPendingPromotion = null;
      resolve(btn.dataset.piece);
    };
    cancelPendingPromotion = () => {
      modal.hidden = true;
      modal.removeEventListener("click", onClick);
      resolve(null);
    };
    modal.addEventListener("click", onClick);
  });
}

async function handlePlayerMove(from, to) {
  if (!session || session.status !== "playing" || animatingReply || solutionRevealed) return;
  const activeSession = session;
  const legal = legalDestinationsFrom(activeSession.chess, from);
  const candidate = legal.get(to);
  if (!candidate) return;

  let promotion = "q";
  if (candidate.piece === "p" && (to[1] === "8" || to[1] === "1")) {
    promotion = await askPromotion(candidate.color);
    if (!promotion || session !== activeSession || session.status !== "playing") return;
  }

  selectedSquare = "";
  hintState = null;

  const res = tryPlayerMove(activeSession, { from, to, promotion });
  if (res.outcome === "illegal") {
    renderBoard();
    return;
  }

  if (res.outcome === "wrong") {
    playSound("wrong");
    feedbackMarker = { square: to, type: "bad" };
    boardEl.classList.remove("is-shake");
    void boardEl.offsetWidth;
    boardEl.classList.add("is-shake");
    setBanner({
      state: "wrong",
      subtitle: `${res.attemptedMove.san} is not the best move`,
      feedback: "Not quite — try again or click Hint if you're stuck."
    });
    renderBoard();
    await recordFailurePenaltyIfNeeded();
    if (session !== activeSession) return;
    renderSidebar();
    scheduleTimer(() => {
      if (session === activeSession && feedbackMarker?.square === to && feedbackMarker?.type === "bad") {
        feedbackMarker = null;
        renderBoard();
      }
    }, 750);
    return;
  }

  // Correct move!
  feedbackMarker = { square: to, type: "good" };
  if (res.outcome === "solved") {
    playSound("solved");
    replayStates = buildReplayStatesFromPlayed(activeSession);
    replayStep = replayStates.length - 1;
    setBanner({
      state: "solved",
      title: "Puzzle Solved!",
      subtitle: `${activeSession.puzzle.title} · Great calculation`,
      feedback: activeSession.attempts === 0 && activeSession.hintsUsed === 0
        ? "Clean solve on the first attempt!"
        : "Solved! Review the full tactical line or jump to the next puzzle."
    });
    await recordSolveOutcome();
    if (session !== activeSession) return;
    renderBoard();
    renderSidebar();
    return;
  }

  // Correct, opponent replies after 380ms
  playSound(res.playedMove.captured ? "capture" : "good");
  setBanner({
    state: "correct",
    subtitle: `${res.playedMove.san} is best!`,
    feedback: "Keep going — watch the opponent's response…"
  });
  animatingReply = true;
  renderBoard();
  renderSidebar();

  scheduleTimer(async () => {
    if (session !== activeSession) return;
    const replyRes = applyOpponentReply(activeSession);
    animatingReply = false;
    feedbackMarker = null;
    if (replyRes.replyMove) {
      playSound(replyRes.replyMove.captured ? "capture" : "move");
    }
    if (replyRes.solved) {
      playSound("solved");
      replayStates = buildReplayStatesFromPlayed(activeSession);
      replayStep = replayStates.length - 1;
      await recordSolveOutcome();
      if (session !== activeSession) return;
      setBanner({
        state: "solved",
        title: "Puzzle Solved!",
        subtitle: activeSession.puzzle.title,
        feedback: "Line complete!"
      });
    } else {
      const solver = getSolverColor(activeSession);
      setBanner({
        state: "playing",
        title: solver === "w" ? "White to Move" : "Black to Move",
        subtitle: "Find the follow-up move",
        feedback: "Keep pressing your advantage."
      });
    }
    renderBoard();
    renderSidebar();
  }, 380);
}

function loadPuzzleAtIndex(index) {
  clearPendingTimers();
  removeDragGhost();
  dismissPromotionModal();
  animatingReply = false;
  selectedSquare = "";
  hintState = null;
  feedbackMarker = null;
  themesRevealed = false;
  solutionRevealed = false;
  ratingSettledForPuzzle = false;
  lastDelta = null;
  replayStates = [];
  replayStep = 0;

  currentIndex = Math.max(0, Math.min(dailySet.puzzles.length - 1, index));
  const puzzle = dailySet.puzzles[currentIndex];
  if (!puzzle) {
    waitingForSlot = currentIndex;
    session = null;
    $("#puzzle-page-title").textContent = `Puzzle ${currentIndex + 1} of ${dailySet.puzzles.length}`;
    setBanner({
      state: "playing",
      title: `Forging Puzzle #${currentIndex + 1}…`,
      subtitle: "Aftermove Stockfish 19",
      feedback: "Generating a unique-solution tactic from scratch…"
    });
    renderBoard();
    renderSidebar();
    return;
  }

  waitingForSlot = null;
  session = createPuzzleSession(puzzle);
  const solver = getSolverColor(session);
  boardFlipped = solver === "b";
  $("#puzzle-flip-board").setAttribute("aria-pressed", String(boardFlipped));
  $("#puzzle-page-title").textContent = `Puzzle ${currentIndex + 1} of ${dailySet.puzzles.length}`;

  if (puzzle.hasSetupMove) {
    setBanner({
      state: "playing",
      title: solver === "w" ? "White to Move" : "Black to Move",
      subtitle: puzzle.title,
      feedback: "Watch the opponent's move…"
    });
    renderBoard();
    renderSidebar();

    scheduleTimer(() => {
      const setupPlayed = applySetupMove(session);
      if (setupPlayed) {
        playSound(setupPlayed.captured ? "capture" : "move");
      }
      setBanner({
        state: "playing",
        title: solver === "w" ? "White to Move" : "Black to Move",
        subtitle: puzzle.title,
        feedback: `Opponent played ${setupPlayed?.san || ""}. Your move!`
      });
      renderBoard();
      renderSidebar();
    }, 380);
  } else {
    setBanner({
      state: "playing",
      title: solver === "w" ? "White to Move" : "Black to Move",
      subtitle: puzzle.title,
      feedback: "Find the best tactical continuation."
    });
    renderBoard();
    renderSidebar();
  }
}

async function revealSolution() {
  if (!session || animatingReply || session.status !== "playing") return;
  const activeSession = session;
  await recordFailurePenaltyIfNeeded();
  if (session !== activeSession) return;
  solutionRevealed = true;
  selectedSquare = "";
  hintState = null;
  feedbackMarker = null;
  replayStates = buildReplayStates(activeSession.puzzle);
  const full = new Chess(activeSession.puzzle.fen);
  for (const uci of activeSession.puzzle.moves) {
    const promo = uci[4]?.toLowerCase();
    try {
      const m = full.move(promo ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo } : { from: uci.slice(0, 2), to: uci.slice(2, 4) });
      if (!m) break;
    } catch {
      break;
    }
  }
  activeSession.chess = full;
  activeSession.status = "solved";
  replayStep = Math.max(0, replayStates.length - 1);
  setBanner({
    state: "solved",
    title: "Solution Revealed",
    subtitle: activeSession.puzzle.title,
    feedback: "Use ◀ and ▶ below the board to step through every move of the winning line."
  });
  renderBoard();
  renderSidebar();
}

function triggerHint() {
  if (!session || session.status !== "playing" || animatingReply || solutionRevealed) return;
  const nextLevel = hintState?.from ? 2 : 1;
  const hint = getProgressiveHint(session, nextLevel);
  if (!hint) return;
  session.hintsUsed = Math.max(session.hintsUsed, nextLevel);
  hintState = hint;
  if (hint.level === 1) {
    selectedSquare = hint.from;
    setBanner({
      state: "playing",
      feedback: "Hint 1: Look at moves for the highlighted piece. Click Hint again for the exact move."
    });
  } else {
    setBanner({
      state: "playing",
      feedback: `Hint 2: Move from ${hint.from} to ${hint.to}.`
    });
  }
  renderBoard();
}

function buildPuzzlePgn(puzzle) {
  const c = new Chess(puzzle.fen);
  c.header("Event", puzzle.title || "Tactical Puzzle");
  c.header("Site", "Aftermove Daily Puzzles");
  c.header("SetUp", "1");
  c.header("FEN", puzzle.fen);
  c.header("Result", "*");
  for (const uci of puzzle.moves) {
    const promo = uci[4]?.toLowerCase();
    try {
      const m = c.move(promo ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: promo } : { from: uci.slice(0, 2), to: uci.slice(2, 4) });
      if (!m) break;
    } catch {
      break;
    }
  }
  return c.pgn({ maxWidth: 80 });
}

// Pointer drag-and-drop & click-to-move wiring
function removeDragGhost() {
  if (dragState?.ghost) {
    dragState.ghost.remove();
  }
  if (dragState?.originBtn) {
    dragState.originBtn.classList.remove("is-dragging");
  }
  dragState = null;
}

boardEl.addEventListener("pointerdown", (e) => {
  if (!session || session.status !== "playing" || animatingReply || solutionRevealed) return;
  if (e.button !== 0) return;
  const sqBtn = e.target.closest(".square[data-square]");
  if (!sqBtn) return;
  const square = sqBtn.dataset.square;
  const piece = session.chess.get(square);
  const solver = getSolverColor(session);

  // If clicking a legal target of an already-selected square, handle on pointerup/click
  const currentLegal = legalDestinationsFrom(session.chess, selectedSquare);
  if (currentLegal.has(square)) {
    handlePlayerMove(selectedSquare, square);
    return;
  }

  if (!piece || piece.color !== solver) {
    if (selectedSquare) {
      selectedSquare = "";
      renderBoard();
    }
    return;
  }

  const rect = sqBtn.getBoundingClientRect();
  dragState = {
    from: square,
    originBtn: sqBtn,
    startX: e.clientX,
    startY: e.clientY,
    dragging: false,
    piece,
    size: rect.width,
    ghost: null
  };
  e.preventDefault();
});

window.addEventListener("pointermove", (e) => {
  if (!dragState) return;
  const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
  if (!dragState.dragging && dist >= 6) {
    dragState.dragging = true;
    selectedSquare = dragState.from;
    renderBoard();
    const newOrigin = boardEl.querySelector(`.square[data-square="${dragState.from}"]`);
    if (newOrigin) {
      dragState.originBtn = newOrigin;
      newOrigin.classList.add("is-dragging");
    }
    const ghost = document.createElement("div");
    ghost.className = "drag-ghost";
    ghost.style.width = `${dragState.size * 0.9}px`;
    ghost.style.height = `${dragState.size * 0.9}px`;
    const activeTheme = PIECE_THEMES[currentPieceTheme] || PIECE_THEMES.modern;
    if (activeTheme.isGlyph) {
      ghost.classList.add("theme-classic", dragState.piece.color === "w" ? "piece-white" : "piece-black");
      ghost.textContent = pieceGlyph[dragState.piece.color + dragState.piece.type] || "";
    } else {
      ghost.innerHTML = activeTheme[dragState.piece.color + dragState.piece.type] || "";
    }
    document.body.append(ghost);
    dragState.ghost = ghost;
  }
  if (dragState.ghost) {
    dragState.ghost.style.left = `${e.clientX}px`;
    dragState.ghost.style.top = `${e.clientY}px`;
  }
});

window.addEventListener("pointerup", (e) => {
  if (!dragState) return;
  const st = dragState;
  removeDragGhost();

  if (!st.dragging) {
    selectedSquare = selectedSquare === st.from ? "" : st.from;
    renderBoard();
    return;
  }

  // Find target square under pointer
  const elements = document.elementsFromPoint(e.clientX, e.clientY);
  const targetSqEl = elements.find((el) => el.classList?.contains("square") && el.dataset.square);
  const to = targetSqEl?.dataset.square;
  if (to && to !== st.from && legalDestinationsFrom(session.chess, st.from).has(to)) {
    handlePlayerMove(st.from, to);
  } else {
    renderBoard();
  }
});

window.addEventListener("pointercancel", removeDragGhost);
window.addEventListener("blur", removeDragGhost);

function loadBlunderAtIndex(index) {
  clearPendingTimers();
  removeDragGhost();
  dismissPromotionModal();
  animatingReply = false;
  selectedSquare = "";
  hintState = null;
  feedbackMarker = null;
  themesRevealed = false;
  solutionRevealed = false;
  ratingSettledForPuzzle = false;
  lastDelta = null;
  replayStates = [];
  replayStep = 0;

  if (!blunderDeck.length) {
    blunderIndex = 0;
    session = null;
    $("#puzzle-page-title").textContent = "My Blunders";
    setBanner({
      state: "playing",
      title: "No Blunders Saved",
      subtitle: "Review a finished game first",
      feedback: "Analyze any game in Game Review to populate your personal mistake trainer."
    });
    renderBoard();
    renderSidebar();
    return;
  }

  blunderIndex = Math.max(0, Math.min(blunderDeck.length - 1, index));
  const puzzle = blunderDeck[blunderIndex];
  session = createPuzzleSession(puzzle);
  const solver = getSolverColor(session);
  boardFlipped = solver === "b";
  $("#puzzle-flip-board").setAttribute("aria-pressed", String(boardFlipped));
  $("#puzzle-page-title").textContent = `Blunder ${blunderIndex + 1} of ${blunderDeck.length}`;
  const playedNote = puzzle.playedSan
    ? `In your game you played ${puzzle.playedSan} — find the stronger move!`
    : "Find the move you missed in your game!";

  if (puzzle.hasSetupMove) {
    setBanner({
      state: "playing",
      title: solver === "w" ? "White to Move" : "Black to Move",
      subtitle: puzzle.title,
      feedback: "Watch your opponent's move…"
    });
    renderBoard();
    renderSidebar();

    scheduleTimer(() => {
      const setupPlayed = applySetupMove(session);
      if (setupPlayed) playSound(setupPlayed.captured ? "capture" : "move");
      setBanner({
        state: "playing",
        title: solver === "w" ? "White to Move" : "Black to Move",
        subtitle: puzzle.title,
        feedback: playedNote
      });
      renderBoard();
      renderSidebar();
    }, 380);
  } else {
    setBanner({
      state: "playing",
      title: solver === "w" ? "White to Move" : "Black to Move",
      subtitle: puzzle.title,
      feedback: playedNote
    });
    renderBoard();
    renderSidebar();
  }
}

function switchMode(mode) {
  if (mode !== "daily" && mode !== "blunders") return;
  activeMode = mode;
  if (activeMode === "blunders") {
    const firstUnsolved = blunderDeck.findIndex((p) => !p.solved);
    loadBlunderAtIndex(firstUnsolved >= 0 ? firstUnsolved : 0);
  } else {
    loadPuzzleAtIndex(currentIndex);
  }
}

$("#mode-daily-btn")?.addEventListener("click", () => switchMode("daily"));
$("#mode-blunders-btn")?.addEventListener("click", () => switchMode("blunders"));
$("#blunder-clear-solved-btn")?.addEventListener("click", async () => {
  blunderDeck = blunderDeck.filter((p) => !p.solved);
  await saveBlunderDeck(blunderDeck);
  if (activeMode === "blunders") {
    loadBlunderAtIndex(0);
  } else {
    renderSidebar();
  }
});

$("#puzzle-hint-btn").addEventListener("click", triggerHint);
$("#puzzle-retry-btn").addEventListener("click", () => {
  if (activeMode === "blunders") loadBlunderAtIndex(blunderIndex);
  else loadPuzzleAtIndex(currentIndex);
});
$("#puzzle-solution-btn").addEventListener("click", revealSolution);
$("#puzzle-next-btn").addEventListener("click", () => {
  if (activeMode === "blunders") {
    if (!blunderDeck.length) return;
    const nextUnsolved = blunderDeck.findIndex((p, i) => i > blunderIndex && !p.solved);
    if (nextUnsolved >= 0) loadBlunderAtIndex(nextUnsolved);
    else if (blunderIndex < blunderDeck.length - 1) loadBlunderAtIndex(blunderIndex + 1);
    else {
      const firstUnsolved = blunderDeck.findIndex((p) => !p.solved);
      loadBlunderAtIndex(firstUnsolved >= 0 ? firstUnsolved : 0);
    }
    return;
  }
  const summary = summarizeDailyState(dailySet);
  const nextUnsolved = summary.slots.find((s) => s.ready && s.index > currentIndex && (s.status === "unsolved" || s.status === "failed"));
  if (nextUnsolved) {
    loadPuzzleAtIndex(nextUnsolved.index);
  } else if (currentIndex < dailySet.puzzles.length - 1) {
    loadPuzzleAtIndex(currentIndex + 1);
  } else {
    loadPuzzleAtIndex(summary.nextUnsolvedIndex);
  }
});
$("#toggle-theme-btn").addEventListener("click", () => {
  themesRevealed = !themesRevealed;
  renderSidebar();
});
$("#puzzle-flip-board").addEventListener("click", () => {
  boardFlipped = !boardFlipped;
  $("#puzzle-flip-board").setAttribute("aria-pressed", String(boardFlipped));
  renderBoard();
});
$("#puzzle-prev-step").addEventListener("click", () => {
  if (session?.status === "solved" && replayStep > 0) {
    replayStep -= 1;
    renderBoard();
  }
});
$("#puzzle-next-step").addEventListener("click", () => {
  if (session?.status === "solved" && replayStep < replayStates.length - 1) {
    replayStep += 1;
    renderBoard();
  }
});
$("#puzzle-analyze-btn").addEventListener("click", async () => {
  if (!session?.puzzle) return;
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    const state = await chrome.storage.local.get(["recording"]).catch(() => ({}));
    if (state.recording) {
      setBanner({
        state: "wrong",
        feedback: "Game Review is locked while a live Chess.com game is being recorded."
      });
      return;
    }
    const reviewPgn = buildPuzzlePgn(session.puzzle);
    await chrome.storage.local.set({ reviewPgn });
    window.location.href = chrome.runtime.getURL("review.html");
  }
});
pieceSelect?.addEventListener("change", async (e) => {
  currentPieceTheme = e.currentTarget.value;
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    await chrome.storage.local.set({ boardPieceTheme: currentPieceTheme }).catch(() => {});
  }
  renderBoard();
});
colorSelect?.addEventListener("change", async (e) => {
  currentBoardTheme = e.currentTarget.value;
  applyBoardTheme(currentBoardTheme);
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    await chrome.storage.local.set({ boardColorTheme: currentBoardTheme }).catch(() => {});
  }
});
$("#puzzle-move-sounds")?.addEventListener("change", async (e) => {
  moveSoundsEnabled = e.currentTarget.checked;
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    await chrome.storage.local.set({ moveSounds: moveSoundsEnabled }).catch(() => {});
  }
});

document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLElement && e.target.matches("input, textarea, select")) return;
  if (e.key.toLowerCase() === "h") {
    e.preventDefault();
    triggerHint();
  } else if (e.key === "ArrowLeft" && session?.status === "solved" && replayStep > 0) {
    e.preventDefault();
    replayStep -= 1;
    renderBoard();
  } else if (e.key === "ArrowRight" && session?.status === "solved" && replayStep < replayStates.length - 1) {
    e.preventDefault();
    replayStep += 1;
    renderBoard();
  } else if (e.key === "Enter" && !$("#puzzle-next-btn").hidden) {
    e.preventDefault();
    $("#puzzle-next-btn").click();
  }
});

window.addEventListener("pagehide", () => {
  forgeAborted = true;
  for (const engine of forgeEngines) engine.stop();
  forgeEngines = [];
});

async function startDailyForge(priorityIndex = 0) {
  if (!dailySet?.puzzles?.some((p) => !p)) return;
  forgingActive = true;
  forgeAborted = false;
  renderSidebar();

  const workerUrl = typeof chrome !== "undefined" && chrome.runtime?.getURL
    ? chrome.runtime.getURL("vendor/stockfish/stockfish-19-lite-single.js")
    : "vendor/stockfish/stockfish-19-lite-single.js";
  const workerCount = typeof navigator !== "undefined" && navigator.hardwareConcurrency && navigator.hardwareConcurrency < 2 ? 1 : 2;
  forgeEngines = Array.from({ length: workerCount }, () => createStockfishWorkerEngine(workerUrl));

  try {
    await Promise.all(forgeEngines.map((engine) => engine.start()));
    await forgeDailySet(forgeEngines, dailySet.date, {
      existingPuzzles: dailySet.puzzles,
      priorityIndex,
      shouldCancel: () => forgeAborted,
      onPuzzleForged: async (slotIdx, _puzzle, allPuzzles) => {
        if (forgeAborted) return;
        dailySet.puzzles = [...allPuzzles];
        await saveDailyProgress(dailySet.date, dailySet.puzzles, dailySet.progress, dailySet.profile);
        if (activeMode === "daily" && (waitingForSlot === slotIdx || (currentIndex === slotIdx && !session))) {
          waitingForSlot = null;
          loadPuzzleAtIndex(slotIdx);
        } else {
          renderSidebar();
        }
      }
    });
  } catch (error) {
    if (!forgeAborted && activeMode === "daily" && !session) {
      setBanner({
        state: "wrong",
        title: "Stockfish engine unavailable",
        subtitle: "Local forge failed",
        feedback: `Stockfish engine could not start. Run npm run setup:engine && npm run build and reload the extension. (${error.message})`
      });
    }
  } finally {
    for (const engine of forgeEngines) engine.stop();
    forgeEngines = [];
    forgingActive = false;
    renderSidebar();
  }
}

async function init() {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    const prefs = await chrome.storage.local
      .get(["boardPieceTheme", "boardColorTheme", "moveSounds", "supabaseSession"])
      .catch(() => ({}));
    currentPieceTheme = prefs.boardPieceTheme || "modern";
    currentBoardTheme = prefs.boardColorTheme || "sage";
    moveSoundsEnabled = prefs.moveSounds !== false;
    const navAcc = $("#nav-account-tab");
    if (navAcc) navAcc.textContent = prefs.supabaseSession?.user ? "Profile" : "Account";

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes.supabaseSession && navAcc) {
        navAcc.textContent = changes.supabaseSession.newValue?.user ? "Profile" : "Account";
      }
    });
  }
  if (pieceSelect) pieceSelect.value = currentPieceTheme;
  if (colorSelect) colorSelect.value = currentBoardTheme;
  $("#puzzle-move-sounds").checked = moveSoundsEnabled;
  applyBoardTheme(currentBoardTheme);

  const [cachedDaily, savedBlunders] = await Promise.all([
    loadCachedDailySet(),
    loadBlunderDeck()
  ]);
  dailySet = cachedDaily;
  blunderDeck = savedBlunders;

  const params = new URLSearchParams(location.search);
  const summary = summarizeDailyState(dailySet);
  const requested = Number(params.get("puzzle"));
  const startIndex = requested >= 1 && requested <= dailySet.puzzles.length
    ? requested - 1
    : summary.nextUnsolvedIndex;

  if (params.get("mode") === "blunders") {
    activeMode = "blunders";
    const firstUnsolved = blunderDeck.findIndex((p) => !p.solved);
    loadBlunderAtIndex(firstUnsolved >= 0 ? firstUnsolved : 0);
  } else {
    activeMode = "daily";
    loadPuzzleAtIndex(startIndex);
  }

  if (summary.forgedCount < summary.total) {
    startDailyForge(startIndex).catch(() => {});
  }
}

init().catch((err) => {
  setBanner({
    state: "wrong",
    title: "Could not load puzzles",
    subtitle: "Storage or initialization error",
    feedback: err.message
  });
});
