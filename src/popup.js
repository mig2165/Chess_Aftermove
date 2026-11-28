import { isChessGameUrl } from "./recording-guard.js";
import { getLocalDateKey } from "./puzzle-engine.js";
import { loadCachedDailySet, summarizeDailyState } from "./puzzle-daily.js";

const $ = (selector) => document.querySelector(selector);
const recordButton = $("#record-button");
const openLastReviewButton = $("#open-last-review-button");
const stopRecordingButton = $("#stop-recording-button");
const finishRecordingButton = $("#finish-recording-button");
const recordState = $("#record-state");
const recordError = $("#record-error");
const lookupStatus = $("#lookup-status");
const importStatus = $("#import-status");
const pgnFile = $("#pgn-file");
const pgnDropzone = $("#pgn-dropzone");
const popupPuzzleMeta = $("#popup-puzzle-meta");
const popupPuzzleSlots = $("#popup-puzzle-slots");
const openPuzzlesButton = $("#open-puzzles-button");

if (new URLSearchParams(location.search).get("fullPage") === "1") {
  document.documentElement.classList.add("full-page");
}

async function openPuzzlesPage(puzzleNumber = null) {
  const path = puzzleNumber ? `puzzles.html?puzzle=${puzzleNumber}` : "puzzles.html";
  await chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  window.close();
}

function renderPopupPuzzles(dailySet) {
  if (!popupPuzzleMeta || !popupPuzzleSlots || !openPuzzlesButton) return;
  const summary = summarizeDailyState(dailySet);
  if (summary.forgedCount === 0) {
    popupPuzzleMeta.textContent = `0 / ${summary.total} ready · 🔥 ${summary.streak}d · ELO ${summary.rating}`;
  } else {
    popupPuzzleMeta.textContent = `${summary.solvedCount} / ${summary.total} solved · 🔥 ${summary.streak}d · ELO ${summary.rating}`;
  }

  popupPuzzleSlots.innerHTML = "";
  for (const slot of summary.slots) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "popup-slot-pill";
    if (!slot.ready) button.classList.add("is-forging");
    else if (slot.status === "solved") button.classList.add("is-solved");
    else if (slot.status === "assisted") button.classList.add("is-assisted");
    else if (slot.status === "failed") button.classList.add("is-failed");
    button.textContent = String(slot.index + 1);
    const labelStatus = slot.ready ? slot.status : "ready to forge with Stockfish";
    button.title = `Puzzle #${slot.index + 1} — ${labelStatus}`;
    button.setAttribute("aria-label", `Open daily puzzle ${slot.index + 1}, ${labelStatus}`);
    button.addEventListener("click", () => {
      openPuzzlesPage(slot.index + 1).catch(() => {});
    });
    popupPuzzleSlots.appendChild(button);
  }

  if (summary.solvedCount >= summary.total) {
    openPuzzlesButton.textContent = `Review today’s ${summary.total}/${summary.total} puzzles →`;
  } else if (summary.solvedCount > 0) {
    openPuzzlesButton.textContent = `Continue puzzle #${summary.nextUnsolvedIndex + 1} →`;
  } else if (summary.forgedCount === 0) {
    openPuzzlesButton.textContent = `Forge & solve today’s ${summary.total} puzzles →`;
  } else {
    openPuzzlesButton.textContent = `Solve today’s ${summary.total} puzzles →`;
  }
}

async function loadPopupPuzzles() {
  const dailySet = await loadCachedDailySet(getLocalDateKey());
  renderPopupPuzzles(dailySet);
}

async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function stopReasonMessage(reason) {
  if (reason === "tab_closed") return "Previous recording stopped because its Chess.com tab was closed.";
  if (reason === "navigated_away") return "Previous recording stopped because the tab left the game.";
  if (reason === "browser_restarted") return "Previous recording cleared after browser restart.";
  return "Previous recording stopped because its tab was lost.";
}

