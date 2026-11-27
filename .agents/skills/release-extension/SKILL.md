---
name: release-extension
description: >-
  Package Aftermove for Chrome Web Store release. Use when bumping the extension
  version, building dist/, regenerating aftermove.zip, or preparing a store upload.
---

# Release Aftermove Extension

Follow these steps in order whenever packaging a new Chrome Web Store build.

## 1. Bump Version
1. Read `manifest.json` and `package.json`.
2. Ask or confirm the target version if unclear, or increment the patch version in both `manifest.json` and `package.json` so `"version"` is strictly greater than the last published Chrome Web Store version.

## 2. Run Verification
1. Run `npm test` and confirm all suites pass with 0 failures.
2. If `src/puzzle-generator.js` or `src/engine-logic.js` changed since the last release, run `node scripts/verify-puzzles.mjs` and confirm all forged puzzles pass Stockfish verification.

## 3. Build & Verify Bundle Contents
1. Run `npm run zip` (runs `scripts/build.mjs` and compresses `dist/*` into `aftermove.zip`).
2. Confirm `dist/` includes:
   - `manifest.json` (with the new `"version"` and `"wasm-unsafe-eval"` in `content_security_policy.extension_pages`)
   - `popup.html`, `popup.css`, `popup.js`
   - `review.html`, `review.css`, `review.js`
   - `puzzles.html`, `puzzles.css`, `puzzles.js`
   - `content.js`, `background.js`
   - `vendor/stockfish/stockfish-19-lite-single.js`, `vendor/stockfish/stockfish-19-lite-single.wasm`, and `vendor/stockfish/stockfish.wasm`
3. Confirm `aftermove.zip` was updated with the current timestamp.

## 4. Store & Privacy Sync Check
- If `permissions`, `host_permissions`, or major user-facing features changed, update `PRIVACY.md` and `CHROMEWEBSTORE.md` to match.
