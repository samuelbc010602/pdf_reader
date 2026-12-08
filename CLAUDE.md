# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

A PDF/Word editor (React + Vite frontend) with a Flask backend that runs a contract-signing workflow: a PDF is emailed to each signer, their signed reply is picked up from Gmail, optionally checked (sanity check and/or LLM check), then submitted to SIGNITS for eID signing. Code comments and UI text are partly in Danish.

## Commands

Frontend (repo root):
- `npm run dev` — Vite dev server; proxies `/api` to `http://127.0.0.1:5000`
- `npm run build` / `npm run preview`
- `npm run lint` — oxlint (config in `.oxlintrc.json`)

Backend (run from `backend/`, since imports are relative to that folder, e.g. `from config import *`):
- `redis-server` — Celery broker/result backend (`REDIS_URL`, default `redis://localhost:6379/0`); a source build lives in `backend/redis-stable/`
- `python app.py` — Flask API on port 5000
- `celery -A celery_app.celery worker --loglevel=info`
- `celery -A celery_app.celery beat --loglevel=info` — fires `signing.dispatch_due_signers` every 5s
- `python init_database.py` — creates missing tables. With `INIT_DB_RESET=true` it **drops and recreates all tables** and terminates other DB connections (the test stack sets this for its own schema)

PostgreSQL: database `pdf_reader` on `localhost:5433`, password from `DB_PASSWORD` env var (`backend/.env`). Flask CORS only allows `http://localhost:5177`.

Hosting: `docker-compose.yml` runs the whole stack (Postgres, Redis, gunicorn, Celery worker and beat, Caddy serving the built frontend). `deploy/deploy.sh user@server` rsyncs and starts it; see `deploy/README.md`. Database settings come from `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_NAME`, which default to the local values. With `DEMO_ACCESS_TOKEN` set, the site is private by link (`routes/access_gate.py`, enforced by `forward_auth` in `deploy/Caddyfile`). Signer and guest links stay open.

End-to-end testing: `testing/start-test-stack.sh` starts an isolated copy beside the local demo, so the demo is never touched:
- Postgres schema `e2e_test` (via `DB_OPTIONS`), Redis db 1, API on 5001, site on 5178 (built into `dist-test/`).
- Mock Brevo mailbox and mock SIGNITS/MitID from `testing/mock_services.py` on 5090.
- `testing/stop-test-stack.sh` stops it, and `testing/smoke_test.py` runs one full signing flow.
- Test agents follow `testing/AGENT_BRIEF.md`, use Playwright in `testing/e2e/`, and write their findings to `testing/findings/`.

`/api/send_contract` needs the CSRF token and is rate-limited per IP or user (`rate_limit.py`), so tests send a unique `X-Forwarded-For` header. `test_api/` holds older ad-hoc scripts for Brevo, Cloudflare and Gmail reply testing.

## Backend architecture

