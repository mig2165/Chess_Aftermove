export const RATING_STORAGE_KEY = "ratingPromptState";
export const SNOOZE_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const MAX_LIFETIME_PROMPTS = 3;

export const DEFAULT_RATING_STATE = {
  milestones: 0,
  reviewCount: 0,
  puzzleSolvedCount: 0,
  promptShownCount: 0,
  lastPromptAt: 0,
  snoozeUntil: 0,
  dismissedPermanently: false,
  ratedAt: 0
};

export function getWebStoreReviewUrl(extensionId = "") {
  const cleanId = String(extensionId || "").trim();
  if (cleanId && /^[a-p]{32}$/.test(cleanId)) {
    return `https://chromewebstore.google.com/detail/${cleanId}/reviews`;
  }
  return "https://chromewebstore.google.com";
}

export function evaluateRatingPromptEligibility(state = {}, now = Date.now()) {
  const s = { ...DEFAULT_RATING_STATE, ...(state || {}) };
  if (s.dismissedPermanently || s.ratedAt > 0) return false;
  if (s.promptShownCount >= MAX_LIFETIME_PROMPTS) return false;
  if (s.snoozeUntil && now < s.snoozeUntil) return false;
  if (s.lastPromptAt && now - s.lastPromptAt < SNOOZE_DURATION_MS) return false;

  // First prompt: after 2nd completed game review OR 3+ solved puzzles
  if (s.promptShownCount === 0) {
    return s.reviewCount >= 2 || s.puzzleSolvedCount >= 3;
  }

  // Subsequent occasional prompt (after 7d snooze): require meaningful extra activity
  const requiredMilestones = s.promptShownCount === 1 ? 6 : 12;
  return s.milestones >= requiredMilestones;
}

export async function recordPositiveMilestone(
  kind = "review",
  {
    storage = typeof chrome !== "undefined" ? chrome.storage?.local : null,
    now = () => Date.now()
  } = {}
) {
  if (!storage) return { shouldPrompt: false, state: { ...DEFAULT_RATING_STATE } };

  const stored = await storage.get([RATING_STORAGE_KEY, "recording"]).catch(() => ({}));
  if (stored.recording) {
    return { shouldPrompt: false, state: { ...DEFAULT_RATING_STATE, ...(stored[RATING_STORAGE_KEY] || {}) } };
  }

  const current = { ...DEFAULT_RATING_STATE, ...(stored[RATING_STORAGE_KEY] || {}) };
  current.milestones += 1;
  if (kind === "review") current.reviewCount += 1;
  if (kind === "puzzle") current.puzzleSolvedCount += 1;

  const ts = now();
  const shouldPrompt = evaluateRatingPromptEligibility(current, ts);
  if (shouldPrompt) {
    current.promptShownCount += 1;
    current.lastPromptAt = ts;
    current.snoozeUntil = ts + SNOOZE_DURATION_MS;
  }

  await storage.set({ [RATING_STORAGE_KEY]: current }).catch(() => {});
  return { shouldPrompt, state: current };
}

export async function updateRatingPromptChoice(
  choice,
  {
    storage = typeof chrome !== "undefined" ? chrome.storage?.local : null,
    now = () => Date.now()
  } = {}
) {
  if (!storage) return;
  const stored = await storage.get([RATING_STORAGE_KEY]).catch(() => ({}));
  const current = { ...DEFAULT_RATING_STATE, ...(stored[RATING_STORAGE_KEY] || {}) };
  const ts = now();

  if (choice === "rate") {
    current.ratedAt = ts;
    current.dismissedPermanently = true;
  } else if (choice === "never") {
    current.dismissedPermanently = true;
  } else {
    current.snoozeUntil = ts + SNOOZE_DURATION_MS;
  }

  await storage.set({ [RATING_STORAGE_KEY]: current }).catch(() => {});
}

