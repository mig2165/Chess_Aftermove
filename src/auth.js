import {
  DEFAULT_AUTH_CONFIRM_URL,
  SESSION_STORAGE_KEY,
  createSupabaseAuthClient,
  evaluatePasswordStrength,
  parseVerificationLinkOrToken
} from "./supabase-auth.js";
import { summarizeHistoryTrends } from "./game-history.js";
import { DEFAULT_PUZZLE_PROFILE, loadCachedDailySet, summarizeDailyState } from "./puzzle-daily.js";

const $ = (selector) => document.querySelector(selector);
const authClient = createSupabaseAuthClient();

const bannerEl = $("#auth-status-banner");
const navAccountTab = $("#nav-account-tab");
const guestView = $("#guest-view");
const guestPanel = $("#guest-panel");
const accountPanel = $("#account-panel");

const loginForm = $("#login-form");
const signupForm = $("#signup-form");
const verifyForm = $("#verify-form");
const recoverForm = $("#recover-form");
const clickedLinkBtn = $("#clicked-link-button");

let activeTab = "login";
let cooldownTimerId = null;
let currentCooldownEmail = "";
let pendingVerificationCreds = null;

function syncPendingVerifyButton() {
  if (!clickedLinkBtn) return;
  clickedLinkBtn.hidden = !pendingVerificationCreds;
}

function showBanner(message, kind = "info") {
  if (!bannerEl) return;
  if (!message) {
    bannerEl.hidden = true;
    bannerEl.textContent = "";
    return;
  }
  bannerEl.textContent = message;
  bannerEl.dataset.kind = kind;
  bannerEl.hidden = false;
}

function setTab(tab, { preserveBanner = false } = {}) {
  activeTab = tab;
  if (!preserveBanner) showBanner("");

  const tabs = [
    ["login", $("#switch-login"), loginForm],
    ["signup", $("#switch-signup"), signupForm],
    ["verify", $("#switch-verify"), verifyForm]
  ];
  for (const [name, btn, form] of tabs) {
    const active = name === tab;
    if (btn) {
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    if (form) form.hidden = !active;
  }
  if (recoverForm) recoverForm.hidden = tab !== "recover";
}

function wirePasswordToggle(inputSelector, btnSelector) {
  const input = $(inputSelector);
  const btn = $(btnSelector);
  if (!input || !btn) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.textContent = isHidden ? "Hide" : "Show";
    btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
  });
}

function updatePasswordChecklist() {
  const val = $("#signup-password")?.value || "";
  const { checks } = evaluatePasswordStrength(val);
  for (const li of document.querySelectorAll("#password-checklist li[data-rule]")) {
    const rule = li.dataset.rule;
    li.classList.toggle("is-met", Boolean(checks[rule]));
  }
}

function startEmailCooldownTicker(email) {
  currentCooldownEmail = String(email || "").trim().toLowerCase();
  if (cooldownTimerId) clearInterval(cooldownTimerId);

  const resendBtn = $("#resend-verify-button");
  const otpBtn = $("#send-otp-button");

  const tick = async () => {
    if (!currentCooldownEmail) return;
    const waitMs = await authClient.getRemainingCooldownMs(`email:${currentCooldownEmail}`);
    const waitSec = Math.ceil(waitMs / 1000);
    if (waitSec > 0) {
      if (resendBtn) {
        resendBtn.disabled = true;
        resendBtn.textContent = `Resend verification email (${waitSec}s)`;
      }
      if (otpBtn) {
        otpBtn.disabled = true;
        otpBtn.textContent = `Email me a 6-digit login code (${waitSec}s)`;
      }
    } else {
      if (resendBtn) {
        resendBtn.disabled = false;
        resendBtn.textContent = "Resend verification email";
      }
      if (otpBtn) {
        otpBtn.disabled = false;
        otpBtn.textContent = "Email me a 6-digit login code";
      }
      clearInterval(cooldownTimerId);
      cooldownTimerId = null;
    }
  };

  tick();
  cooldownTimerId = setInterval(tick, 1000);
}

