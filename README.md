# Krikbuzz Live
Live cricket match centre with AI. Node, Express, ws, MongoDB, Gemini.

**Live:** https://krikbuzz-live-9d1b.onrender.com

## Setup
Node 20.6+

    npm install
    cp .env.example .env     # fill in values
    node --env-file=.env server.js
    npm test

`.env.example` lists all variables: MONGODB_URI, JWT_SECRET, GEMINI_API_KEY, GEMINI_MODEL, ADMIN_EMAIL, ADMIN_PASSWORD.

## Test logins
- Fan: `fan@krikbuzz.dev` / `FanDemo123`
- Admin: seeded from ADMIN_EMAIL and ADMIN_PASSWORD (not stored in the repo)

## Feature status
| Feature | Status |
|---|---|
| M1 Auth and roles | Done |
| M2 Live feed and scorecard | Done |
| M3 WebSocket and replay | Done |
| M4 Predictions and leaderboard | Done |
| M5 Chat, rate limit, moderation | Done |
| M6a AI commentary | Partial: AI line at most every 15 s (free quota), template otherwise |
| M6b Ask the match | Partial: team-level questions only; refuses the rest |
| M7 Product quality | Basic responsive UI and accessibility |
| G1 Redis, G2 innings summary, bonus | Not done |
| Tests | Unit tests for scoring; no API contract tests |

## AI usage log
| Tool | Used for |
|---|---|
| Claude | Generated the initial codebase and these docs; helped debug MongoDB DNS, Gemini 429 and duplicate ball sequence errors |
| Me | Atlas, Gemini and Render setup, applying fixes, manual testing, deployment |
| Gemini (in the app) | Commentary, question intent classification, chat moderation |
