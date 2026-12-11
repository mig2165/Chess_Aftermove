# Chrome Web Store Submission & Compliance Guide — Aftermove (`v0.1.10`)

This document contains the up-to-date store listing copy, refreshed screenshots, exact **Privacy Practices** declarations (for resolving **Purple Nickel**), and permission justifications for publishing **Aftermove — Chess Review** (`oddjlhdmdghfcfokbilgbcbpkmnkphif`) in the Chrome Web Store Developer Dashboard.

---

## 1. Resolving Chrome Web Store Violation (`Purple Nickel`)

Follow these exact steps in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole):

1. **Upload the new package:** Upload [`aftermove.zip`](file:///c:/Users/migue/Chess_ai/aftermove.zip) (`v0.1.10`) under **Package → Upload new package**. This version includes an explicit in-app privacy disclosure and required affirmative consent checkbox on Account Sign Up, plus direct Privacy Policy links in the Popup and Account/Profile pages.
2. **Set the canonical Privacy Policy URL (Privacy Practices tab):**
   ```text
   https://github.com/mig2165/Chess_Aftermove/blob/main/PRIVACY.md
   ```
   *(Make sure `main` is pushed to GitHub so this live URL reflects the updated December 2026 policy covering **User Data Collection**, **User Data Handling & Use**, **User Data Storage, Security & Retention**, and **User Data Sharing & Third-Party Disclosure**.)*
3. **Update Data Usage checkboxes (Privacy Practices tab):**
   - Do **NOT** select `"No, I do not collect user data."`
   - Select:
     - [x] **Personally identifiable information** *(optional account email address & linked Chess.com handle)*
     - [x] **Authentication information** *(optional Supabase account password & local session tokens)*
     - [x] **Website content** *(Chess.com move notations & game-end state read locally during user-initiated recording)*
   - Check all **3 Limited Use certifications**:
     - [x] I do not sell or transfer user data to third parties, outside of the approved use cases.
     - [x] I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
     - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.
4. **Update Store Listing assets & copy** from Sections 2 and 3 below, then click **Submit for review**.

---

## 2. Quick File Map (Refreshed for `v0.1.10`)

| Asset | Location | Purpose |
| :--- | :--- | :--- |
| **Production ZIP** | [`aftermove.zip`](file:///c:/Users/migue/Chess_ai/aftermove.zip) | Drag-and-drop upload in the Chrome Developer Dashboard (`v0.1.10`). |
| **Privacy Policy** | [`PRIVACY.md`](file:///c:/Users/migue/Chess_ai/PRIVACY.md) | Hosted live at `https://github.com/mig2165/Chess_Aftermove/blob/main/PRIVACY.md`. |
| **Store Icon** | [`icons/icon128.png`](file:///c:/Users/migue/Chess_ai/icons/icon128.png) | 128×128 px store icon. |
| **Screenshot 1** | [`store-assets/screenshot1-review.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot1-review.png) | 1280×800 px — Pro Analysis Studio: board with coordinates & captured material strips, vertical eval bar, best-move arrow, interactive SVG eval timeline graph, & eye-level move inspector. |
| **Screenshot 2** | [`store-assets/screenshot2-breakdown.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot2-breakdown.png) | 1280×800 px — Post-game match banner, strict White vs. Black accuracy scores, & side-by-side move quality breakdown table. |
| **Screenshot 3** | [`store-assets/screenshot3-freeplay.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot3-freeplay.png) | 1280×800 px — Interactive Freeplay ("What-If") exploration with legal move dots & live Stockfish 19 evaluation. |
| **Screenshot 4** | [`store-assets/screenshot4-puzzles.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot4-puzzles.png) | 1280×800 px — Daily Stockfish 19 Tactical Puzzles studio with 10 original local daily puzzles, progressive hints, Elo rating, streaks, & My Blunders deck. |
| **Screenshot 5** | [`store-assets/screenshot5-reflection.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot5-reflection.png) | 1280×800 px — Tactical Reflection, recurring Elo habit patterns, & game history accuracy trends. |
| **Promo Tile** | [`store-assets/promo-440x280.png`](file:///c:/Users/migue/Chess_ai/store-assets/promo-440x280.png) | 440×280 px — Small promotional tile for Chrome Web Store search. |

---

## 3. Store Listing Copy (Copy & Paste)

### Product Name
```text
Aftermove — Chess Review
```

### Summary / Short Description (75 / 132 chars)
```text
A silent Chess.com game recorder with private, post-game Stockfish reviews.
```

### Detailed Description
```text
The game is over. Now we can talk.

Aftermove is a silent Chess.com companion that privately records your games and opens a full post-game analysis studio powered by Stockfish 19 running locally in your browser—with zero live hints and zero subscription fees.

KEY FEATURES

• Pro Post-Game Analysis Studio: Inspect every move with an above-the-fold chessboard featuring rank/file coordinates (a–h / 1–8), live captured piece & material differential strips (+N), a vertical evaluation bar, and an interactive click-and-drag evaluation timeline graph.
• 100% Local Stockfish 19 Engine: Runs multiple Stockfish 19 WebAssembly workers in parallel directly on your device—no cloud queue, no paywall.
• Strict, Honest Accuracy Scoring: Combines volatility-weighted and harmonic move accuracy so blunders and tactical drops are scored realistically, alongside a full Brilliant, Great, Best, Good, Book, Inaccuracy, Mistake, Miss, and Blunder breakdown.
• Best-Move Arrows & 3-Move Continuation Previews: Automatically highlights the best engine line on every mistake or blunder and lets you step through a 3-move preview sequence directly on the board.
• Interactive "What-If" Freeplay: Test alternate moves from any position with legal-move highlights and instant Stockfish evaluation.
• Daily Stockfish 19 Puzzles: Forge 10 original, unique-solution tactical puzzles locally every day with progressive hints, puzzle Elo tracking, and daily streaks.
• Personal "My Blunders" Trainer: Automatically turns missed tactics from your reviewed games into playable puzzles you can drill anytime.
• Game History & Tactical Reflection: Privately tracks your last 30 reviewed games on-device with accuracy trends, opening detection, and recurring habit feedback.
• Custom Board & Piece Themes + Drag-and-Drop PGN: Switch board palettes and piece styles, jump between mistakes with Shift + Arrow keys, or drag and drop any PGN file.
• Optional Profile & AI Coach: Optionally create a verified Aftermove account to manage your profile and Chess.com handle (with in-app privacy consent and one-click permanent account deletion), or supply your own OpenAI / Google Gemini API key for post-game coaching.

FAIR PLAY & PRIVACY FIRST

Aftermove is strictly a post-game learning tool. Engine calculations, PGN imports, and coaching are hard-locked while a live Chess.com game is being recorded, and no live overlays, hints, or evaluation bars are ever displayed during play. Your recorded PGNs, game history, and puzzles stay private on your device.
```

### Category
```text
Games
```
*(or **Education** — both match current Chrome Web Store category guidance)*

---

## 4. Privacy Practices Tab (Copy & Paste)

### Single Purpose Declaration
```text
Privately record completed Chess.com games and provide post-game Stockfish 19 engine reviews and local tactical puzzle training without live hints.
```

### Permission Justifications
- **`activeTab`**:
  ```text
  Used only when clicking the extension popup to check whether the active browser tab is an active or completed Chess.com game.
  ```
- **`storage`**:
  ```text
  Used to store local user preferences (analysis depth, sounds, board/piece themes), local game history, daily puzzles, blunder decks, recorded game PGNs, optional user-provided AI API key, and (only if the user opts into signing in) Supabase authentication session tokens in chrome.storage.local.
  ```
- **Host Permissions (`https://www.chess.com/*`, `https://chess.com/*`)**:
  ```text
  Required for the content script to read move notation from the Chess.com DOM during user-initiated recording and detect when a game has completed.
  ```
- **Host Permissions (`https://api.chess.com/*`)**:
  ```text
  Used only when the user manually enters a Chess.com username to fetch their latest public game PGN archive.
  ```
- **Host Permissions (`https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`)**:
  ```text
  Used only if the user explicitly enables the optional AI Coach feature and enters their own personal API key to request post-game coaching feedback.
  ```
- **Host Permissions (`https://*.supabase.co/*`)**:
  ```text
  Used only when the user explicitly opts into creating, authenticating, verifying, updating, or permanently deleting an optional Aftermove account via Supabase Auth.
  ```

### Privacy Policy URL & Trader Status
- **Privacy Policy URL**: `https://github.com/mig2165/Chess_Aftermove/blob/main/PRIVACY.md`
- **Trader Status**: Select **"This is a non-trader account"** (if publishing as an individual developer).
