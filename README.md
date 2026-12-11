# Aftermove — Chess Review

A silent Chrome extension for Chess.com game recording, local Stockfish 19 post-game analysis, and daily tactical puzzle training.

## Features

- **Silent Live Game Recorder:** Click **Record this game** on a Chess.com match to capture move notation locally with zero overlays, hints, or evaluation bars. All review and engine controls remain hard-locked until the game reaches a verified ending (rules-based checkmate/draw or Chess.com's result UI).
- **Pro Post-Game Analysis Studio:** Replay any recorded, fetched, or drag-and-dropped PGN with rank/file board coordinates (`a–h` / `1–8`), live captured piece & `+N` material strips, a vertical evaluation bar, and an interactive click-and-drag SVG evaluation timeline graph.
- **Parallel Stockfish 19 WebAssembly Engine:** Analyzes games 100% locally in your browser with multi-worker parallelization, strict harmonic + volatility-weighted accuracy scoring, opening detection, Brilliant/Great/Best/Good/Book/Inaccuracy/Mistake/Miss/Blunder grading, best-move arrows, and 3-move continuation previews.
- **Interactive "What-If" Freeplay:** Play alternate moves from any position with centered legal-move highlights and instant Stockfish evaluation.
- **Daily Stockfish 19 Puzzles & "My Blunders" Trainer:** Forges 10 original, unique-solution tactical puzzles locally every day with progressive hints, puzzle Elo rating, streaks, and an automatic trainer deck built from your own reviewed blunders.
- **Game History & Tactical Reflection:** Privately tracks your last 30 reviewed games on-device with accuracy curves, opening summaries, and recurring mistake habits.
- **Optional Profile & AI Coach:** Optionally create a verified Aftermove account (Supabase Auth with in-app privacy consent and one-click permanent account deletion) or connect your own OpenAI / Google Gemini API key for post-game coaching.

## Privacy & Fair Play

- Read the full [Privacy Policy](PRIVACY.md).
- Aftermove is strictly post-game: the engine and review tabs stay locked while a Chess.com recording is active, and no live assistance is ever rendered on Chess.com.

## Build & Install Locally

Requires Node.js 20+ and npm.

```sh
npm install
npm run setup:engine
npm run build
```

`npm run setup:engine` downloads Stockfish 19 lite single-threaded WASM and its GPLv3 license into `vendor/stockfish/`. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/`.

## Testing & Verification

```sh
npm test
node scripts/verify-puzzles.mjs
```

## Open-Source Notices

- [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) (GPL-3.0) — local Stockfish 19 WebAssembly engine (see `THIRD_PARTY_NOTICES.md`).
- [jhlywa/chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause) — legal move validation and PGN/FEN replay.
