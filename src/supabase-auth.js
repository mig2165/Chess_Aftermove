export const DEFAULT_SUPABASE_URL = "https://eldbtxwyceciazaofqxi.supabase.co";
export const DEFAULT_AUTH_CONFIRM_URL = `${DEFAULT_SUPABASE_URL}/functions/v1/auth-confirm`;
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4az6UjLoXdEWmCpEi0e7Ig_a6IaTS2c";
export const DEFAULT_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVsZGJ0eHd5Y2VjaWF6YW9mcXhpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MDg3MTksImV4cCI6MjExMTA4NDcxOX0.m-Xv_Cc5U6otu5qlpQ-cz2D2S8xI9856yyNyQQEPO4I";

export const SESSION_STORAGE_KEY = "supabaseSession";
export const COOLDOWN_STORAGE_KEY = "supabaseAuthCooldowns";
export const CONFIG_STORAGE_KEY = "supabaseConfig";

export const EMAIL_COOLDOWN_MS = 60_000;
const FAILURE_BACKOFF_MS = [0, 0, 0, 5_000, 15_000, 30_000, 60_000];

const inFlightLocks = new Set();

export function validateEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return { valid: false, email: "", error: "Enter your email address." };
  if (clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    return { valid: false, email: clean, error: "Enter a valid email address (for example, you@example.com)." };
  }
  return { valid: true, email: clean, error: null };
}

export function evaluatePasswordStrength(password) {
  const raw = String(password || "");
  const checks = {
    minLength: raw.length >= 8,
    hasLower: /[a-z]/.test(raw),
    hasUpper: /[A-Z]/.test(raw),
    hasNumberOrSymbol: /[\d\W_]/.test(raw)
  };
  const passedCount = Object.values(checks).filter(Boolean).length;
  const valid = checks.minLength && checks.hasLower && (checks.hasUpper || checks.hasNumberOrSymbol) && raw.length <= 128;
  let label = "Too short";
  if (raw.length >= 8) {
    if (passedCount <= 2) label = "Fair";
    else if (passedCount === 3) label = "Good";
    else label = "Strong";
  }
  return {
    valid,
    score: passedCount,
    label,
    checks,
    error: valid ? null : "Password must be at least 8 characters and include letters plus a number, symbol, or uppercase letter."
  };
}

export function validateOtpCode(code) {
  const cleaned = String(code || "").replace(/\s+/g, "").trim();
  if (!/^\d{6,8}$/.test(cleaned)) {
    return { valid: false, code: cleaned, error: "Enter the 6-digit verification code from your email." };
  }
  return { valid: true, code: cleaned, error: null };
}

export function parseVerificationLinkOrToken(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (/^\d{6,8}$/.test(raw)) {
    return { kind: "otp", token: raw };
  }
  try {
    const url = new URL(raw);
    const tokenHash = url.searchParams.get("token_hash") || url.searchParams.get("token");
    const type = url.searchParams.get("type") || "signup";
    if (tokenHash) {
      return { kind: "token_hash", token_hash: tokenHash, type };
    }
    if (url.hash) {
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");
      if (accessToken && refreshToken) {
        return {
          kind: "session",
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: Number(hashParams.get("expires_in")) || 3600,
          type: hashParams.get("type") || "signup"
        };
      }
    }
  } catch {
    // If user pasted a raw token_hash string (hex/alphanumeric >= 20 chars)
    if (/^[a-zA-Z0-9_-]{20,128}$/.test(raw)) {
      return { kind: "token_hash", token_hash: raw, type: "signup" };
    }
  }
  return null;
}

