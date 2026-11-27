import { isChessGameUrl, shouldStopRecordingForTab } from "./src/recording-guard.js";

async function clearStaleRecording(reason, state, { openPending = true } = {}) {
  if (state?.recordingTabId != null && reason !== "tab_closed") {
    try {
      await chrome.tabs.sendMessage(state.recordingTabId, { type: "STOP_RECORDING" });
    } catch {
      // Tab may already be gone or running a non-game page
    }
  }
  await chrome.storage.local.set({
    recording: false,
    recordingTabId: null,
    lastRecordingStoppedAt: Date.now(),
    lastRecordingStopReason: reason,
    ...(state?.pendingReviewPgn ? { reviewPgn: state.pendingReviewPgn } : {})
  });
  if (state?.pendingReviewPgn) {
    await chrome.storage.local.remove(["pendingReviewPgn", "pendingReviewFileName"]);
    if (openPending) {
      await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
    }
  } else {
    await chrome.storage.local.remove(["pendingReviewFileName"]);
  }
}

async function validateActiveRecording({ openPending = false } = {}) {
  const state = await chrome.storage.local.get(["recording", "recordingTabId", "pendingReviewPgn"]);
  if (!state.recording) {
    return { ok: true, recording: false, cleared: false };
  }
  if (state.recordingTabId == null) {
    await clearStaleRecording("tab_lost", state, { openPending });
    return { ok: true, recording: false, cleared: true, reason: "tab_lost" };
  }

  let tab = null;
  try {
    tab = await chrome.tabs.get(state.recordingTabId);
  } catch {
    await clearStaleRecording("tab_closed", state, { openPending });
    return { ok: true, recording: false, cleared: true, reason: "tab_closed" };
  }

  const initialVerdict = shouldStopRecordingForTab({ tab, pingOk: null });
  if (initialVerdict.stop) {
    await clearStaleRecording(initialVerdict.reason, state, { openPending });
    return { ok: true, recording: false, cleared: true, reason: initialVerdict.reason };
  }

  let pingOk = null;
  if (tab.status === "complete") {
    try {
      const res = await chrome.tabs.sendMessage(state.recordingTabId, { type: "PING_RECORDING" });
      pingOk = Boolean(res?.ok);
    } catch {
      pingOk = false;
    }
  }

  const finalVerdict = shouldStopRecordingForTab({ tab, pingOk });
  if (finalVerdict.stop) {
    await clearStaleRecording(finalVerdict.reason, state, { openPending });
    return { ok: true, recording: false, cleared: true, reason: finalVerdict.reason };
  }

  return { ok: true, recording: true, cleared: false };
}

chrome.tabs.onRemoved.addListener((removedTabId) => {
  chrome.storage.local.get(["recording", "recordingTabId", "pendingReviewPgn"]).then(async (state) => {
    if (state.recording && (state.recordingTabId == null || state.recordingTabId === removedTabId)) {
      await clearStaleRecording("tab_closed", state, { openPending: true });
    }
  }).catch((error) => console.error("Failed to handle closed recording tab.", error));
});

