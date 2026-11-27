# Privacy Policy for Aftermove — Chess Review

**Last Updated:** November 2026  
**Extension:** Aftermove — Chess Review  
**Developer:** mig2165 (Independent Developer)  
**Repository:** [https://github.com/mig2165/Chess_ai](https://github.com/mig2165/Chess_ai)

---

## 1. Overview & Commitment to Privacy

**Aftermove — Chess Review** is built on a local-first architecture. All core chess features—live game recording, post-game Stockfish 19 analysis, daily Stockfish puzzles, game history, and your blunder deck—work without an account and run locally in your browser.

- **We do NOT track or profile your general browsing activity.**
- **We do NOT sell, rent, or use your data for advertising or creditworthiness.**
- **Account sign-up is completely optional.** If you never sign in, no personal account data is sent to any server.

---

## 2. Information Handled by the Extension

### A. Local Game Data, Puzzles & Preferences (Stays on Your Device)
- **Live Recording & Stockfish Analysis:** When you record a game on Chess.com, Aftermove reads move notations from your active game tab to build a PGN. All Stockfish 19 WebAssembly evaluations, move classifications, daily puzzles, blunder decks, and game history are processed and stored **locally on your device** in `chrome.storage.local`.
- **Settings:** Analysis depth, board/piece themes, sound toggles, and your local Chess.com username preference are stored in `chrome.storage.local`.

### B. Optional Aftermove Account (Supabase Auth)
Creating an Aftermove account is **optional**. If you choose to register, sign in, verify your email, or reset your password inside the extension's **Account / Profile** page:
- **Data Sent to Supabase:** Your **email address**, **password** (transmitted over HTTPS directly to Supabase Auth for hashing/verification; Aftermove never stores your plaintext password), and your optional **linked Chess.com username** are sent to our Supabase project (`https://eldbtxwyceciazaofqxi.supabase.co`).
- **Emails Sent:** Supabase Auth uses your email address solely to deliver account confirmation links, 6-digit one-time login codes (OTP), and password recovery emails that you request.
- **Local Session Storage:** After signing in, Supabase access and refresh tokens are saved in `chrome.storage.local` so you remain signed in across browser restarts. Signing out clears the stored session immediately and revokes the session token on Supabase.
- **What Is NOT Uploaded:** Your recorded PGNs, Stockfish reviews, game history, daily puzzles, and blunder trainer deck remain local in `chrome.storage.local` and are not uploaded to Supabase.

### C. Optional Chess.com Public Game Lookup
- If you manually enter a Chess.com username to fetch your latest public game, your browser requests that player's public game archive directly from `https://api.chess.com`.

### D. Optional AI Coach Feature
- **Strictly Opt-In:** The AI Coach is disabled by default.
- **Your Own API Key:** If you enable it and supply your own OpenAI or Google Gemini API key, the key stays in `chrome.storage.local`. When you ask a post-game question, the completed PGN and engine findings are sent directly from your browser to OpenAI or Google. The extension developer never sees your API key or prompts.

---

## 3. Data Retention & Account Deletion

- **Sign Out:** Click **Sign out** on your Profile page at any time to immediately clear your local session tokens.
- **Permanent Account Deletion:** While signed in, open **Profile → Delete account** inside the extension and confirm deletion. This calls our authenticated `delete-account` Edge Function (`https://eldbtxwyceciazaofqxi.supabase.co/functions/v1/delete-account`) to permanently delete your user record, email, and credentials from Supabase Auth, and optionally wipes all local game history, blunder puzzles, and stats stored in `chrome.storage.local`.
- **Local Data Removal:** Uninstalling the extension removes all data stored in `chrome.storage.local`.
- **Manual Requests:** You may also request account deletion or privacy assistance by opening an issue on GitHub: [https://github.com/mig2165/Chess_ai/issues](https://github.com/mig2165/Chess_ai/issues).

---

## 4. Chrome Permissions & Why They Are Needed

In accordance with the Chrome Web Store Minimum Permissions Policy, Aftermove requests only the permissions required for its features:

- **`activeTab`**: Used when you interact with the extension popup to check whether your active tab is an active or completed Chess.com game.
- **`storage`**: Used to save your engine preferences, local game history, puzzle progress, recorded PGN, and (if signed in) your Supabase authentication session tokens in `chrome.storage.local`.
- **Host Permissions (`https://www.chess.com/*`, `https://chess.com/*`)**: Required for the content script to observe move notations from the Chess.com board interface and detect game completion.
- **Host Permissions (`https://api.chess.com/*`)**: Used only when you request a public game lookup by Chess.com username.
- **Host Permissions (`https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`)**: Used only if you explicitly enable the optional AI Coach with your own API key.
- **Host Permissions (`https://*.supabase.co/*`)**: Used only if you choose to register, sign in, verify your email, update your profile, or delete your optional Aftermove account via Supabase Auth (`eldbtxwyceciazaofqxi.supabase.co`).

---

## 5. Fair Play & Live Play Safety

Aftermove is strictly a **post-game review tool**:
- The Stockfish engine is locked while a live Chess.com game is being recorded.
- The extension never renders overlays, move hints, arrows, or evaluation bars on a live chessboard.

---

## 6. Third-Party Service Providers

Data is transmitted to third-party services only when you use the corresponding feature:
- **Supabase** (optional account authentication & email verification): [Supabase Privacy Policy](https://supabase.com/privacy)
- **Chess.com Public API** (optional public game lookup): [Chess.com Privacy Policy](https://www.chess.com/legal/privacy)
- **OpenAI / Google Gemini** (optional user-key AI Coach): [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy) · [Google Privacy Policy](https://policies.google.com/privacy)

---

## 7. Children’s Privacy

Aftermove is not directed to children under 13 and does not knowingly collect personal data from children under 13.

---

## 8. Changes to This Policy

Revisions to this Privacy Policy will be published in this repository and reflected in our Chrome Web Store listing updates.

---

## 9. Contact

For privacy questions or data deletion requests, open an issue on GitHub:  
👉 [https://github.com/mig2165/Chess_ai/issues](https://github.com/mig2165/Chess_ai/issues)