function deriveDisplayName(user, storedUsername = "") {
  const chessHandle = String(user?.user_metadata?.chess_username || storedUsername || "").trim();
  if (chessHandle) return chessHandle;
  const emailPrefix = String(user?.email || "Player").split("@")[0] || "Player";
  return emailPrefix;
}

function deriveInitials(name) {
  const clean = String(name || "A").replace(/[^a-zA-Z0-9._-\s]/g, "").trim();
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (clean.slice(0, 2) || "A").toUpperCase();
}

function formatMemberSince(createdAt) {
  if (!createdAt) return "Aftermove Member";
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return "Aftermove Member";
  return `Member since ${d.toLocaleDateString(undefined, { month: "short", year: "numeric" })}`;
}

async function renderProfileDashboard(user) {
  let stored = {};
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    stored = await chrome.storage.local
      .get(["gameHistory", "puzzleProfile", "blunderPuzzles", "username", "detectedUsername"])
      .catch(() => ({}));
  }

  const chessHandle = String(user.user_metadata?.chess_username || stored.username || stored.detectedUsername || "").trim();
  const displayName = deriveDisplayName(user, chessHandle);

  if ($("#profile-avatar")) $("#profile-avatar").textContent = deriveInitials(displayName);
  if ($("#profile-display-name")) $("#profile-display-name").textContent = displayName;
  if ($("#account-email")) $("#account-email").textContent = user.email || "Authenticated User";
  if ($("#profile-member-since")) $("#profile-member-since").textContent = formatMemberSince(user.created_at);
  if ($("#summary-chess-handle")) $("#summary-chess-handle").textContent = chessHandle ? `@${chessHandle}` : "Not linked";
  if ($("#profile-chess-username") && !$("#profile-chess-username").value) {
    $("#profile-chess-username").value = chessHandle;
  }

  const history = Array.isArray(stored.gameHistory) ? stored.gameHistory : [];
  const trends = summarizeHistoryTrends(history);
  const puzzleProfile = { ...DEFAULT_PUZZLE_PROFILE, ...(stored.puzzleProfile || {}) };
  const blunderDeck = Array.isArray(stored.blunderPuzzles) ? stored.blunderPuzzles : [];
  const unsolvedBlunders = blunderDeck.filter((p) => p && !p.solved).length;

  if ($("#stat-games-reviewed")) $("#stat-games-reviewed").textContent = String(trends.totalGames);
  if ($("#stat-games-sub")) {
    $("#stat-games-sub").textContent = trends.totalGames
      ? `${trends.totalBlunders} blunder${trends.totalBlunders === 1 ? "" : "s"} found`
      : "Post-game Stockfish";
  }

  if ($("#stat-avg-accuracy")) {
    $("#stat-avg-accuracy").textContent = trends.avgAccuracy != null ? `${trends.avgAccuracy}%` : "—";
  }
  if ($("#stat-accuracy-sub")) {
    if (trends.trendDelta != null) {
      const sign = trends.trendDelta > 0 ? "+" : "";
      $("#stat-accuracy-sub").textContent = `${sign}${trends.trendDelta}% vs earlier games`;
    } else {
      $("#stat-accuracy-sub").textContent = trends.totalGames ? "Across reviewed games" : "Review a game to track";
    }
  }

  if ($("#stat-puzzle-rating")) $("#stat-puzzle-rating").textContent = String(puzzleProfile.rating || 1000);
  if ($("#stat-puzzle-sub")) {
    $("#stat-puzzle-sub").textContent = `${puzzleProfile.totalSolved || 0} solved · ${puzzleProfile.streak || 0}d streak`;
  }

  if ($("#stat-blunders-due")) $("#stat-blunders-due").textContent = String(unsolvedBlunders);
  if ($("#stat-blunders-sub")) {
    $("#stat-blunders-sub").textContent = blunderDeck.length
      ? `${blunderDeck.length - unsolvedBlunders}/${blunderDeck.length} mastered`
      : "From your reviewed games";
  }

  const listEl = $("#profile-recent-games");
  if (!listEl) return;
  listEl.innerHTML = "";

  if (!history.length) {
    const empty = document.createElement("div");
    empty.className = "empty-games-state";
    empty.innerHTML = `<p>No reviewed games yet. Record a live Chess.com game or import a PGN to build your profile stats.</p><a class="action-link is-primary" href="review.html">Review a game</a>`;
    listEl.appendChild(empty);
    return;
  }

  for (const game of history.slice(0, 5)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-game-row";

    const main = document.createElement("div");
    main.className = "recent-game-main";

    const players = document.createElement("div");
    players.className = "recent-game-players";
    players.textContent = `${game.white || "White"} vs ${game.black || "Black"}`;

    const meta = document.createElement("div");
    meta.className = "recent-game-meta";
    meta.textContent = `${game.opening || "Chess Game"} · ${game.date || ""}`;

    main.appendChild(players);
    main.appendChild(meta);

    const badges = document.createElement("div");
    badges.className = "recent-game-badges";

    if (Number.isFinite(game.userAccuracy)) {
      const acc = document.createElement("span");
      acc.className = "acc-pill";
      acc.textContent = `${game.userAccuracy}%`;
      badges.appendChild(acc);
    }

    const res = document.createElement("span");
    res.className = "result-pill";
    res.textContent = game.result || "*";
    badges.appendChild(res);

    btn.appendChild(main);
    btn.appendChild(badges);

    btn.addEventListener("click", async () => {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const lockState = await chrome.storage.local.get(["recording"]).catch(() => ({}));
        if (lockState.recording) {
          showBanner("A live Chess.com game is currently being recorded. Finish the game before opening Game Review.", "error");
          return;
        }
        if (game.pgn) {
          await chrome.storage.local.set({ reviewPgn: game.pgn }).catch(() => {});
        }
      }
      window.location.href = "review.html";
    });

    listEl.appendChild(btn);
  }
}