const SUPABASE_CONFIRM_PREFIX = "https://eldbtxwyceciazaofqxi.supabase.co/functions/v1/auth-confirm";

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const candidateUrl = changeInfo.url || (changeInfo.status === "complete" ? tab?.url : "");
  if (candidateUrl && candidateUrl.startsWith(SUPABASE_CONFIRM_PREFIX)) {
    try {
      const parsed = new URL(candidateUrl);
      const search = parsed.search || "?verified=1";
      const hash = parsed.hash || "";
      chrome.tabs.update(tabId, { url: chrome.runtime.getURL(`auth.html${search}${hash}`) }).catch(() => {});
      return;
    } catch {
      // Ignore malformed URL
    }
  }

  chrome.storage.local.get(["recording", "recordingTabId", "pendingReviewPgn"]).then(async (state) => {
    if (!state.recording || state.recordingTabId !== tabId) return;
    if (changeInfo.url && !isChessGameUrl(changeInfo.url)) {
      await clearStaleRecording("navigated_away", state, { openPending: true });
      return;
    }
    if (changeInfo.status === "complete") {
      await validateActiveRecording({ openPending: true });
    }
  }).catch((error) => console.error("Failed to validate updated recording tab.", error));
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(["recording", "recordingTabId", "pendingReviewPgn"]).then(async (state) => {
    if (state.recording) {
      await clearStaleRecording("browser_restarted", state, { openPending: false });
    }
  }).catch((error) => console.error("Failed to clear stale recording on startup.", error));
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "VALIDATE_RECORDING") {
    validateActiveRecording({ openPending: false })
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "STOP_RECORDING") {
    chrome.storage.local.get(["recording", "recordingTabId", "pendingReviewPgn"]).then(async (state) => {
      if (!state.recording) {
        sendResponse({ ok: false, error: "There is no recording to stop." });
        return;
      }
      if (state.recordingTabId != null) {
        try {
          await chrome.tabs.sendMessage(state.recordingTabId, { type: "STOP_RECORDING" });
        } catch (error) {
          if (!/Receiving end|No tab with id/i.test(error.message)) throw error;
        }
      }
      await chrome.storage.local.set({
        recording: false,
        recordingTabId: null,
        lastRecordingStoppedAt: Date.now(),
        lastRecordingStopReason: null,
        ...(state.pendingReviewPgn ? { reviewPgn: state.pendingReviewPgn } : {})
      });
      if (state.pendingReviewPgn) {
        await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
        await chrome.storage.local.remove(["pendingReviewPgn", "pendingReviewFileName"]);
        sendResponse({ ok: true, openedReview: true });
        return;
      }
      await chrome.storage.local.remove(["pendingReviewFileName"]);
      sendResponse({ ok: true, openedReview: false });
    }).catch((error) => {
      console.error("Could not stop the recording.", error);
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  if (message?.type === "OPEN_REVIEW" && typeof message.pgn === "string") {
    chrome.storage.local.set({
      reviewPgn: message.pgn,
      recording: false,
      recordingTabId: null,
      lastRecordedAt: Date.now()
    })
      .then(() => chrome.tabs.create({ url: chrome.runtime.getURL("review.html") }))
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "COMPLETE_RECORDING") {
    chrome.storage.local.get(["recording", "recordingTabId"]).then(async (state) => {
      if (!state.recording || state.recordingTabId == null) throw new Error("There is no active recording to finish.");
      const captured = await chrome.tabs.sendMessage(state.recordingTabId, { type: "EXPORT_CAPTURED_PGN" });
      if (!captured?.ok) throw new Error(captured?.error || "Could not read the captured moves.");
      await chrome.storage.local.set({ reviewPgn: captured.pgn, recording: false, recordingTabId: null, lastRecordedAt: Date.now() });
      await chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
      sendResponse({ ok: true });
    }).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "GAME_CAPTURED" && typeof message.pgn === "string") {
    chrome.storage.local.get(["recording", "recordingTabId"]).then((state) => {
      if (!state.recording || (state.recordingTabId != null && sender.tab?.id != null && state.recordingTabId !== sender.tab?.id)) {
        sendResponse({ ok: false, error: "No matching recorded game is active." });
        return;
      }
      return chrome.storage.local.set({
        reviewPgn: message.pgn,
        recording: false,
        recordingTabId: null,
        lastRecordedAt: Date.now()
      }).then(() => {
        if (message.autoOpen) {
          return chrome.tabs.create({ url: chrome.runtime.getURL("review.html") });
        }
      }).then(() => sendResponse({ ok: true }));
    }).catch((error) => {
      console.error("Could not process the captured game.", error);
      sendResponse({ ok: false, error: error.message });
    });
    return true;
  }

  if (message?.type === "CHECK_RECORDING") {
    chrome.storage.local.get(["recording", "recordingTabId"]).then((state) => {
      sendResponse({
        recording: Boolean(state.recording),
        sameTab: Boolean(state.recording && state.recordingTabId === sender.tab?.id),
        tabId: sender.tab?.id
      });
    }).catch((error) => sendResponse({ error: error.message }));
    return true;
  }
});
