/**
 * Returns true if the URL points to a supported Chess.com game/play page.
 * @param {string} url
 * @returns {boolean}
 */
export function isChessGameUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return ["chess.com", "www.chess.com"].includes(parsed.hostname)
      && /^\/(game|live|play)(\/|$)/.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Determines whether an active recording should be automatically stopped
 * based on the recorded tab's state and optional content script ping result.
 * @param {{ tab: chrome.tabs.Tab | null | undefined, pingOk?: boolean | null }} params
 * @returns {{ stop: boolean, reason?: "tab_closed" | "navigated_away" | "tab_lost" }}
 */
export function shouldStopRecordingForTab({ tab, pingOk = null }) {
  if (!tab) {
    return { stop: true, reason: "tab_closed" };
  }
  if (tab.url && !isChessGameUrl(tab.url)) {
    return { stop: true, reason: "navigated_away" };
  }
  if (tab.status === "loading" && (!tab.url || isChessGameUrl(tab.url))) {
    return { stop: false };
  }
  if (!tab.url && tab.status === "complete" && pingOk !== true) {
    return { stop: true, reason: "tab_lost" };
  }
  if (tab.status === "complete" && pingOk === false) {
    return { stop: true, reason: "tab_lost" };
  }
  return { stop: false };
}
