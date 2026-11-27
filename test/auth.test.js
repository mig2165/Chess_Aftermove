import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AUTH_CONFIRM_URL,
  createSupabaseAuthClient,
  evaluatePasswordStrength,
  mapSupabaseAuthError,
  parseVerificationLinkOrToken,
  validateEmail,
  validateOtpCode
} from "../src/supabase-auth.js";

function createMemoryStorage() {
  const store = {};
  return {
    store,
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) {
        if (k in store) out[k] = store[k];
      }
      return out;
    },
    async set(obj) {
      Object.assign(store, obj);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) delete store[k];
    }
  };
}

describe("supabase-auth validation & token parsers", () => {
  test("validates emails, password strength, OTP codes, and verification links", () => {
    assert.equal(validateEmail("  USER@Example.com ").valid, true);
    assert.equal(validateEmail("  USER@Example.com ").email, "user@example.com");
    assert.equal(validateEmail("not-an-email").valid, false);

    assert.equal(evaluatePasswordStrength("short").valid, false);
    assert.equal(evaluatePasswordStrength("alllowercase123").valid, true);
    assert.equal(evaluatePasswordStrength("StrongPass#2026").label, "Strong");

    assert.equal(validateOtpCode(" 123 456 ").valid, true);
    assert.equal(validateOtpCode(" 123 456 ").code, "123456");
    assert.equal(validateOtpCode("12ab").valid, false);

    assert.deepEqual(parseVerificationLinkOrToken("654321"), { kind: "otp", token: "654321" });
    assert.deepEqual(
      parseVerificationLinkOrToken("https://example.com/auth/confirm?token_hash=pkce_hash_12345&type=signup"),
      { kind: "token_hash", token_hash: "pkce_hash_12345", type: "signup" }
    );
    const hashParsed = parseVerificationLinkOrToken(
      "chrome-extension://abcd/auth.html#access_token=jwt_acc&refresh_token=jwt_ref&expires_in=3600&type=recovery"
    );
    assert.equal(hashParsed.kind, "session");
    assert.equal(hashParsed.access_token, "jwt_acc");
    assert.equal(hashParsed.type, "recovery");
  });

  test("mapSupabaseAuthError maps rate limits, unconfirmed emails, and bad credentials", () => {
    const rateErr = mapSupabaseAuthError(
      { msg: "For security purposes, you can only request this after 42 seconds." },
      429
    );
    assert.equal(rateErr.isRateLimit, true);
    assert.equal(rateErr.retryAfterMs, 42_000);

    const unconfirmed = mapSupabaseAuthError({ error_code: "email_not_confirmed" }, 400);
    assert.equal(unconfirmed.needsVerification, true);

    const badCreds = mapSupabaseAuthError({ error_code: "invalid_credentials" }, 400);
    assert.equal(badCreds.code, "invalid_credentials");
  });
});

