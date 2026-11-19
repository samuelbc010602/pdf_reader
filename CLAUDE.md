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
- `celery -A celery_app.celery beat --loglevel=info` — fires `signing.dispatch_due_signers` every 10s
- `python init_database.py` — **drops and recreates all tables** (`delete_first = True`) and terminates other DB connections

PostgreSQL: database `pdf_reader` on `localhost:5433`, password from `DB_PASSWORD` env var (`backend/.env`). Flask CORS only allows `http://localhost:5177`.

There is no automated test suite. `test_api/` holds ad-hoc scripts for Brevo, Cloudflare and Gmail reply testing.

## Backend architecture

- `app.py` registers the blueprints in `routes/`: `auth_routes` (Flask-Login + CSRF), `signatures_routes` (`/api/send_contract`, which is CSRF-exempt) and `dashboard_routes` (`/api/dashboard/...`).
- `database.py` holds all PostgreSQL access as raw psycopg2 functions (no ORM). `init_database.py` is the schema source of truth. `update_signer` only accepts a whitelist of fields, so add new columns there too.
- `api_handlers/gmail_handle.py`: outgoing mail goes through the **Brevo** API (`send_pdf_for_signing`) and incoming replies are read through the **Gmail API** (`check_for_signed_pdf`). Replies are matched by sender plus `[REF:<mail_reference>]` in the subject.
- `api_handlers/signits_handle.py` is the SIGNITS eID API (send, status and download).
- `mcp_server/` is an MCP stdio server plus a Gemini wrapper (`llm_wrapper.py`) used for the optional LLM review of received PDFs. `signing_service/mcp_handlers.handle_signer_branch` spawns it as a subprocess.

### Signing state machine (Celery)

1. `/api/send_contract` queues `signing.send_contract` (`signing_service/branches.py`). This creates the contract and its signer rows. If `waitForPdfApproval` is false, the PDF goes straight to SIGNITS and the email loop is skipped.
2. `request_signer` claims a `queued` signer (sets status to `sending_mail`), emails the PDF and sets the status to `awaiting_email`. When `ordering_matters` is set, only the first signer is started and the next is triggered on completion (`_trigger_next_signer_if_needed`). With `signSamePdf`, the next signer gets the previous signer's signed PDF.
3. Beat → `dispatch_due_signers` (`signing_service/sign_dispatcher.py`) → `claim_due_signers` selects rows whose `next_check_at` is due, using `FOR UPDATE SKIP LOCKED`. It then fans out `check_signer` / `check_contract` tasks.
4. `check_signer` routes on `signer.status` to the `_handle_*_stage` functions in `branches.py`:
   - `awaiting_email`: polls Gmail. If the sanity check (`utils.check_empty_pdf`) fails, it calls `update_retries` and re-sends the original PDF. `check_for_signed_pdf(retries=n)` only returns a PDF once more than `n` replies exist, and then returns the newest one.
   - Next, an optional LLM check. A `stop` result moves the signer to `awaiting_user_confirmation` until the dashboard confirms.
   - The PDF is then sent to SIGNITS, which moves the signer to `awaiting_eid_approval`. That stage polls SIGNITS until the status is `completed`, `declined` or `cancelled`.
5. Every stage sets `next_check_at` to reschedule itself. `refresh_contract_status` derives the contract status from the statuses of its signers.

## Frontend architecture

- `src/App.jsx` is the main editor (an EmbedPDF viewer with plugins, plus a Word editor through `@extend-ai/react-docx`). Feature code is in `src/components/{toolbar,document,dashboard,auth}`.
- `src/api.js` (`apiFetch`) fetches a CSRF token from `/api/csrf` and sends credentials. Use it for authenticated calls.
- The `@/` import alias maps to `src/`. `__DEV_MODE__` and `__DEV_SCENARIO__` are compile-time flags defined in `vite.config.js` (see `src/config/devConfig.js`).
- UI is built with Tailwind v4 and shadcn-style components (`components.json`).