async function renderAuthState() {
  const session = await authClient.getSession();
  if (session?.user) {
    pendingVerificationCreds = null;
    syncPendingVerifyButton();
    if (guestView) guestView.hidden = true;
    if (guestPanel) guestPanel.hidden = true;
    if (accountPanel) accountPanel.hidden = false;
    if (navAccountTab) navAccountTab.textContent = "Profile";
    document.title = "Profile · Aftermove";
    await renderProfileDashboard(session.user);
  } else {
    if (accountPanel) accountPanel.hidden = true;
    if (guestView) guestView.hidden = false;
    if (guestPanel) guestPanel.hidden = false;
    if (navAccountTab) navAccountTab.textContent = "Account";
    document.title = "Account · Aftermove";
    syncPendingVerifyButton();
  }
}

async function tryCompletePendingVerification({ manual = false } = {}) {
  if (!pendingVerificationCreds?.email || !pendingVerificationCreds?.password) {
    if (manual) {
      const email = $("#verify-email")?.value?.trim() || "";
      if (email && $("#login-email")) $("#login-email").value = email;
      setTab("login", { preserveBanner: true });
      showBanner("Enter your password below to sign in to your verified account.", "info");
    }
    return;
  }

  if (manual && clickedLinkBtn) {
    clickedLinkBtn.disabled = true;
    clickedLinkBtn.textContent = "Checking verification…";
  }

  try {
    await authClient.signInWithPassword({
      email: pendingVerificationCreds.email,
      password: pendingVerificationCreds.password,
      silent: !manual
    });
    pendingVerificationCreds = null;
    syncPendingVerifyButton();
    if ($("#login-password")) $("#login-password").value = "";
    if ($("#signup-password")) $("#signup-password").value = "";
    if ($("#signup-confirm")) $("#signup-confirm").value = "";
    showBanner("Email verified! You are now signed in.", "success");
    await renderAuthState();
  } catch (err) {
    if (manual) {
      showBanner(err.message, "error");
    }
  } finally {
    if (manual && clickedLinkBtn) {
      clickedLinkBtn.disabled = false;
      clickedLinkBtn.textContent = "✓ I clicked the email link — Sign me in";
    }
  }
}

