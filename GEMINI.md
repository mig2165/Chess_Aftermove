# Aftermove Project Rules

## Fair-Play & Recording Boundaries
- Never bypass or weaken `recording` / `recordingTabId` checks in `chrome.storage.local`.
- Keep `content.js` completely silent during live Chess.com games (no overlays, hints, or evaluation bars).
- Ensure `src/review.js`, `src/popup.js`, and `src/puzzles.js` refuse game analysis, PGN imports, and `Analyze in Review` redirects while a live game recording is active.
- Keep `background.js` and `src/recording-guard.js` cleanup working when the recorded Chess.com tab closes, navigates away, or is lost.

## Build, Manifest & WASM Wiring
- Adding or renaming any HTML, CSS, or entry script requires updating both the static file copy list and the `esbuild` bundle entrypoints in `scripts/build.mjs`.
- Preserve `"wasm-unsafe-eval"` in `manifest.json` (`content_security_policy.extension_pages`) and keep the `stockfish-19-lite-single.wasm` -> `dist/vendor/stockfish/stockfish.wasm` copy in `scripts/build.mjs`.
- Do not add external `host_permissions` unless a feature explicitly requires them, and update `PRIVACY.md` / `CHROMEWEBSTORE.md` if permissions or data flows change.

## Stockfish & Puzzle Forge
- In `src/puzzle-generator.js`, run Stockfish searches with bounded `go nodes N` (not unbounded `go depth`), configure `MultiPV` once on startup, include timeouts with `stop`, and terminate workers on completion or `pagehide`.
- Never fetch or re-introduce external third-party puzzle feeds (`api.chess.com/pub/puzzle`); daily puzzles are forged locally with Stockfish 19 and cached in `chrome.storage.local`.

## Testing & Chrome Web Store Releases
- Run `npm test` after code changes (`test/analysis.test.js`, `test/puzzles.test.js`), and run `node scripts/verify-puzzles.mjs` after changes to `src/puzzle-generator.js` or `src/engine-logic.js`.
- Always bump `"version"` in `manifest.json` (and `package.json`) above the last published Chrome Web Store version before running `npm run zip` to produce `aftermove.zip`.
