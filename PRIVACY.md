# Privacy Policy for Aftermove — Chess Review

**Effective Date:** December 11, 2026  
**Last Updated:** December 11, 2026  
**Extension:** Aftermove — Chess Review (`oddjlhdmdghfcfokbilgbcbpkmnkphif`)  
**Developer:** mig2165 (Independent Developer)  
**Repository:** [https://github.com/mig2165/Chess_Aftermove](https://github.com/mig2165/Chess_Aftermove)  
**Contact & Support:** [https://github.com/mig2165/Chess_Aftermove/issues](https://github.com/mig2165/Chess_Aftermove/issues)

---

## Overview

**Aftermove — Chess Review** ("Aftermove", "we", "our") is a local-first Chrome extension for silent post-game chess recording, local Stockfish 19 analysis, and tactical puzzle training. Core features—live Chess.com recording, post-game engine analysis, daily puzzles, blunder training, and game history—work without an account and run locally in your browser.

This Privacy Policy explains in full detail how Aftermove handles **User Data Collection**, **User Data Handling & Use**, **User Data Storage, Security & Retention**, and **User Data Sharing & Third-Party Disclosure**.

---

## 1. User Data Collection

Aftermove collects or accesses only the minimum data required for the features you explicitly use:

### A. Optional Account & Authentication Data (Collected Only If You Sign Up / Sign In)
Creating an Aftermove account is **completely optional**. If you choose to create an account, sign in, verify your email, or reset your password on the extension's **Account / Profile** page, we collect:
- **Personally Identifiable Information (PII):** Your **email address** and (if you choose to enter it) your **Chess.com username**.
- **Authentication Information:** Your **account password** (transmitted over HTTPS directly to Supabase Auth for cryptographic hashing and verification; Aftermove never stores plaintext passwords) and **authentication session tokens** (access token and refresh token returned by Supabase Auth).

If you do not create an account or sign in, **no account or email data is collected or transmitted**.

### B. Website Content (Chess.com Game Moves — Local Only)
- **Active Game Recording:** When you explicitly click **Record this game** on a Chess.com game page (`https://www.chess.com/*` or `https://chess.com/*`), Aftermove's content script reads chess move notations and game-end status from that tab's DOM solely to build a standard Portable Game Notation (PGN) for post-game review.
- Aftermove does **not** read unrelated webpage content, messages, chat logs, passwords, or pages outside Chess.com.

### C. Local Usage Data, Preferences & Optional Inputs (Local Only)
- **Game Reviews & Training Progress:** Recorded/imported PGNs, local Stockfish analysis results, saved game history (last 30 games), daily Stockfish 19 puzzles, puzzle Elo/streaks, and your "My Blunders" trainer deck.
- **Extension Preferences:** Engine analysis depth, board/piece themes, move sound toggles, and rating-prompt snooze/dismissal state.
- **Optional Public Chess.com Username Lookup:** If you manually enter a Chess.com username to fetch recent public games, that username is used to query Chess.com's public player archive API.
- **Optional AI Coach API Key & Prompts:** The AI Coach is **disabled by default**. If you opt in and provide your own OpenAI or Google Gemini API key, that key and any post-game question you type are processed solely to fulfill your request.

### D. Data We Do NOT Collect
Aftermove does **not** collect:
- General web browsing history, search history, or cross-site tracking data
- Financial, payment, or creditworthiness information
- Health information or precise geolocation data
- Advertising identifiers, analytics, telemetry, or crash tracking data

---

## 2. User Data Handling & Use

All collected or accessed data is handled strictly to deliver Aftermove's single purpose—post-game chess game analysis and tactical improvement:

- **Local Processing by Default:** All live Chess.com move capture, Stockfish 19 WebAssembly evaluation, move classification, accuracy calculation, daily puzzle forging, and blunder extraction are processed **locally inside your Chrome browser**.
- **Account Authentication Handling:** If you opt into creating an Aftermove account, your email address and credentials are used solely to create and authenticate your account, deliver verification links, 6-digit one-time login codes (OTP), and password recovery emails you request, and display your optional linked Chess.com handle in your Profile.
- **Optional Public Lookup Handling:** When you click **Find your latest game**, Aftermove queries `https://api.chess.com` for that player's public game archives and loads the selected PGN into your local review screen.
- **Optional AI Coach Handling:** Only when you explicitly enable the AI Coach, save your own API key, and submit a question on a completed game does your browser transmit that finished game's PGN, engine findings, and your question directly to OpenAI (`https://api.openai.com`) or Google Gemini (`https://generativelanguage.googleapis.com`).
- **In-App Consent & Fair-Play Safeguards:** Before creating an account, Aftermove displays an in-app privacy disclosure and requires affirmative user consent. During any active Chess.com recording, all analysis, AI coaching, and PGN review features are hard-locked so no live assistance is ever provided.
- **Chrome Web Store Limited Use Compliance:** The use of information received from Chrome APIs and user inputs strictly adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including all Limited Use requirements.

---

## 3. User Data Storage, Security & Retention

### A. Where Data Is Stored
1. **On Your Device (`chrome.storage.local`):**
   - Recorded and imported PGNs, saved game history (up to 30 recent games), daily Stockfish 19 puzzles, puzzle stats, blunder decks, engine/theme preferences, optional AI Coach API key, and (when signed in) your Supabase authentication session tokens are stored locally in Chrome's sandboxed extension storage (`chrome.storage.local`).
   - Your PGNs, game history, puzzles, and blunder decks are **not** uploaded to Aftermove or Supabase servers.
2. **Supabase Auth Cloud Infrastructure (Optional Account Only):**
   - If you opt into creating an Aftermove account, your email address, salted/hashed password credentials, email verification state, and optional Chess.com handle metadata are stored by **Supabase Auth** in our dedicated project (`https://eldbtxwyceciazaofqxi.supabase.co`).

### B. Security Protections
- **Encryption in Transit:** All network communication with Supabase Auth (`https://eldbtxwyceciazaofqxi.supabase.co`), Chess.com Public API (`https://api.chess.com`), OpenAI (`https://api.openai.com`), and Google Gemini (`https://generativelanguage.googleapis.com`) is encrypted using HTTPS/TLS.
- **Credential Protection:** Passwords are never stored in plaintext by Aftermove or in `chrome.storage.local`; authentication and password hashing are handled by Supabase Auth. Local session tokens are isolated inside Chrome's per-extension `chrome.storage.local` sandbox and cleared immediately upon sign-out.

### C. Retention & User Deletion Controls
- **Local Data:** Retained in `chrome.storage.local` until you clear your game history in-app, clear extension storage, delete your account with local-wipe enabled, or uninstall the extension (uninstalling removes all local extension storage immediately).
- **Optional Account Data:** Retained in Supabase Auth only while your account remains active.
  - **Sign Out:** Click **Sign out** on the **Profile** page at any time to immediately revoke your session on Supabase and clear local session tokens.
  - **Self-Service Permanent Account Deletion:** While signed in, open **Profile → Delete account** inside the extension and confirm deletion. This invokes our authenticated `delete-account` Edge Function (`https://eldbtxwyceciazaofqxi.supabase.co/functions/v1/delete-account`) to **permanently and immediately delete** your user record, email address, and credentials from Supabase Auth, with an option to simultaneously wipe all local game history, blunder puzzles, and stats on your device.
  - **Manual Deletion Requests:** You may also request account deletion or privacy support at any time via GitHub Issues: [https://github.com/mig2165/Chess_Aftermove/issues](https://github.com/mig2165/Chess_Aftermove/issues).

---

## 4. User Data Sharing & Third-Party Disclosure

**We do NOT sell, rent, lease, or trade user data to third parties.**  
**We do NOT share or transfer user data for advertising, marketing, behavioral profiling, data brokering, or creditworthiness/lending decisions.**

Data is transmitted to third-party service providers **only** when you explicitly invoke the corresponding optional feature:

| Third-Party Provider | Trigger (Always User-Initiated) | Data Transmitted | Purpose & Privacy Policy |
| :--- | :--- | :--- | :--- |
| **Supabase** (`eldbtxwyceciazaofqxi.supabase.co`) | Only when you register, sign in, verify email/OTP, update profile handle, or delete an optional account | Email address, password (for auth), optional Chess.com handle, auth tokens | Optional account authentication, verification emails, and account deletion — [Supabase Privacy Policy](https://supabase.com/privacy) |
| **Chess.com Public API** (`api.chess.com`) | Only when you submit a username in "Find your latest game" | Entered Chess.com username | Fetch publicly available game PGN archives — [Chess.com Privacy Policy](https://www.chess.com/legal/privacy) |
| **OpenAI** (`api.openai.com`) or **Google Gemini** (`generativelanguage.googleapis.com`) | Only if you explicitly enable AI Coach, enter your own API key, and ask a post-game question | Completed game PGN, Stockfish findings, your question, and your own API key | Generate optional post-game coaching responses directly between your browser and your chosen AI provider — [OpenAI Privacy Policy](https://openai.com/policies/privacy-policy) · [Google Privacy Policy](https://policies.google.com/privacy) |

We do not share user data with any other third parties unless strictly required by applicable law.

---

## 5. Chrome Extension Permissions & Justification

Aftermove requests only the permissions required for its core functionality:

- **`activeTab`**: Used only when you open the extension popup to check whether your active tab is an active or completed Chess.com game.
- **`storage`**: Used to persist local settings, game history, daily puzzles, blunder decks, recorded PGNs, and (if signed in) Supabase session tokens in `chrome.storage.local`.
- **Host Permissions (`https://www.chess.com/*`, `https://chess.com/*`)**: Allows the content script to read move notation and game-completion state during user-initiated recording.
- **Host Permissions (`https://api.chess.com/*`)**: Used only when you request a public game archive lookup by Chess.com username.
- **Host Permissions (`https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`)**: Used only when you explicitly enable the optional AI Coach with your own API key.
- **Host Permissions (`https://*.supabase.co/*`)**: Used only when you choose to create, authenticate, verify, manage, or delete an optional Aftermove account via Supabase Auth.

---

## 6. Fair Play & Live Game Integrity

Aftermove is strictly a **post-game review tool**:
- The local Stockfish engine, PGN import, and AI Coach are hard-locked while a live Chess.com recording is active.
- Aftermove never displays overlays, move hints, arrows, or evaluation bars on a live chessboard.

---

## 7. Children's Privacy

Aftermove is not directed to children under the age of 13 (or the applicable age of digital consent in your jurisdiction), and we do not knowingly collect personal data from children. If you believe a child has created an account, please contact us via GitHub Issues so we can promptly delete it.

---

## 8. Changes to This Privacy Policy

We may update this Privacy Policy as Aftermove evolves. Material changes will be published at this URL with an updated "Last Updated" date and reflected in our Chrome Web Store listing.

---

## 9. Contact Us

For privacy questions, data access inquiries, or account deletion requests, please open an issue on GitHub:  
👉 [https://github.com/mig2165/Chess_Aftermove/issues](https://github.com/mig2165/Chess_Aftermove/issues)