async function handleUrlAuthCallback() {
  const fullUrl = window.location.href;
  const parsed = parseVerificationLinkOrToken(fullUrl);
  if (!parsed) return;

  try {
    if (parsed.kind === "session") {
      await authClient.acceptSessionFromUrl(parsed);
      history.replaceState(null, "", window.location.pathname);
      showBanner(
        parsed.type === "recovery"
          ? "Recovery link verified! Set your new password below."
          : "Email verified and signed in!",
        "success"
      );
      await renderAuthState();
    } else if (parsed.kind === "token_hash") {
      await authClient.verifyEmailOtp({
        tokenHash: parsed.token_hash,
        type: parsed.type || "signup"
      });
      history.replaceState(null, "", window.location.pathname);
      showBanner("Email verified and signed in!", "success");
      await renderAuthState();
    }
  } catch (err) {
    showBanner(err.message, "error");
  }
}

$("#switch-login")?.addEventListener("click", () => setTab("login"));
$("#switch-signup")?.addEventListener("click", () => setTab("signup"));
$("#switch-verify")?.addEventListener("click", () => setTab("verify"));
$("#forgot-password-link")?.addEventListener("click", () => {
  const email = $("#login-email")?.value?.trim() || "";
  if (email && $("#recover-email")) $("#recover-email").value = email;
  setTab("recover");
});
$("#back-to-login")?.addEventListener("click", () => setTab("login"));

wirePasswordToggle("#login-password", "#toggle-login-password");
wirePasswordToggle("#signup-password", "#toggle-signup-password");
wirePasswordToggle("#profile-new-password", "#toggle-profile-password");
$("#signup-password")?.addEventListener("input", updatePasswordChecklist);

loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = $("#login-submit");
  const email = $("#login-email").value.trim();
  const password = $("#login-password").value;
  const honeypot = $("#login-honeypot")?.value || "";

  submit.disabled = true;
  submit.textContent = "Signing in…";
  showBanner("");

  try {
    await authClient.signInWithPassword({ email, password, honeypot });
    $("#login-password").value = "";
    showBanner("Signed in to Aftermove.", "success");
    await renderAuthState();
  } catch (err) {
    if (err.needsVerification) {
      pendingVerificationCreds = { email, password };
      syncPendingVerifyButton();
      $("#verify-email").value = email;
      $("#verify-type").value = "signup";
      setTab("verify", { preserveBanner: true });
      startEmailCooldownTicker(email);
    }
    showBanner(err.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Log in to Aftermove";
  }
});

$("#send-otp-button")?.addEventListener("click", async () => {
  const email = $("#login-email").value.trim();
  const honeypot = $("#login-honeypot")?.value || "";
  const btn = $("#send-otp-button");

  btn.disabled = true;
  showBanner("");
  try {
    await authClient.sendEmailOtp({ email, shouldCreateUser: true, honeypot });
    $("#verify-email").value = email;
    $("#verify-type").value = "email";
    setTab("verify", { preserveBanner: true });
    startEmailCooldownTicker(email);
    showBanner(`6-digit login code sent to ${email}. Check your inbox or spam folder.`, "success");
  } catch (err) {
    if (err.retryAfterMs) startEmailCooldownTicker(email);
    showBanner(err.message, "error");
    btn.disabled = false;
  }
});

signupForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = $("#signup-submit");
  const email = $("#signup-email").value.trim();
  const chessUsername = $("#signup-chess-username").value.trim();
  const password = $("#signup-password").value;
  const confirm = $("#signup-confirm").value;
  const honeypot = $("#signup-honeypot")?.value || "";

  if (password !== confirm) {
    showBanner("Passwords do not match.", "error");
    return;
  }

  const consentCheckbox = $("#signup-privacy-consent");
  if (consentCheckbox && !consentCheckbox.checked) {
    showBanner("Please review and agree to the Privacy Policy before creating an account.", "error");
    consentCheckbox.focus();
    return;
  }

  submit.disabled = true;
  submit.textContent = "Creating account…";
  showBanner("");

  try {
    const res = await authClient.signUp({
      email,
      password,
      chessUsername,
      honeypot,
      emailRedirectTo: DEFAULT_AUTH_CONFIRM_URL
    });

    if (res.existingAccountHint) {
      setTab("login", { preserveBanner: true });
      $("#login-email").value = email;
      showBanner("An account with this email already exists. Please log in or reset your password.", "error");
      return;
    }

    if (res.session) {
      showBanner("Account created and signed in!", "success");
      await renderAuthState();
      return;
    }

    pendingVerificationCreds = { email, password };
    syncPendingVerifyButton();
    $("#verify-email").value = email;
    $("#verify-type").value = "signup";
    setTab("verify", { preserveBanner: true });
    startEmailCooldownTicker(email);
    showBanner(
      `Verification email sent to ${email}. Click the link in your email and return to this tab (it will sign you in automatically).`,
      "success"
    );
  } catch (err) {
    if (err.retryAfterMs) startEmailCooldownTicker(email);
    showBanner(err.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Create account & verify email";
  }
});

verifyForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = $("#verify-submit");
  const email = $("#verify-email").value.trim();
  const rawInput = $("#verify-code").value.trim();
  const selectedType = $("#verify-type").value || "signup";

  const parsed = parseVerificationLinkOrToken(rawInput);
  if (!parsed) {
    showBanner("Enter a valid 6-digit verification code or paste the full confirmation link from your email.", "error");
    return;
  }

  submit.disabled = true;
  submit.textContent = "Verifying…";
  showBanner("");

  try {
    if (parsed.kind === "session") {
      await authClient.acceptSessionFromUrl(parsed);
    } else if (parsed.kind === "token_hash") {
      await authClient.verifyEmailOtp({
        tokenHash: parsed.token_hash,
        type: parsed.type || selectedType
      });
    } else {
      await authClient.verifyEmailOtp({
        email,
        token: parsed.token,
        type: selectedType
      });
    }
    $("#verify-code").value = "";
    showBanner("Email verified! You are now signed in.", "success");
    await renderAuthState();
  } catch (err) {
    showBanner(err.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Verify & continue";
  }
});

$("#resend-verify-button")?.addEventListener("click", async () => {
  const email = $("#verify-email").value.trim();
  const type = $("#verify-type").value === "email" ? "email" : "signup";
  showBanner("");
  try {
    if (type === "email") {
      await authClient.sendEmailOtp({ email, shouldCreateUser: true });
    } else {
      await authClient.resendVerificationEmail({ email, type: "signup" });
    }
    startEmailCooldownTicker(email);
    showBanner(`Fresh verification email sent to ${email}.`, "success");
  } catch (err) {
    if (err.retryAfterMs) startEmailCooldownTicker(email);
    showBanner(err.message, "error");
  }
});

recoverForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submit = $("#recover-submit");
  const email = $("#recover-email").value.trim();

  submit.disabled = true;
  submit.textContent = "Sending reset email…";
  showBanner("");

  try {
    await authClient.requestPasswordReset({ email, redirectTo: DEFAULT_AUTH_CONFIRM_URL });
    $("#verify-email").value = email;
    $("#verify-type").value = "recovery";
    setTab("verify", { preserveBanner: true });
    startEmailCooldownTicker(email);
    showBanner(
      `Password recovery email sent to ${email}. Enter the recovery code or paste the recovery link below.`,
      "success"
    );
  } catch (err) {
    if (err.retryAfterMs) startEmailCooldownTicker(email);
    showBanner(err.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Send password reset email";
  }
});

$("#profile-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#profile-save");
  const chessUsername = $("#profile-chess-username").value.trim();
  const newPassword = $("#profile-new-password").value;

  btn.disabled = true;
  btn.textContent = "Saving…";
  showBanner("");
  try {
    await authClient.updateAccount({
      password: newPassword,
      chessUsername
    });
    $("#profile-new-password").value = "";
    showBanner("Profile settings saved.", "success");
    await renderAuthState();
  } catch (err) {
    showBanner(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save changes";
  }
});