- `app.py` registers the blueprints in `routes/`: `auth_routes` (Flask-Login + CSRF), `signatures_routes` (`/api/send_contract`, which is CSRF-exempt) and `dashboard_routes` (`/api/dashboard/...`).
- `database.py` holds all PostgreSQL access as raw psycopg2 functions (no ORM). `init_database.py` is the schema source of truth. `update_signer` only accepts a whitelist of fields, so add new columns there too.
- `api_handlers/gmail_handle.py`: outgoing mail goes through the **Brevo** API. By default signers get a link to the signing page (`send_signing_link`), with no PDF attached. The old flow (`send_pdf_for_signing` with the PDF attached, replies read through the **Gmail API** by `check_for_signed_pdf`) only runs when `EMAIL_REPLY_FALLBACK=true`.
- Signing page: `routes/signer_routes.py` (`/api/sign/<token>`, CSRF protected) plus `src/components/signing/SignPage.jsx` (`/sign/<token>`, routed in `main.jsx`). Tokens come from `signing_service/signer_links.py` (an HMAC of `mail_reference`; only its hash is stored in `link_token_hash`). The optional `contracts.signer_password_hash` gates the page; an unlock is kept in the Flask session. The submit route runs the sanity check synchronously, stores the PDF, moves the signer to `submitting_eid` and queues `signing.process_signer_submission`.
- `api_handlers/signits_handle.py` is the SIGNITS eID API (send, status and download).
- Signing links expire `SIGN_LINK_DAYS` (14) after the latest mail; every send goes through `ensure_sign_link`, which extends the link or, once expired, bumps `link_version` (new token, old one dead). Expired links answer 410, and `POST /api/sign/<token>/renew` mails a new one.
- "Forgot password": `/api/password/forgot` and `/api/password/reset` in `auth_routes.py` (one-time tokens, only the hash in `password_reset_tokens`, 60 minutes). The frontend page is `/reset-password/<token>` (`ResetPassword.jsx`).
- Legal: the pages `/terms`, `/privacy`, `/dpa`, `/subprocessors` and `/cookies` live in `src/legal/` (content in `content.js`, company details in `company.js`). Signup and guest sends require `accept_terms`, and `TERMS_VERSION` (`config.py`) must match `LEGAL_VERSION`. `POST /api/profile/delete` deletes an account.
- Saved templates: users' own reusable PDFs in `user_templates` (`template_store.py`, encrypted with `DOCUMENT_ENCRYPTION_KEY` but its own AAD, and kept apart from `documents` so the purge never touches them). API in `routes/template_routes.py` (`/api/templates`, login required, owner-filtered, 50 per user). UI is the "My templates" tab in `src/components/toolbar/templates/MyTemplates.jsx`. Opening one dispatches `document:request-open`, so it always opens as a new copy. A template can also store a signing setup (`user_templates.settings`: roles, order, reminders, AI check; never names, emails or the signer password, validated by `_clean_settings`). `templates/activeTemplate.js` links the opened File to its template, so `makeSignature.jsx` pre-fills the send dialog. Roles are stored per signer in `contract_signers.signer_role` and shown on the dashboard.
- Ops: `GET /api/health` (`health.py`, Celery heartbeat from `dispatch_due_signers`), `monitor.py` (alert mails), and `deploy/backup.sh` / `restore.sh` (encrypted daily `pg_dump`, 30 days). `TRUSTED_PROXY=caddy` makes `rate_limit.client_ip` trust only Caddy's `X-Forwarded-For`.
- `document_store.py` holds every working PDF AES-256-GCM encrypted in the `documents` table (key: `DOCUMENT_ENCRYPTION_KEY` env var). The `pdf_path`, `sent_pdf_path`, `received_pdf_path` and `signed_pdf_path` columns store a `doc:<id>` reference, not a file path. Never write PDFs to local disk. They are deleted when the contract completes (`cleanup_if_contract_completed`) or by the daily `signing.purge_expired_documents` beat task. Signed contracts are archived by SIGNITS (30 years) and fetched from there on demand.
- `mcp_server/` is an MCP stdio server plus a Gemini wrapper (`llm_wrapper.py`) used for the optional LLM review of received PDFs. `signing_service/mcp_handlers.handle_signer_branch` spawns it as a subprocess and passes only the `doc:<id>` reference. The server reads the PDF from the encrypted `documents` table in memory (no vault on disk), so it needs `DB_PASSWORD` and `DOCUMENT_ENCRYPTION_KEY`, which `llm_wrapper.mcp_server_env` passes explicitly.

### Signing state machine (Celery)

1. `/api/send_contract` queues `signing.send_contract` (`signing_service/branches.py`). This creates the contract and its signer rows. If `waitForPdfApproval` is false, the PDF goes straight to SIGNITS and the email loop is skipped.
2. `request_signer` claims a `queued` signer (sets status to `sending_mail`), emails the PDF and sets the status to `awaiting_email`. When `ordering_matters` is set, only the first signer is started and the next is triggered on completion (`_trigger_next_signer_if_needed`). With `signSamePdf`, the next signer gets the previous signer's signed PDF.
3. Beat → `dispatch_due_signers` (`signing_service/sign_dispatcher.py`) → `claim_due_signers` selects rows whose `next_check_at` is due, using `FOR UPDATE SKIP LOCKED`. It then fans out `check_signer` / `check_contract` tasks.
4. `check_signer` routes on `signer.status` to the `_handle_*_stage` functions in `branches.py`:
   - `awaiting_email`: waits for the signing page submit and only reschedules itself. With `EMAIL_REPLY_FALLBACK` it polls Gmail instead: if the sanity check (`utils.check_empty_pdf`) fails, it calls `update_retries` and re-sends the original PDF. `check_for_signed_pdf(retries=n)` only returns a PDF once more than `n` replies exist, and then returns the newest one.
   - Next, an optional LLM check. A `stop` result moves the signer to `awaiting_user_confirmation` until the dashboard confirms.
   - The PDF is then sent to SIGNITS, which moves the signer to `awaiting_eid_approval`. That stage polls SIGNITS until the status is `completed`, `declined` or `cancelled`.
5. Every stage sets `next_check_at` to reschedule itself. `refresh_contract_status` derives the contract status from the statuses of its signers.

## Frontend architecture

- `src/App.jsx` is the main editor (an EmbedPDF viewer with plugins, plus a Word editor through `@extend-ai/react-docx`). Feature code is in `src/components/{toolbar,document,dashboard,auth}`.
- `src/api.js` (`apiFetch`) fetches a CSRF token from `/api/csrf` and sends credentials. Use it for authenticated calls.
- The `@/` import alias maps to `src/`. `__DEV_MODE__` and `__DEV_SCENARIO__` are compile-time flags defined in `vite.config.js` (see `src/config/devConfig.js`).
- UI is built with Tailwind v4 and shadcn-style components (`components.json`).