async function loadState() {
  await chrome.runtime.sendMessage({ type: "VALIDATE_RECORDING" }).catch(() => {});
  const state = await chrome.storage.local.get([
    "recording",
    "recordingTabId",
    "lastRecordingStopReason",
    "lastRecordingStoppedAt",
    "reviewPgn",
    "aiEnabled",
    "aiModel",
    "aiKey",
    "aiProvider",
    "username",
    "detectedUsername"
  ]);
  const tab = await currentTab();
  const recordingHere = state.recording && tab?.id === state.recordingTabId;
  const recentStopNotice = !state.recording
    && state.lastRecordingStopReason
    && (Date.now() - (state.lastRecordingStoppedAt || 0)) < 300000;
  if (recentStopNotice) {
    recordState.textContent = stopReasonMessage(state.lastRecordingStopReason);
    chrome.storage.local.remove("lastRecordingStopReason").catch(() => {});
  } else {
    recordState.textContent = recordingHere
      ? "Recording silently. Reviews stay locked until the result."
      : state.recording
        ? "A game is being recorded in another tab."
        : "Ready when you are.";
  }
  recordButton.textContent = recordingHere ? "Check for game end" : state.recording ? "Recording locked" : "Record this game";
  recordButton.classList.toggle("is-recording", Boolean(recordingHere));
  recordButton.disabled = Boolean(state.recording && !recordingHere);
  if (openLastReviewButton) {
    openLastReviewButton.hidden = Boolean(state.recording || !state.reviewPgn);
  }
  stopRecordingButton.hidden = !state.recording;
  finishRecordingButton.hidden = !state.recording;
  stopRecordingButton.disabled = false;
  $("#lookup-form").querySelector("button").disabled = Boolean(state.recording);
  $("#pgn-button").disabled = Boolean(state.recording);
  pgnFile.disabled = false;
  if (state.recording) importStatus.textContent = "Finish the active recorded game before importing a PGN.";

  const preferredUser = state.username || state.detectedUsername;
  if (preferredUser && !$("#username").value) {
    $("#username").value = preferredUser;
  }

  const provider = state.aiProvider || "openai";
  $("#ai-enabled").checked = Boolean(state.aiEnabled);
  $("#ai-provider").value = provider;
  $("#ai-model").value = state.aiModel || (provider === "google" ? "gemini-2.0-flash" : "gpt-4o-mini");
  $("#ai-key").value = state.aiKey || "";

  loadPopupPuzzles().catch(() => {});
}

recordButton.addEventListener("click", async () => {
  recordError.hidden = true;
  try {
    await chrome.runtime.sendMessage({ type: "VALIDATE_RECORDING" }).catch(() => {});
    const tab = await currentTab();
    const state = await chrome.storage.local.get(["recording", "recordingTabId"]);
    if (state.recording && tab?.id === state.recordingTabId) {
      recordState.textContent = "Checking for game end…";
      const response = await chrome.tabs.sendMessage(tab.id, { type: "CHECK_GAME_END", autoOpen: true });
      if (!response?.ok) throw new Error(response?.error || "The game has not ended yet.");
      recordState.textContent = "Game ended! Opening review…";
      setTimeout(() => window.close(), 500);
      return;
    }
    if (state.recording) throw new Error("Another Chess.com game is being recorded. Finish it before starting a review.");
    if (!tab?.id || !isChessGameUrl(tab.url)) {
      throw new Error("Open a Chess.com game page first, then start recording before or during the game.");
    }
    const response = await chrome.tabs.sendMessage(tab.id, { type: "START_RECORDING", tabId: tab.id });
    if (!response?.ok) throw new Error("The recorder could not start on this page. Reload Chess.com and try again.");
    await loadState();
  } catch (error) {
    recordError.textContent = error.message.includes("Receiving end")
      ? "The Chess.com observer is not ready. Reload the game tab and try again."
      : error.message;
    recordError.hidden = false;
  }
});

openLastReviewButton?.addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
  window.close();
});