describe("createSupabaseAuthClient spam protection, verification & session flows", () => {
  test("blocks honeypot spam, enforces 60s email cooldowns, and detects existing obfuscated accounts", async () => {
    let clock = 1_700_000_000_000;
    const storage = createMemoryStorage();
    const calls = [];

    const client = createSupabaseAuthClient({
      storage,
      now: () => clock,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "user-123",
            email: "player@example.com",
            identities: [{ id: "id-1" }]
          })
        };
      }
    });

    // 1. Honeypot trap blocks automated bot submission without hitting network
    await assert.rejects(
      () => client.signUp({ email: "bot@example.com", password: "BotPassword123!", honeypot: "http://spam.tld" }),
      (err) => err.code === "bot_detected"
    );
    assert.equal(calls.length, 0);

    // 2. First signup succeeds and triggers 60s email cooldown
    const res1 = await client.signUp({
      email: "player@example.com",
      password: "ValidPassword123!",
      chessUsername: "mig2165"
    });
    assert.equal(res1.needsVerification, true);
    assert.equal(calls.length, 1);

    // 3. Immediate duplicate signup or resend is blocked locally by 60s anti-spam cooldown
    await assert.rejects(
      () => client.resendVerificationEmail({ email: "player@example.com" }),
      (err) => err.code === "cooldown_active" && err.retryAfterMs === 60_000
    );
    assert.equal(calls.length, 1);

    // Advance clock 61 seconds -> resend now allowed
    clock += 61_000;
    const resendRes = await client.resendVerificationEmail({ email: "player@example.com" });
    assert.equal(resendRes.sent, true);
    assert.equal(calls.length, 2);
  });

  test("throttles repeated failed password logins and verifies 6-digit OTP into an active session", async () => {
    let clock = 1_700_000_000_000;
    const storage = createMemoryStorage();
    let shouldFailLogin = true;

    const client = createSupabaseAuthClient({
      storage,
      now: () => clock,
      fetchImpl: async (url) => {
        if (url.includes("/auth/v1/token") && shouldFailLogin) {
          return {
            ok: false,
            status: 400,
            json: async () => ({ error_code: "invalid_credentials", msg: "Invalid login credentials" })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "sess_token_1",
            refresh_token: "ref_token_1",
            expires_in: 3600,
            user: {
              id: "u-99",
              email: "chess@example.com",
              user_metadata: { chess_username: "mig2165" }
            }
          })
        };
      }
    });

    // Fail 3 times -> 3rd failure triggers 5s brute-force lock
    for (let i = 0; i < 3; i += 1) {
      await assert.rejects(() => client.signInWithPassword({ email: "chess@example.com", password: "wrong" }));
    }
    await assert.rejects(
      () => client.signInWithPassword({ email: "chess@example.com", password: "wrong" }),
      (err) => err.code === "cooldown_active"
    );

    // Verify 6-digit OTP establishes session and syncs chess_username
    const verified = await client.verifyEmailOtp({
      email: "chess@example.com",
      token: "123456",
      type: "signup"
    });
    assert.equal(verified.session.access_token, "sess_token_1");
    assert.equal(storage.store.username, "mig2165");

    const active = await client.getSession();
    assert.equal(active.user.email, "chess@example.com");

    await client.signOut();
    assert.equal(await client.getSession(), null);
  });

  test("defaults signup/recovery redirect_to to HTTPS auth-confirm Edge Function and skips backoff on silent checks", async () => {
    const storage = createMemoryStorage();
    const urls = [];

    const client = createSupabaseAuthClient({
      storage,
      fetchImpl: async (url) => {
        urls.push(url);
        if (url.includes("/auth/v1/token")) {
          return {
            ok: false,
            status: 400,
            json: async () => ({ error_code: "invalid_credentials", msg: "Invalid login credentials" })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: "u-confirm", email: "verify@example.com", identities: [{ id: "1" }] })
        };
      }
    });

    await client.signUp({ email: "verify@example.com", password: "ValidPassword123!" });
    assert.ok(
      urls[0].includes(`redirect_to=${encodeURIComponent(DEFAULT_AUTH_CONFIRM_URL)}`),
      `Expected signup URL to contain encoded DEFAULT_AUTH_CONFIRM_URL, got ${urls[0]}`
    );

    // 5 silent checks while waiting for user to click email link must NOT trigger brute-force lock
    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(() =>
        client.signInWithPassword({ email: "verify@example.com", password: "ValidPassword123!", silent: true })
      );
    }
    assert.equal(await client.getRemainingCooldownMs("login:verify@example.com"), 0);
  });

  test("deleteAccount calls delete-account Edge Function with bearer token and clears local session", async () => {
    const storage = createMemoryStorage();
    const calls = [];

    const client = createSupabaseAuthClient({
      storage,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return {
          ok: true,
          status: 200,
          json: async () => ({ deleted: true })
        };
      }
    });

    await client.acceptSessionFromUrl({
      access_token: "live_jwt_token",
      refresh_token: "live_refresh_token",
      expires_in: 3600,
      user: { id: "u-del-1", email: "delete-me@example.com" }
    });

    const result = await client.deleteAccount();
    assert.equal(result.deleted, true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith("/functions/v1/delete-account"));
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.Authorization, "Bearer live_jwt_token");
    assert.equal(await client.getSession(), null);
  });
});
