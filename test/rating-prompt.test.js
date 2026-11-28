import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  RATING_STORAGE_KEY,
  SNOOZE_DURATION_MS,
  evaluateRatingPromptEligibility,
  getWebStoreReviewUrl,
  recordPositiveMilestone,
  updateRatingPromptChoice
} from "../src/rating-prompt.js";

function createMemoryStorage(initial = {}) {
  const store = { ...initial };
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
    }
  };
}

describe("Chrome Web Store rating prompt scheduling & snooze logic", () => {
  test("builds valid Chrome Web Store review URL for 32-char extension IDs", () => {
    const id = "abcdefghijklmnopabcdefghijklmnop";
    assert.equal(
      getWebStoreReviewUrl(id),
      `https://chromewebstore.google.com/detail/${id}/reviews`
    );
    assert.equal(getWebStoreReviewUrl(""), "https://chromewebstore.google.com");
  });

  test("waits until 2nd review or 3rd solved puzzle, respects 7-day snooze, never prompts during recording, and honors permanent opt-out", async () => {
    let clock = 1_700_000_000_000;
    const storage = createMemoryStorage();

    // 1st review -> too early, do not nag on very first use
    const r1 = await recordPositiveMilestone("review", { storage, now: () => clock });
    assert.equal(r1.shouldPrompt, false);

    // 2nd review -> triggers prompt #1!
    const r2 = await recordPositiveMilestone("review", { storage, now: () => clock });
    assert.equal(r2.shouldPrompt, true);
    assert.equal(storage.store[RATING_STORAGE_KEY].promptShownCount, 1);

    // Immediate subsequent reviews within 7-day snooze -> suppressed
    for (let i = 0; i < 6; i += 1) {
      const r = await recordPositiveMilestone("review", { storage, now: () => clock + 60_000 });
      assert.equal(r.shouldPrompt, false);
    }

    // Advance past 7-day snooze, but while live game recording is active -> suppressed!
    clock += SNOOZE_DURATION_MS + 10_000;
    storage.store.recording = true;
    const blockedByRecording = await recordPositiveMilestone("review", { storage, now: () => clock });
    assert.equal(blockedByRecording.shouldPrompt, false);

    // Unlock recording -> eligible for 2nd occasional prompt
    storage.store.recording = false;
    const secondPrompt = await recordPositiveMilestone("review", { storage, now: () => clock });
    assert.equal(secondPrompt.shouldPrompt, true);
    assert.equal(storage.store[RATING_STORAGE_KEY].promptShownCount, 2);

    // Clicking "Don't ask again" permanently silences future prompts
    await updateRatingPromptChoice("never", { storage, now: () => clock });
    clock += SNOOZE_DURATION_MS * 4;
    for (let i = 0; i < 10; i += 1) {
      const afterOptOut = await recordPositiveMilestone("puzzle", { storage, now: () => clock });
      assert.equal(afterOptOut.shouldPrompt, false);
    }
    assert.equal(evaluateRatingPromptEligibility(storage.store[RATING_STORAGE_KEY], clock), false);
  });
});