finishRecordingButton.addEventListener("click", async () => {
  $("#stop-recording-status").textContent = "Finalizing game review…";
  finishRecordingButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "COMPLETE_RECORDING" });
    if (!result?.ok) throw new Error(result?.error || "Could not complete the recording.");
    $("#stop-recording-status").textContent = "Opening your captured game…";
    setTimeout(() => window.close(), 500);
  } catch (error) {
    $("#stop-recording-status").textContent = error.message;
    finishRecordingButton.disabled = false;
  }
});

stopRecordingButton.addEventListener("click", async () => {
  const shouldStop = window.confirm("Stop this recording and discard its captured moves? This unlocks PGN review, so only continue if no live game is in progress.");
  if (!shouldStop) return;
  stopRecordingButton.disabled = true;
  $("#stop-recording-status").textContent = "Stopping the recording…";
  try {
    const result = await chrome.runtime.sendMessage({ type: "STOP_RECORDING" });
    if (!result?.ok) throw new Error(result?.error || "Could not stop the recording.");
    $("#stop-recording-status").textContent = result.openedReview
      ? "Recording stopped. Opening the PGN you selected."
      : "Recording stopped; its incomplete capture was discarded.";
    await loadState();
  } catch (error) {
    $("#stop-recording-status").textContent = error.message;
    stopRecordingButton.disabled = false;
  }
});

async function openReview(pgn) {
  const result = await chrome.runtime.sendMessage({ type: "OPEN_REVIEW", pgn });
  if (!result?.ok) throw new Error(result?.error || "Could not open the review.");
}