export function mountRatingPromptToast({ context = "review" } = {}) {
  if (typeof document === "undefined") return;
  if (document.getElementById("aftermove-rating-toast")) return;

  const extId = typeof chrome !== "undefined" && chrome.runtime?.id ? chrome.runtime.id : "";
  const reviewUrl = getWebStoreReviewUrl(extId);

  if (!document.getElementById("aftermove-rating-toast-styles")) {
    const style = document.createElement("style");
    style.id = "aftermove-rating-toast-styles";
    style.textContent = `
      .aftermove-rating-toast {
        position: fixed;
        right: 22px;
        bottom: 22px;
        z-index: 950;
        width: min(356px, calc(100vw - 32px));
        padding: 18px 20px 16px;
        border: 1px solid rgba(216, 243, 106, 0.42);
        border-radius: 14px;
        background: linear-gradient(155deg, rgba(25, 37, 32, 0.97), rgba(16, 24, 21, 0.98));
        color: #f3f5ef;
        box-shadow: 0 20px 46px rgba(0, 0, 0, 0.58);
        animation: aftermoveRateSlideIn 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes aftermoveRateSlideIn {
        from { opacity: 0; transform: translateY(14px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .aftermove-rating-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 8px;
      }
      .aftermove-rating-stars {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(216, 243, 106, 0.14);
        color: #d8f36a;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.08em;
      }
      .aftermove-rating-close {
        padding: 2px 6px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: #8f9e96;
        font-size: 17px;
        line-height: 1;
        cursor: pointer;
      }
      .aftermove-rating-close:hover { color: #f3f5ef; background: rgba(255, 255, 255, 0.08); }
      .aftermove-rating-toast h3 {
        margin: 0 0 6px;
        font-size: 16px;
        font-weight: 750;
        letter-spacing: -0.02em;
        color: #f3f5ef;
      }
      .aftermove-rating-toast p {
        margin: 0 0 14px;
        color: #b8c5bd;
        font-size: 12.5px;
        line-height: 1.5;
      }
      .aftermove-rating-actions {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .aftermove-rate-primary {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 36px;
        padding: 0 13px;
        border: 0;
        border-radius: 8px;
        background: #d8f36a;
        color: #16200e;
        font-size: 12px;
        font-weight: 800;
        text-decoration: none;
        cursor: pointer;
      }
      .aftermove-rate-primary:hover { background: #e6ff83; }
      .aftermove-rate-later {
        min-height: 36px;
        padding: 0 12px;
        border: 1px solid #44554d;
        border-radius: 8px;
        background: #1b2622;
        color: #dce5df;
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
      }
      .aftermove-rate-later:hover { border-color: #d8f36a; color: #d8f36a; }
      .aftermove-rate-never {
        display: inline-block;
        margin-top: 9px;
        padding: 0;
        border: 0;
        background: none;
        color: #7d8c84;
        font-size: 11px;
        text-decoration: underline;
        cursor: pointer;
      }
      .aftermove-rate-never:hover { color: #b8c5bd; }
    `;
    document.head.appendChild(style);
  }

  const toast = document.createElement("aside");
  toast.id = "aftermove-rating-toast";
  toast.className = "aftermove-rating-toast";
  toast.setAttribute("role", "region");
  toast.setAttribute("aria-label", "Rate Aftermove on the Chrome Web Store");

  const copy = context === "puzzle"
    ? "Nice tactical calculation! Aftermove is free, runs locally, and has no ads — a quick Chrome Web Store rating helps other players discover it."
    : "Aftermove is free, runs locally on your device, and has no ads. If these reviews help your chess, a quick rating on the Chrome Web Store means a lot!";

  toast.innerHTML = `
    <div class="aftermove-rating-top">
      <span class="aftermove-rating-stars" aria-hidden="true">★★★★★ SUPPORT AFTERMOVE</span>
      <button type="button" class="aftermove-rating-close" aria-label="Dismiss for now">&times;</button>
    </div>
    <h3>Enjoying Aftermove?</h3>
    <p>${copy}</p>
    <div class="aftermove-rating-actions">
      <a class="aftermove-rate-primary" href="${reviewUrl}" target="_blank" rel="noreferrer">Rate on Web Store ★</a>
      <button type="button" class="aftermove-rate-later">Maybe later</button>
    </div>
    <button type="button" class="aftermove-rate-never">Don’t ask again</button>
  `;

  const dismiss = (choice) => {
    updateRatingPromptChoice(choice).catch(() => {});
    toast.remove();
  };

  toast.querySelector(".aftermove-rate-primary")?.addEventListener("click", () => dismiss("rate"));
  toast.querySelector(".aftermove-rate-later")?.addEventListener("click", () => dismiss("later"));
  toast.querySelector(".aftermove-rating-close")?.addEventListener("click", () => dismiss("later"));
  toast.querySelector(".aftermove-rate-never")?.addEventListener("click", () => dismiss("never"));

  document.body.appendChild(toast);
}
