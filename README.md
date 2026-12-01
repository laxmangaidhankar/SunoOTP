# SunoOTP — Voice Shield for Rural Citizens

**SunoOTP** is a voice-first OTP verification & scam-shield prototype in **Marathi (`मराठी`)** and **Hindi (`हिन्दी`)** designed for citizens who receive welfare-form assistance (PM-Kisan, Scholarships, Ration eKYC, Crop Insurance) over phone calls from Common Service Center (CSC) operators or Bank Mitras.

## How It Works (3 Steps)

1. **Operator Session & Spoken Handshake (`POST /api/sessions`)**
   - Before calling, the real CSC operator logs the task (e.g., `PM-Kisan eKYC` for `Ramesh Patil`) and receives a memorable spoken passphrase (e.g., `निळा हत्ती ४२` / `Neela Hathi 42`).
   - When the call connects, SunoOTP speaks the operator's identity, purpose, and secret words in Marathi or Hindi. If the caller cannot repeat the secret words, the citizen knows to hang up.
2. **SMS Arrival & Toll-Free / Voice Input**
   - When an English OTP SMS arrives during the call, the citizen can speak it, forward it via the simulated keypad phone (`1800-11-6870`), or test realistic SMS presets.
3. **SMS Risk Verdict & Spoken Alarm (`POST /api/analyze-sms`)**
   - **Calm Green Go-Ahead (`SAFE_PORTAL_OTP`)**: Confirms welfare portal login / eKYC OTPs matching the logged task — no money will be debited.
   - **Urgent Red Alarm (`DANGER_FINANCIAL`)**: Immediately detects bank debits, IMPS/NEFT transfers, or UPI AutoPay mandates, extracts the amount, and speaks an urgent warning in Marathi/Hindi not to share the OTP.
   - **Amber Caution (`SUSPICIOUS_CAUTION`)**: Flags shortened phishing links, account-block threats, or task mismatches.

## Quick Start

Zero external npm dependencies are required (uses built-in Node.js modules, Web Speech API, and Web Audio API).

```bash
# Start the backend & frontend server
node server.js
# or: npm start
```

Open **http://localhost:3000** in Chrome or Edge (for best Marathi/Hindi `speechSynthesis` voices).

## Run Tests

```bash
npm test
```

## Project Structure

- `server.js` — Zero-dependency Node.js HTTP server, REST API, and static file server
- `src/passphrase.js` — Marathi/Hindi spoken passphrase generator and verifier
- `src/smsAnalyzer.js` — Deterministic SMS risk classification & localized verdict script builder
- `src/store.js` — JSON session store (`data/sessions.json`) seeded with a ready-to-demo Ramesh Patil session
- `public/index.html`, `public/styles.css`, `public/app.js` — Split Operator + Citizen Voice Shield UI with simulated keypad phone (`1800-11-6870`), DTMF tones, Web Speech API TTS/STT, and audio alarms
- `tests/smsAnalyzer.test.js` — Unit tests using `node:test`