async function latestPublicGame(username) {
  const cleaned = username.trim().replace(/^@+/, "");
  if (!/^[a-zA-Z0-9_-]{2,25}$/.test(cleaned)) throw new Error("Enter a valid Chess.com username.");
  const user = encodeURIComponent(cleaned.toLowerCase());
  const archivesResponse = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`, {
    cache: "no-store",
    headers: { Accept: "application/json" }
  });
  if (!archivesResponse.ok) throw new Error(archivesResponse.status === 404 ? "That Chess.com player was not found." : `Chess.com returned ${archivesResponse.status}.`);
  const { archives = [] } = await archivesResponse.json();
  for (const archive of [...archives].reverse()) {
    const response = await fetch(archive, {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`Chess.com archive could not be read (${response.status}).`);
    const { games = [] } = await response.json();
    const latest = games
      .filter((game) => typeof game.pgn === "string" && game.pgn.trim())
      .sort((a, b) => (b.end_time || 0) - (a.end_time || 0))[0];
    if (latest) return latest.pgn;
  }
  throw new Error("No public game with a PGN was found for that player.");
}

$("#username").addEventListener("input", (event) => {
  const user = event.currentTarget.value.trim();
  if (user) chrome.storage.local.set({ username: user }).catch(() => {});
});

$("#username").addEventListener("change", (event) => {
  const user = event.currentTarget.value.trim();
  if (user) chrome.storage.local.set({ username: user }).catch(() => {});
});

$("#lookup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button");
  const user = $("#username").value.trim();
  if (user) {
    chrome.storage.local.set({ username: user }).catch(() => {});
  }
  lookupStatus.textContent = "Checking Chess.com archives…";
  submit.disabled = true;
  try {
    const pgn = await latestPublicGame(user);
    await openReview(pgn);
    lookupStatus.textContent = "Latest public game found. Opening its review.";
  } catch (error) {
    lookupStatus.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

$("#pgn-button").addEventListener("click", async () => {
  const pgn = $("#pgn-input").value.trim();
  if (!pgn) {
    importStatus.textContent = "Paste a finished game's PGN first.";
    return;
  }
  try {
    await openReview(pgn);
    importStatus.textContent = "PGN ready. Opening its review.";
  } catch (error) {
    importStatus.textContent = error.message;
  }
});

async function importPgnFile(file) {
  if (!file) return;
  importStatus.textContent = `Reading ${file.name}…`;
  try {
    const pgn = (await file.text()).trim();
    if (!pgn) throw new Error("That file is empty. Choose a PGN file with a completed game.");
    const state = await chrome.storage.local.get(["recording"]);
    if (state.recording) {
      $("#pgn-input").value = pgn;
      await chrome.storage.local.set({ pendingReviewPgn: pgn, pendingReviewFileName: file.name });
      importStatus.textContent = `${file.name} is queued. Stop the stale recording above to open it.`;
      return;
    }
    await openReview(pgn);
    importStatus.textContent = `${file.name} loaded. Opening its review.`;
  } catch (error) {
    importStatus.textContent = error.message;
  }
}

pgnFile.addEventListener("change", async () => {
  const file = pgnFile.files?.[0];
  try {
    await importPgnFile(file);
  } finally {
    pgnFile.value = "";
  }
});

if (pgnDropzone) {
  const prevent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  for (const evt of ["dragenter", "dragover"]) {
    pgnDropzone.addEventListener(evt, (e) => {
      prevent(e);
      pgnDropzone.classList.add("is-dragover");
    });
  }
  for (const evt of ["dragleave", "drop"]) {
    pgnDropzone.addEventListener(evt, (e) => {
      prevent(e);
      pgnDropzone.classList.remove("is-dragover");
    });
  }
  pgnDropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) importPgnFile(file);
  });
}

$("#ai-provider").addEventListener("change", (event) => {
  const isGoogle = event.currentTarget.value === "google";
  const modelInput = $("#ai-model");
  if (!modelInput.value || modelInput.value === "gpt-4o-mini" || modelInput.value === "gemini-2.0-flash") {
    modelInput.value = isGoogle ? "gemini-2.0-flash" : "gpt-4o-mini";
  }
});

$("#save-settings").addEventListener("click", async () => {
  const key = $("#ai-key").value.trim();
  const provider = $("#ai-provider").value;
  const defaultModel = provider === "google" ? "gemini-2.0-flash" : "gpt-4o-mini";
  await chrome.storage.local.set({
    aiEnabled: $("#ai-enabled").checked && Boolean(key),
    aiProvider: provider,
    aiModel: $("#ai-model").value.trim() || defaultModel,
    aiKey: key
  });
  $("#settings-status").textContent = key && $("#ai-enabled").checked
    ? "AI coach is enabled for completed-game questions."
    : "Settings saved. Tick Enable AI coaching and add an API key to use the AI coach.";
});

$("#ai-key").addEventListener("input", (event) => {
  const val = event.currentTarget.value.trim();
  if (val) {
    $("#ai-enabled").checked = true;
    const providerSelect = $("#ai-provider");
    const modelInput = $("#ai-model");
    if (val.startsWith("AIzaSy")) {
      providerSelect.value = "google";
      if (!modelInput.value || modelInput.value === "gpt-4o-mini") modelInput.value = "gemini-2.0-flash";
    } else if (val.startsWith("sk-")) {
      providerSelect.value = "openai";
      if (!modelInput.value || modelInput.value === "gemini-2.0-flash") modelInput.value = "gpt-4o-mini";
    }
  }
});

openPuzzlesButton?.addEventListener("click", () => {
  openPuzzlesPage().catch(() => {});
});

$("#open-auth-button")?.addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("auth.html") });
  window.close();
});

async function refreshPopupAuthButton() {
  const btn = $("#open-auth-button");
  if (!btn || typeof chrome === "undefined" || !chrome.storage?.local) return;
  const stored = await chrome.storage.local.get(["supabaseSession"]).catch(() => ({}));
  const user = stored.supabaseSession?.user;
  const label = user?.user_metadata?.chess_username || user?.email;
  btn.textContent = label ? `Profile: ${label} →` : "Account: Log in / Sign up →";
}
refreshPopupAuthButton().catch(() => {});

chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.dailyPuzzles || changes.puzzleProfile) {
    loadPopupPuzzles().catch(() => {});
  }
  if (changes.supabaseSession) {
    refreshPopupAuthButton().catch(() => {});
  }
});

loadState().catch((error) => {
  recordError.textContent = `Could not load extension settings: ${error.message}`;
  recordError.hidden = false;
});