export function mapSupabaseAuthError(errPayload, httpStatus = 0) {
  const code = String(errPayload?.error_code || errPayload?.code || "").toLowerCase();
  const msg = String(errPayload?.msg || errPayload?.message || errPayload?.error_description || errPayload?.error || "").trim();
  const lower = msg.toLowerCase();

  if (
    httpStatus === 429
    || code.includes("rate_limit")
    || code === "over_email_send_rate_limit"
    || code === "over_request_rate_limit"
    || lower.includes("rate limit")
    || lower.includes("for security purposes, you can only request this after")
  ) {
    const secMatch = msg.match(/after\s+(\d+)\s+seconds/i);
    const waitSec = secMatch ? Number(secMatch[1]) : 60;
    return {
      isRateLimit: true,
      retryAfterMs: waitSec * 1000,
      code: code || "rate_limit_exceeded",
      message: `Too many requests. Please wait ${waitSec} seconds before requesting another email or code.`
    };
  }

  if (code === "email_not_confirmed" || lower.includes("email not confirmed")) {
    return {
      isRateLimit: false,
      needsVerification: true,
      code: "email_not_confirmed",
      message: "Your email is not verified yet. Enter the 6-digit code from your inbox or resend the verification email below."
    };
  }

  if (code === "invalid_credentials" || lower.includes("invalid login credentials")) {
    return {
      isRateLimit: false,
      code: "invalid_credentials",
      message: "Incorrect email or password. Double-check your credentials or reset your password."
    };
  }

  if (code === "user_already_exists" || code === "email_exists" || lower.includes("already registered")) {
    return {
      isRateLimit: false,
      code: "user_already_exists",
      message: "An account with this email already exists. Sign in instead or reset your password."
    };
  }

  if (code === "otp_expired" || lower.includes("token has expired or is invalid")) {
    return {
      isRateLimit: false,
      code: "otp_expired",
      message: "That verification code or link is invalid or expired. Request a fresh code and try again."
    };
  }

  if (code === "same_password" || lower.includes("new password should be different")) {
    return {
      isRateLimit: false,
      code: "same_password",
      message: "Please choose a new password that is different from your current password."
    };
  }

  return {
    isRateLimit: false,
    code: code || "auth_error",
    message: msg || "Authentication request failed. Check your connection and try again."
  };
}

function defaultStorageAdapter() {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    return {
      async get(keys) {
        return chrome.storage.local.get(keys).catch(() => ({}));
      },
      async set(obj) {
        await chrome.storage.local.set(obj).catch(() => {});
      },
      async remove(keys) {
        await chrome.storage.local.remove(keys).catch(() => {});
      }
    };
  }
  const memory = {};
  return {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) {
        if (k in memory) out[k] = memory[k];
      }
      return out;
    },
    async set(obj) {
      Object.assign(memory, obj);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) delete memory[k];
    }
  };
}

