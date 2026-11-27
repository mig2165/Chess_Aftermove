---
name: debug-chesscom-capture
description: >-
  Debug and fix Chess.com live move capture, Shadow DOM move-list scraping,
  castling/figurine parsing, or game-end detection. Use when recording misses
  moves, fails to replay a game, or misses a checkmate/draw/resignation.
---

# Debug Chess.com Move Capture & Game-End Detection

## 1. Locate the Responsible Layer
- **DOM & Shadow DOM observation**: `content.js` (`collectRoots`, `moveNodes` using `[data-ply]`, live game silence)
- **Move notation & replay**: `src/move-capture.js` (`extractMoveTextFromNode`, `replayMoveTexts` with `chess.js`, castling `0-0`/`0-0-0`, figurine symbols, clock/eval stripping)
- **Local rules game-end check**: `src/game-end.js` (`localGameEndResult` for checkmate, stalemate, insufficient material, repetition, fifty-move)
- **Chess.com result banner parsing**: `src/terminal-result.js` (`terminalResultFromTexts`)
- **Recording tab lifecycle**: `background.js` and `src/recording-guard.js`

## 2. Write a Reproduction Test First
1. Inspect `test/analysis.test.js` around the existing `move capture`, `local chess rules`, and `terminal-result` tests.
2. Add a minimal unit test reproducing the failing move list, figurine string, or result text before changing capture/parser logic.
3. Run `npm test` to confirm the new test reproduces the failure.

## 3. Fix & Verify Fair-Play Boundaries
1. Apply the fix in `src/` or `content.js` without adding any live-game overlays, hints, or evaluation UI to `content.js`.
2. Re-run `npm test` and confirm all tests pass.
3. Run `npm run build` so `dist/content.js` and `dist/background.js` reflect the fix.