$("#signout-button")?.addEventListener("click", async () => {
  pendingVerificationCreds = null;
  syncPendingVerifyButton();
  if ($("#delete-account-confirm-box")) $("#delete-account-confirm-box").hidden = true;
  await authClient.signOut();
  showBanner("Signed out of Aftermove.", "info");
  setTab("login", { preserveBanner: true });
  await renderAuthState();
});

const deleteTriggerBtn = $("#delete-account-trigger");
const deleteConfirmBox = $("#delete-account-confirm-box");
const deleteConfirmBtn = $("#delete-account-confirm");
const deleteCancelBtn = $("#delete-account-cancel");

deleteTriggerBtn?.addEventListener("click", () => {
  if (deleteConfirmBox) deleteConfirmBox.hidden = false;
  deleteTriggerBtn.hidden = true;
});

deleteCancelBtn?.addEventListener("click", () => {
  if (deleteConfirmBox) deleteConfirmBox.hidden = true;
  if (deleteTriggerBtn) deleteTriggerBtn.hidden = false;
});

deleteConfirmBtn?.addEventListener("click", async () => {
  const clearLocal = Boolean($("#delete-clear-local")?.checked);
  deleteConfirmBtn.disabled = true;
  deleteConfirmBtn.textContent = "Deleting…";
  showBanner("");

  try {
    await authClient.deleteAccount();
    pendingVerificationCreds = null;
    syncPendingVerifyButton();

    if (clearLocal && typeof chrome !== "undefined" && chrome.storage?.local) {
      const lockState = await chrome.storage.local.get(["recording"]).catch(() => ({}));
      const keysToClear = ["gameHistory", "blunderPuzzles", "dailyPuzzles", "puzzleProfile", "username", "detectedUsername"];
      if (!lockState.recording) {
        keysToClear.push("reviewPgn", "pendingReviewPgn", "pendingReviewFileName");
      }
      await chrome.storage.local.remove(keysToClear).catch(() => {});
    }

    if (deleteConfirmBox) deleteConfirmBox.hidden = true;
    if (deleteTriggerBtn) deleteTriggerBtn.hidden = false;
    setTab("login", { preserveBanner: true });
    showBanner(
      clearLocal
        ? "Your Aftermove account and local chess data have been deleted."
        : "Your Aftermove account has been permanently deleted.",
      "info"
    );
    await renderAuthState();
  } catch (err) {
    showBanner(err.message, "error");
  } finally {
    deleteConfirmBtn.disabled = false;
    deleteConfirmBtn.textContent = "Permanently delete";
  }
});

clickedLinkBtn?.addEventListener("click", () => {
  tryCompletePendingVerification({ manual: true });
});

window.addEventListener("focus", () => {
  if (activeTab === "verify" && pendingVerificationCreds) {
    tryCompletePendingVerification({ manual: false });
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && activeTab === "verify" && pendingVerificationCreds) {
    tryCompletePendingVerification({ manual: false });
  }
});

if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[SESSION_STORAGE_KEY]) {
      renderAuthState();
    }
  });
}

async function refreshNavPuzzleBadge() {
  const badge = $("#nav-puzzle-badge");
  if (!badge) return;
  const dailySet = await loadCachedDailySet().catch(() => null);
  if (dailySet) {
    const summary = summarizeDailyState(dailySet);
    badge.textContent = `${summary.solvedCount}/${summary.total}`;
  }
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const requestedTab = params.get("tab");
  if (requestedTab === "signup" || requestedTab === "verify" || requestedTab === "recover") {
    setTab(requestedTab);
  }
  refreshNavPuzzleBadge().catch(() => {});
  await handleUrlAuthCallback();
  await renderAuthState();
  const session = await authClient.getSession();
  if (!session?.user && params.get("verified") === "1") {
    showBanner("Email confirmed! Log in below to access your account.", "success");
  }
}

init().catch((err) => showBanner(err.message, "error"));