export function createSupabaseAuthClient({
  fetchImpl = typeof fetch === "function" ? fetch.bind(globalThis) : null,
  storage = defaultStorageAdapter(),
  now = () => Date.now()
} = {}) {
  async function getConfig() {
    const stored = await storage.get([CONFIG_STORAGE_KEY]);
    const cfg = stored[CONFIG_STORAGE_KEY] || {};
    return {
      url: String(cfg.url || DEFAULT_SUPABASE_URL).replace(/\/+$/, ""),
      apiKey: String(cfg.apiKey || DEFAULT_SUPABASE_PUBLISHABLE_KEY).trim(),
      anonKey: String(cfg.anonKey || DEFAULT_SUPABASE_ANON_KEY).trim()
    };
  }

  async function getCooldownMap() {
    const stored = await storage.get([COOLDOWN_STORAGE_KEY]);
    return stored[COOLDOWN_STORAGE_KEY] || {};
  }

  async function getRemainingCooldownMs(bucketKey) {
    const map = await getCooldownMap();
    const entry = map[bucketKey];
    if (!entry?.until) return 0;
    return Math.max(0, entry.until - now());
  }

  async function setCooldown(bucketKey, durationMs, failures = 0) {
    const map = await getCooldownMap();
    const currentNow = now();
    // Prune expired entries older than 10 minutes
    for (const [k, val] of Object.entries(map)) {
      if ((val?.until || 0) < currentNow - 600_000) delete map[k];
    }
    map[bucketKey] = {
      until: currentNow + durationMs,
      failures
    };
    await storage.set({ [COOLDOWN_STORAGE_KEY]: map });
  }

  async function recordFailureAndBackoff(bucketKey) {
    const map = await getCooldownMap();
    const prevFailures = (map[bucketKey]?.failures || 0) + 1;
    const backoff = FAILURE_BACKOFF_MS[Math.min(prevFailures, FAILURE_BACKOFF_MS.length - 1)];
    await setCooldown(bucketKey, backoff, prevFailures);
    return { failures: prevFailures, backoffMs: backoff };
  }

  async function clearFailures(bucketKey) {
    const map = await getCooldownMap();
    if (bucketKey in map) {
      delete map[bucketKey];
      await storage.set({ [COOLDOWN_STORAGE_KEY]: map });
    }
  }

  async function request(path, { method = "POST", body = null, bearerToken = null } = {}) {
    if (!fetchImpl) throw new Error("Network fetch is unavailable in this environment.");
    const { url, apiKey, anonKey } = await getConfig();

    const makeHeaders = (keyToUse) => {
      const h = {
        apikey: keyToUse,
        Accept: "application/json"
      };
      if (body !== null) h["Content-Type"] = "application/json";
      if (bearerToken) {
        h.Authorization = `Bearer ${bearerToken}`;
      } else if (keyToUse.startsWith("eyJ")) {
        h.Authorization = `Bearer ${keyToUse}`;
      }
      return h;
    };

    let response = await fetchImpl(`${url}${path}`, {
      method,
      headers: makeHeaders(apiKey),
      body: body !== null ? JSON.stringify(body) : undefined
    });

    // Fallback to legacy anon JWT if publishable key is rejected by an older GoTrue endpoint
    if (response.status === 401 && apiKey !== anonKey && anonKey) {
      response = await fetchImpl(`${url}${path}`, {
        method,
        headers: makeHeaders(anonKey),
        body: body !== null ? JSON.stringify(body) : undefined
      });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const retryHeader = Number(response.headers?.get?.("Retry-After"));
      const mapped = mapSupabaseAuthError(payload, response.status);
      if (Number.isFinite(retryHeader) && retryHeader > 0) {
        mapped.isRateLimit = true;
        mapped.retryAfterMs = retryHeader * 1000;
      }
      const err = new Error(mapped.message);
      Object.assign(err, mapped, { status: response.status });
      throw err;
    }

    return payload;
  }

  async function saveSession(rawSession) {
    if (!rawSession?.access_token) return null;
    const expiresAt = rawSession.expires_at
      ? Number(rawSession.expires_at) * 1000
      : now() + (Number(rawSession.expires_in) || 3600) * 1000;
    const normalized = {
      access_token: rawSession.access_token,
      refresh_token: rawSession.refresh_token || "",
      expires_at: expiresAt,
      user: rawSession.user || null
    };
    const updates = { [SESSION_STORAGE_KEY]: normalized };
    const chessUser = normalized.user?.user_metadata?.chess_username;
    if (chessUser && typeof chessUser === "string") {
      updates.username = chessUser.trim();
    }
    await storage.set(updates);
    return normalized;
  }

  async function withActionLock(lockKey, fn) {
    if (inFlightLocks.has(lockKey)) {
      const err = new Error("A request is already in progress. Please wait a moment.");
      err.code = "request_in_flight";
      throw err;
    }
    inFlightLocks.add(lockKey);
    try {
      return await fn();
    } finally {
      inFlightLocks.delete(lockKey);
    }
  }

  return {
    getRemainingCooldownMs,

    async getSession() {
      const stored = await storage.get([SESSION_STORAGE_KEY]);
      const session = stored[SESSION_STORAGE_KEY];
      if (!session?.access_token) return null;

      // Refresh automatically if expiring within 60 seconds
      if (session.expires_at && session.expires_at - now() < 60_000 && session.refresh_token) {
        try {
          const refreshed = await request("/auth/v1/token?grant_type=refresh_token", {
            method: "POST",
            body: { refresh_token: session.refresh_token }
          });
          return await saveSession(refreshed);
        } catch {
          await storage.remove([SESSION_STORAGE_KEY]);
          return null;
        }
      }
      return session;
    },

    async signUp({ email, password, chessUsername = "", honeypot = "", emailRedirectTo = DEFAULT_AUTH_CONFIRM_URL }) {
      if (String(honeypot || "").trim()) {
        const err = new Error("Automated submission blocked.");
        err.code = "bot_detected";
        throw err;
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) throw new Error(emailCheck.error);
      const passCheck = evaluatePasswordStrength(password);
      if (!passCheck.valid) throw new Error(passCheck.error);

      const cooldownKey = `email:${emailCheck.email}`;
      const waitMs = await getRemainingCooldownMs(cooldownKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Verification email already sent. Please wait ${sec}s before requesting another.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(`signup:${emailCheck.email}`, async () => {
        try {
          const cleanChess = String(chessUsername || "").trim().replace(/^@+/, "");
          const redirectQuery = emailRedirectTo ? `?redirect_to=${encodeURIComponent(emailRedirectTo)}` : "";
          const data = await request(`/auth/v1/signup${redirectQuery}`, {
            method: "POST",
            body: {
              email: emailCheck.email,
              password,
              data: cleanChess ? { chess_username: cleanChess } : {}
            }
          });

          await setCooldown(cooldownKey, EMAIL_COOLDOWN_MS);

          // Detect obfuscated duplicate signup when confirmations are enabled (identities === [])
          const user = data?.user || (data?.id ? data : null);
          if (user && Array.isArray(user.identities) && user.identities.length === 0) {
            return {
              session: null,
              user,
              needsVerification: false,
              existingAccountHint: true
            };
          }

          if (data?.access_token) {
            const session = await saveSession(data);
            return { session, user: session.user, needsVerification: false, existingAccountHint: false };
          }

          return {
            session: null,
            user,
            needsVerification: true,
            existingAccountHint: false
          };
        } catch (err) {
          if (err.isRateLimit) {
            await setCooldown(cooldownKey, err.retryAfterMs || EMAIL_COOLDOWN_MS);
          }
          throw err;
        }
      });
    },

    async signInWithPassword({ email, password, honeypot = "", silent = false }) {
      if (String(honeypot || "").trim()) {
        const err = new Error("Automated submission blocked.");
        err.code = "bot_detected";
        throw err;
      }
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) throw new Error(emailCheck.error);
      if (!password) throw new Error("Enter your password.");

      const throttleKey = `login:${emailCheck.email}`;
      const waitMs = await getRemainingCooldownMs(throttleKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Too many failed sign-in attempts. Please wait ${sec}s before trying again.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(throttleKey, async () => {
        try {
          const data = await request("/auth/v1/token?grant_type=password", {
            method: "POST",
            body: {
              email: emailCheck.email,
              password
            }
          });
          await clearFailures(throttleKey);
          const session = await saveSession(data);
          return { session, user: session.user };
        } catch (err) {
          if (!silent && err.code === "invalid_credentials") {
            const { backoffMs } = await recordFailureAndBackoff(throttleKey);
            if (backoffMs > 0) {
              err.retryAfterMs = backoffMs;
              err.message = `${err.message} (Locked for ${Math.ceil(backoffMs / 1000)}s to prevent brute-force attempts.)`;
            }
          }
          throw err;
        }
      });
    },

    async sendEmailOtp({ email, shouldCreateUser = false, honeypot = "" }) {
      if (String(honeypot || "").trim()) throw new Error("Automated submission blocked.");
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) throw new Error(emailCheck.error);

      const cooldownKey = `email:${emailCheck.email}`;
      const waitMs = await getRemainingCooldownMs(cooldownKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Code already sent. Please wait ${sec}s before requesting a new one.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(`otp:${emailCheck.email}`, async () => {
        try {
          await request("/auth/v1/otp", {
            method: "POST",
            body: {
              email: emailCheck.email,
              create_user: Boolean(shouldCreateUser)
            }
          });
          await setCooldown(cooldownKey, EMAIL_COOLDOWN_MS);
          return { sent: true, cooldownMs: EMAIL_COOLDOWN_MS };
        } catch (err) {
          if (err.isRateLimit) {
            await setCooldown(cooldownKey, err.retryAfterMs || EMAIL_COOLDOWN_MS);
          }
          throw err;
        }
      });
    },

    async resendVerificationEmail({ email, type = "signup" }) {
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) throw new Error(emailCheck.error);

      const cooldownKey = `email:${emailCheck.email}`;
      const waitMs = await getRemainingCooldownMs(cooldownKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Please wait ${sec}s before resending the verification email.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(`resend:${emailCheck.email}`, async () => {
        try {
          await request("/auth/v1/resend", {
            method: "POST",
            body: {
              type,
              email: emailCheck.email
            }
          });
          await setCooldown(cooldownKey, EMAIL_COOLDOWN_MS);
          return { sent: true, cooldownMs: EMAIL_COOLDOWN_MS };
        } catch (err) {
          if (err.isRateLimit) {
            await setCooldown(cooldownKey, err.retryAfterMs || EMAIL_COOLDOWN_MS);
          }
          throw err;
        }
      });
    },

    async verifyEmailOtp({ email = "", token = "", tokenHash = "", type = "signup" }) {
      const throttleKey = `verify:${String(email || tokenHash).toLowerCase()}`;
      const waitMs = await getRemainingCooldownMs(throttleKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Too many failed verification attempts. Wait ${sec}s and try again.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(throttleKey, async () => {
        try {
          let data;
          if (tokenHash) {
            data = await request("/auth/v1/verify", {
              method: "POST",
              body: {
                token_hash: tokenHash,
                type: type || "signup"
              }
            });
          } else {
            const emailCheck = validateEmail(email);
            if (!emailCheck.valid) throw new Error(emailCheck.error);
            const codeCheck = validateOtpCode(token);
            if (!codeCheck.valid) throw new Error(codeCheck.error);

            try {
              data = await request("/auth/v1/verify", {
                method: "POST",
                body: {
                  email: emailCheck.email,
                  token: codeCheck.code,
                  type: type || "signup"
                }
              });
            } catch (firstErr) {
              // If user verified an OTP login code while 'signup' was selected (or vice versa), try 'email'
              const fallbackType = type === "signup" ? "email" : "signup";
              if (firstErr.code === "otp_expired" || firstErr.status === 400 || firstErr.status === 401) {
                data = await request("/auth/v1/verify", {
                  method: "POST",
                  body: {
                    email: emailCheck.email,
                    token: codeCheck.code,
                    type: fallbackType
                  }
                });
              } else {
                throw firstErr;
              }
            }
          }

          await clearFailures(throttleKey);
          const session = await saveSession(data);
          return { session, user: session?.user || data?.user || null };
        } catch (err) {
          await recordFailureAndBackoff(throttleKey);
          throw err;
        }
      });
    },

    async requestPasswordReset({ email, redirectTo = DEFAULT_AUTH_CONFIRM_URL }) {
      const emailCheck = validateEmail(email);
      if (!emailCheck.valid) throw new Error(emailCheck.error);

      const cooldownKey = `email:${emailCheck.email}`;
      const waitMs = await getRemainingCooldownMs(cooldownKey);
      if (waitMs > 0) {
        const sec = Math.ceil(waitMs / 1000);
        const err = new Error(`Reset email already requested. Wait ${sec}s before trying again.`);
        err.code = "cooldown_active";
        err.retryAfterMs = waitMs;
        throw err;
      }

      return withActionLock(`recover:${emailCheck.email}`, async () => {
        try {
          const query = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : "";
          await request(`/auth/v1/recover${query}`, {
            method: "POST",
            body: { email: emailCheck.email }
          });
          await setCooldown(cooldownKey, EMAIL_COOLDOWN_MS);
          return { sent: true, cooldownMs: EMAIL_COOLDOWN_MS };
        } catch (err) {
          if (err.isRateLimit) {
            await setCooldown(cooldownKey, err.retryAfterMs || EMAIL_COOLDOWN_MS);
          }
          throw err;
        }
      });
    },

    async updateAccount({ password = "", chessUsername = "" }) {
      const session = await this.getSession();
      if (!session?.access_token) throw new Error("You must be signed in to update your account.");

      const payload = {};
      if (password) {
        const check = evaluatePasswordStrength(password);
        if (!check.valid) throw new Error(check.error);
        payload.password = password;
      }
      if (chessUsername !== undefined) {
        const cleanChess = String(chessUsername || "").trim().replace(/^@+/, "");
        payload.data = { ...(session.user?.user_metadata || {}), chess_username: cleanChess };
      }

      const updatedUser = await request("/auth/v1/user", {
        method: "PUT",
        bearerToken: session.access_token,
        body: payload
      });
      const nextSession = await saveSession({
        ...session,
        user: updatedUser || session.user
      });
      return { session: nextSession, user: nextSession.user };
    },

    async acceptSessionFromUrl(rawSession) {
      return saveSession(rawSession);
    },

    async signOut() {
      const stored = await storage.get([SESSION_STORAGE_KEY]);
      const session = stored[SESSION_STORAGE_KEY];
      await storage.remove([SESSION_STORAGE_KEY]);
      if (session?.access_token) {
        try {
          await request("/auth/v1/logout", {
            method: "POST",
            bearerToken: session.access_token
          });
        } catch {
          // Local session is already cleared
        }
      }
      return { ok: true };
    },

    async deleteAccount() {
      const session = await this.getSession();
      if (!session?.access_token) {
        throw new Error("You must be signed in to delete your account.");
      }

      return withActionLock(`delete:${session.user?.id || "current"}`, async () => {
        await request("/functions/v1/delete-account", {
          method: "POST",
          bearerToken: session.access_token
        });
        await storage.remove([SESSION_STORAGE_KEY, COOLDOWN_STORAGE_KEY]);
        return { deleted: true };
      });
    }
  };
}
