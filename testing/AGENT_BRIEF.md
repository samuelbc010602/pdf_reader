# Brief for test agents (eidasign end-to-end testing)

You are testing a PDF editor + contract-signing web app ("eidasign").
Read `CLAUDE.md` in the repo root for the architecture. Code: React/Vite
frontend in `src/`, Flask + Celery backend in `backend/`.

## Test environment (already running, shared by all test agents)

| What | Where |
|---|---|
| Site (production build) | http://localhost:5178 |
| API (Flask, gunicorn) | http://127.0.0.1:5001 (also reachable via the site at /api/...) |
| Mock mailbox (Brevo stand-in) | http://127.0.0.1:5090/mail (HTML) · `GET /mail/messages?to=<addr>` (JSON, links extracted) · `GET /mail/messages/<id>` |
| Mock SIGNITS / MitID | `GET http://127.0.0.1:5090/signits/mock/contracts` · sign page `/signits/sign/<id>/<n>` (Sign / Decline buttons) · `POST /signits/mock/contracts/<id>/sign?email=<addr>` and `/decline?email=<addr>` |
| Database | PostgreSQL localhost:5433, db `pdf_reader`, **schema `e2e_test`** (read-only queries only; connect with `options="-c search_path=e2e_test"`, password in env var `DB_PASSWORD` from `backend/.env`) |
| Logs | `testing/.test-logs/api.log`, `worker.log`, `beat.log`, `mock.log` |
| Browser automation | Playwright (Chromium) is installed in `testing/e2e/`. Write your scripts there as `.mjs` files (`import { chromium } from "playwright"`), run with `node`, headless. Save screenshots and look at them with the Read tool. |
| Example end-to-end script | `testing/smoke_test.py` (guest sends 1-signer contract → mail → signing page → submit → mock MitID → done) |

Settings of the test stack: emails never leave the machine; SIGNITS is mocked;
`REMINDER_DAY_SECONDS=30` (a reminder "day" is 30 s); the LLM check uses the
real Gemini API (costs money: at most 3 LLM-check contracts per agent).

## Rules (important)

1. **Do not modify application code** (`src/`, `backend/`, `deploy/`, config files).
   Only report. Fixes are made centrally after your report.
   You may create files under `testing/runs/<your-agent-name>/` and `testing/e2e/`.
2. **Never touch the live demo**: ports 5000 and 5177, Redis db 0, database schema
   `public`, `.demo-logs/`, `dist/`, the ngrok/cloudflared processes,
   `~/Desktop/portfolio-links.txt`, and anything outside this repo (another app runs
   on ports 5055/27017/20242: leave it alone).
3. Do not run `deploy/*.sh`, `testing/start-test-stack.sh`, `testing/stop-test-stack.sh`,
   `backend/init_database.py`, `npm run build`, or kill any process you did not start.
4. Use unique mock addresses so agents do not collide:
   `<your-agent-name>-<role><n>@mock.test` (e.g. `flows-signer2@mock.test`).
5. Be thorough: actually run every use case end to end; check emails, page states,
   the dashboard and the database, not just HTTP status codes. When something fails,
   find the cause in the logs/code and point to the file and line.

## Report

Write your report to `testing/findings/<your-agent-name>.md` with these sections:

### Worked
One line per use case that passed end to end.

### Needs fixing
One block per problem:
- **ID**: `<agent>-<n>`  **Severity**: blocker | bug | ux
- **Use case / steps** to reproduce
- **Expected** vs **actual**
- **Evidence**: log lines, HTTP responses, screenshot path
- **Cause** (file:line if found) and **suggested fix**

### Would be nice
Improvements that are not bugs, each with a one-line reason.

Finish by replying with a short summary (counts per section and the top 3 issues).
