# Chrome Web Store Submission Guide for Aftermove

This document contains all the copy, justifications, and asset references needed to publish **Aftermove — Chess Review** to the Chrome Web Store Developer Dashboard.

---

## 1. Quick File Map (What Was Created)

| Asset | Location | Purpose |
| :--- | :--- | :--- |
| **Production ZIP** | [`aftermove.zip`](file:///c:/Users/migue/Chess_ai/aftermove.zip) | Drag-and-drop upload in the Chrome Developer Dashboard. |
| **Privacy Policy** | [`PRIVACY.md`](file:///c:/Users/migue/Chess_ai/PRIVACY.md) | Policy text to host on GitHub / Notion to get your public URL. |
| **Store Icon** | [`icons/icon128.png`](file:///c:/Users/migue/Chess_ai/icons/icon128.png) | 128×128 px store icon. |
| **Screenshot 1** | [`store-assets/screenshot1-review.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot1-review.png) | 1280×800 px — Full chessboard replay, blunder `‼` badge, best-move green arrow, advantage bar, & annotated move list. |
| **Screenshot 2** | [`store-assets/screenshot2-breakdown.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot2-breakdown.png) | 1280×800 px — Post-game match banner, player CAPS accuracies, & White vs. Black move quality breakdown table. |
| **Screenshot 3** | [`store-assets/screenshot3-freeplay.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot3-freeplay.png) | 1280×800 px — Interactive Freeplay ("What-If") mode with legal move highlights & live Stockfish evaluation. |
| **Screenshot 4** | [`store-assets/screenshot4-continuation-coach.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot4-continuation-coach.png) | 1280×800 px — Move explanation card, 3-move Best Continuation sequence preview, & Coach’s notes. |
| **Screenshot 5** | [`store-assets/screenshot5-reflection.png`](file:///c:/Users/migue/Chess_ai/store-assets/screenshot5-reflection.png) | 1280×800 px — Tactical Reflection, Elo pattern clusters & multi-game habit tracking. |
| **Promo Tile** | [`store-assets/promo-440x280.png`](file:///c:/Users/migue/Chess_ai/store-assets/promo-440x280.png) | 440×280 px — Small promotional card for Chrome Web Store search. |

---

## 2. Store Listing Copy (Copy & Paste)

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

Aftermove is a silent Chess.com companion that privately records your games and opens an instant, post-game engine review powered by Stockfish running directly on your computer.

KEY FEATURES

• Automatic Game Detection: Aftermove observes your game on Chess.com without any noisy overlays or popups during live play. The moment your game concludes, it detects the result and prepares your review.
• 100% Local Stockfish Review: Your moves stay on your device. Stockfish 19 WebAssembly analyzes every position locally with zero subscription fees.
• Best Move Arrows & Continuation Sequences: Whenever a suboptimal move is played (from an inaccuracy to a blunder), Aftermove automatically displays the best engine alternative on the board, along with an interactive 3-move preview sequence showing how the game would have unfolded.
• Player Accuracies & Side-by-Side Breakdown: View White vs. Black accuracy percentages (CAPS) and an intuitive side-by-side move quality breakdown comparing Brilliant, Great, Best, Good, Inaccuracies, Mistakes, and Blunders.
• Quick Mistake Navigation: Use on-screen jump buttons or Shift + Arrow keys to navigate directly between blunders and mistakes.
• Interactive Freeplay Analysis: Test alternate moves from any board state to see how Stockfish evaluates your ideas.
• Multi-Worker Parallel Engine: Runs multiple local Stockfish WebAssembly workers in parallel across your CPU cores for faster post-game analysis.
• Daily Stockfish 19 Puzzles: Forge 10 original, unique-solution tactical puzzles locally every day with progressive hints, rating, and daily streaks.
• Personal "My Blunders" Trainer: Automatically turns your biggest missed tactics from reviewed games into playable puzzles you can drill anytime.
• Game History & Accuracy Trends: Privately tracks your last 30 reviewed games on-device with an accuracy curve, trend delta, and top openings summary.
• Optional Aftermove Profile & AI Coach: Optionally create an account with email verification to manage your profile and Chess.com handle (with one-click account deletion anytime), or connect your own OpenAI / Google Gemini API key for post-game coaching.

FAIR PLAY & PRIVACY FIRST

Aftermove is strictly a post-game learning tool. Engine calculations are hard-locked during live games and no live hints or evaluation bars are ever displayed while a match is ongoing. Your games, reviews, and puzzles stay private on your device.
```

### Category
```text
Games
```
*(or **Education** — both match current Chrome Web Store category guidance)*

---

## 3. Privacy Practices Tab (Copy & Paste)

### Single Purpose Declaration
```text
Privately record completed Chess.com games and provide post-game Stockfish engine reviews and tactical puzzle training without live hints.
```

### Permission Justifications
- **`activeTab`**:
  ```text
  Used only when clicking the extension popup to detect if the current active browser tab is an active or completed Chess.com game.
  ```
- **`storage`**:
  ```text
  Used to store local user preferences (analysis depth, sounds, theme), local game history, daily puzzles, blunder decks, recorded game PGNs, and (if the user opts into signing in) Supabase authentication session tokens.
  ```
- **Host Permissions (`https://www.chess.com/*`, `https://chess.com/*`)**:
  ```text
  Required for the content script to record move notation from the Chess.com DOM and detect when a game has completed.
  ```
- **Host Permissions (`https://api.chess.com/*`)**:
  ```text
  Used only when the user manually enters a Chess.com username to fetch their latest public game PGN.
  ```
- **Host Permissions (`https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`)**:
  ```text
  Used only if the user explicitly enables the optional AI Coach feature to send completed game findings for coaching feedback using their own personal API key.
  ```
- **Host Permissions (`https://*.supabase.co/*`)**:
  ```text
  Used only when the user chooses to register, sign in, verify their email, update their profile handle, or permanently delete their optional Aftermove account via Supabase Auth.
  ```

### Data Usage Declarations (IMPORTANT — Must Match Optional Supabase Account)
Because Aftermove offers an optional email/password account via Supabase Auth, **do NOT select "No, I do not collect user data."** Instead declare:

- **Data Collection (Check the applicable boxes)**:
  - **Personally identifiable information** — *Email address* (collected only if the user opts into creating an Aftermove account, used for email verification, OTP login, and password recovery).
  - **Authentication information** — *Passwords and session tokens* (processed via Supabase Auth for optional sign-in; session tokens stored locally in `chrome.storage.local` and cleared on sign-out or in-app account deletion).
- **Certifications (Check all 3 Limited Use certifications)**:
  - [x] I do not sell or transfer user data to third parties, outside of the approved use cases.
  - [x] I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
  - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.
- **Trader Status**: Select **"This is a non-trader account"** (if publishing as an individual developer).
- **Privacy Policy URL**: Paste the public raw/GitHub URL to your updated `PRIVACY.md` (e.g. `https://github.com/mig2165/Chess_ai/blob/main/PRIVACY.md`).
