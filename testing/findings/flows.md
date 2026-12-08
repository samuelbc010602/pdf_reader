# Findings: flows (signing state machine, end to end over HTTP)

Scripts: `testing/runs/flows/lib.py` and `testing/runs/flows/cases.py` (`python3 cases.py 1 2 3 ...`).
Raw output: `testing/runs/flows/case1_3.out`, `batch2.out`, `batch3.out`, `case11.out`.
For every case the script checked the signer mails (subject, language, link, no attachment), the
`/api/sign/<token>` stages, the mock SIGNITS contracts, contract and signer statuses (through the guest
`/api/contract-access/<token>/contracts` link and the `e2e_test` DB), the sender mails, and the rows left in
`e2e_test.documents`.

## Worked

- **UC1, direct flow, 1 signer, eid.** The SIGNITS contract is created at once (9004). The working PDF is deleted straight after the send (0 documents). After the mock sign the contract becomes `completed`, the sender gets "All signatures collected", and 0 documents are left. This took about 2 min, see flows-2. The guest view shows no signers, see flows-1.
- **UC2, direct flow, 3 signers, sign_method "mail".** One SIGNITS contract holds all 3 signers (order 1-3, `sign_method: "mail"`). Each signer gets the SIGNITS "[SIGNITS] Underskriv" mail (no attachment). The contract stays `pending` until the 3rd signature and then becomes `completed`, 101 s after the last MitID. The sender completed mail arrives and 0 documents are left. Inside the app, "mail" behaves exactly like "eid": the value is only passed on to SIGNITS (see "Would be nice"). The signer list is empty, see flows-1.
- **UC3, approval flow, 1 signer, sanity check on.**
  - The mail has subject "<title> – please sign", one `/sign/` link and no attachment.
  - The page stage is `sign`, and the downloaded PDF is byte-identical to the upload.
  - These submits are rejected with 422 and a readable reason: unchanged PDF (`unchanged`), a different document (`different_document`) and 2 pages (`page_count_mismatch`).
  - A changed PDF gets 202. A second submit gets 409.
  - The stage then moves to `mitid`, and `sign_url` equals the SIGNITS sign URL. The "Sign with MitID" mail arrives.
  - After the mock sign: stage `done`, contract `completed`, the sender gets the completed mail, 0 documents are left, and `/pdf` returns 409.
- **UC4, approval flow, 3 signers, no order.** All 3 mails arrive at once. The signers submitted in random order (2, 1, 3). The contract stayed `in_progress` after the 1st and 2nd signer and became `completed` after the 3rd. Exactly one completed mail was sent and 0 documents were left. A concurrent variant (UC4b: all 3 submit and MitID-sign at the same moment) also completed with exactly one completed mail (but see flows-5).
- **UC6, ordered + signSamePdf.**
  - Signer 2's downloaded PDF contains "Signed: signer1".
  - Signer 3's PDF contains the text of signers 1 and 2.
  - Neither contains "Signeringsbevis", and both have 1 page.
  - The gating is correct (see UC5), and the contract completed with 0 documents left.
- **UC7, sanity check off.** An unchanged PDF is accepted (202) and the flow completes normally.
- **UC8, MitID decline.**
  - Approval flow: the page shows `declined`, the signer and contract are `declined`, and the sender gets exactly one "Signing declined" mail that names the signer. The guest view offers resend mail/eid, and the 2 working PDFs are kept so a resend is possible.
  - Direct flow: the contract becomes `declined` and one declined mail is sent (it says "A signer", see "Would be nice").
- **UC9, logged-in sender.**
  - Register (201) and login (200) work with the CSRF token.
  - The contract shows on `/api/dashboard/contracts` with the right stats: pending 1, then completed 1.
  - Per-signer status and history (`mail_sent_at` ≤ `email_received_at` ≤ `eid_sent_at` ≤ `signed_at`) are correct at every stage.
  - Progress after signer 1 was `in_progress` with signer 1 `completed` and signer 2 `awaiting_email`.
  - No guest-access mail is sent. The completed mail has the "Open your dashboard" button.
  - The dashboard PDF contains both signed versions plus the combined proof.
  - Another user can see neither the contract nor its PDF (404).
- **UC10, languages (da/sv/no/en).**
  - These are fully translated: the guest-access mail, the signer link mail (subject and body), the page `language` field, the sanity-check error text, the MitID mail, and the sender completed mail.
  - `contracts.language` is stored correctly.
- **UC11, reminders (interval 1 = 30 s).**
  - "Reminder: <title> – please sign" mails arrived at +33 s, +93 s and +154 s, with the same link. They stopped at 3 (`reminder_count=3`, `next_reminder_at=null`).
  - After the submit the counter reset, and the MitID stage sent its own reminders (+69 s and +129 s).
  - Spacing is about 60 s rather than 30 s, because the reminder beat runs every 60 s.

UC5 failed (see flows-3).

## Needs fixing

### flows-1
- **Severity**: bug
- **Use case / steps**: UC1 or UC2. Send with `waitForPdfApproval=false` and 1 or 3 signers. Open the guest link (or the dashboard).
- **Expected**: the contract lists its signers, and each one shows "awaiting MitID" or "completed" as they sign.
- **Actual**: `signers: []` in `/api/contract-access/<token>/contracts` throughout the flow, both pending and completed (contracts 20 and 33). There are no `contract_signers` rows in the DB. As a result:
  - `_record_direct_signatures` (`sign_dispatcher.py:63`) records nothing.
  - The direct decline mail cannot name the signer.
  - `reminders_enabled` has no effect.
- **Evidence**: `case1_3.out` shows "guest before sign: pending []". `batch2.out` shows "after signer 1 signed: contract=pending signers=[]" and "guest view: completed []". `SELECT * FROM contract_signers WHERE contract_id=20` returns 0 rows.
- **Cause**: `backend/database.py:90` only inserts signer rows when the contract uses `waitForPdfApproval` (`if waitForPdfApproval:`). Meanwhile `dashboard_routes.display_signer_status` (`dashboard_routes.py:210`) and the comment in `sign_dispatcher.py:87` both expect rows that "stay 'queued' in the direct flow".
- **Suggested fix**: always insert the signer rows. At the same time, keep direct-flow signers out of the per-signer poll. `claim_due_signers` (`database.py:356-361`) selects `'queued'` signers, so it would claim them every 120 s forever. Add `AND EXISTS (SELECT 1 FROM contracts c WHERE c.contract_id = cs.contract_id AND c.waitForPdfApproval)`, or use a dedicated status such as `direct`.

### flows-2
- **Severity**: bug (ux impact)
- **Use case / steps**: UC1 or UC2. Sign at mock MitID, then watch the contract status.
- **Expected**: the contract shows `completed` (and the sender mail goes out) within about 5-10 s, like the approval flow (`EID_POLL_INTERVAL = 5`).
- **Actual**: it takes up to 120 s. UC2 took 101 s after the last signature, and UC1 took about 2 min (signed 21:15:00, completed 21:17:04).
- **Evidence**: contract 20 had `signits_next_check_at = 21:16:59` right after a check at 21:14:59. The worker log shows `check_contract` running once every 120 s per contract.
- **Cause**: `check_contract` (`backend/signing_service/sign_dispatcher.py:79-104`) never sets `signits_next_check_at`. The only value it gets is the claim lease, `NOW() + TASK_LEASE_SECONDS` (`database.py:451`, `config.py:88` = 120 s).
- **Suggested fix**: at the end of `check_contract`, call `update_contract(check_id, signits_next_check_at=utc_now() + timedelta(seconds=EID_POLL_INTERVAL))`. The field is already whitelisted (`database.py:701`). Also guard against `signits_contract_id` being NULL or `NO_ID`: the beat can claim the contract before `send_to_signits` has stored the id (`branches.py:139-142`).

### flows-3
- **Severity**: bug
- **Use case / steps**: UC5. Ordered contract, `signSamePdf=false`, 3 signers. Signer 1 submits "Signed: signer1" and completes MitID. Signer 2 then opens `/api/sign/<token>/pdf`.
- **Expected**: with `signSamePdf=false`, every signer gets the original uploaded document.
- **Actual**:
  - Signer 2 gets signer 1's signed version, with signer 1's added text (without the proof page).
  - Signer 3 gets signer 2's version: it contains "Signed: signer2" but not signer 1's text.
  - The sanity check for signer N also compares against that previous version.
  - The result is that `signSamePdf=false` behaves like an inconsistent "sign the previous signer's copy".
- **Evidence**: `batch2.out` shows `[case5] signer 2 PDF text: '...Signed: flows-signer1-case5-0724b4@mock.test'` followed by `FAIL signer 2 gets the original PDF`. Signer 3: `'...Signed: flows-signer2-case5-0724b4@mock.test'`.
- **Cause**: `backend/signing_service/branches.py:197-203` (`request_signer`). The `elif signits_contract_id != "NO_ID"` branch downloads the latest SIGNITS PDF of the contract. That id comes from `get_id_from_signer(..., signits=True)` (`database.py:591-607`): the newest signer with a SIGNITS id. This branch runs for every signer after the first, whatever `signSamePdf` says. The signSamePdf case is already handled through `input_pdf_path` (`_trigger_next_signer_if_needed`, `branches.py:636-637`).
- **Suggested fix**: drop the `elif` branch, or only use it when the contract has `signSamePdf` set and no `input_pdf_path` was given. Otherwise use `signer["pdf_path"]`, the original.
- **Related**: `branches.py:235-238` overwrites `contracts.pdf_path` (the original upload) with the PDF sent to the current signer. After that, the "original" is lost for later signers, sanity checks and resends. Keep `contracts.pdf_path` as the original and use only `contract_signers.sent_pdf_path` per signer.

### flows-4
- **Severity**: bug (minor)
- **Use case / steps**: any contract whose `send_contract` task fails (for example a missing `title`, which another agent triggered). Then call `GET /api/signing_status/<task_id>`.
- **Expected**: JSON with `celery_status: FAILURE` and an error message.
- **Actual**: HTTP 500.
- **Evidence**: `api.log` shows `Exception on /api/signing_status/d45acf3a-... TypeError: Object of type RuntimeError is not JSON serializable`.
- **Cause**: `backend/routes/signatures_routes.py:165`. `task.result` is the exception object when the task failed.
- **Suggested fix**: return `str(task.result)` when `task.failed()`. Separately, validate `title` (and `sign_method`) in the route before returning 202. At the moment a missing title gives 202, the worker fails, and the sender is never told.

### flows-5
- **Severity**: bug (minor, data consistency)
- **Use case / steps**: UC4b. Unordered approval flow where 3 signers submit and complete MitID at the same time.
- **Expected**:
  - `contracts.past_contracts` lists each signer's SIGNITS contract once.
  - `contracts.signits_contract_id` is the last one.
- **Actual**:
  - `past_contracts = ['9031','9030','9031']`: 9031 appears twice, and signer 1's 9029 only survives as `signits_contract_id`.
  - The contract-level `signits_contract_id` ended as `9029`, which is not the last one.
  - The dashboard PDF was still correct, because `signer_signits_id` prefers the per-signer id.
- **Evidence**: `batch3.out`, line `[case4b] DB contract: (67, 'completed', '9029', ..., ['9031', '9030', '9031'])`.
- **Cause**: `update_past_contracts` (`database.py:642-670`) appends the contract's *current* `signits_contract_id` instead of the completing signer's own. Meanwhile `update_contract_with_signits_id` (`branches.py:450`) overwrites that same field from concurrently running signers. The resulting sequence depends on the interleaving, and a signer's id can drop out of `past_contracts` entirely. That matters for any code path that still uses the positional fallback in `signer_signits_id` (`dashboard_routes.py:493-501`).
- **Suggested fix**: in the approval flow, append the completing signer's own id: call `update_past_contracts(contract_id, signer["signits_contract_id"], add_to_past_contracts=True)`, and stop writing `contracts.signits_contract_id` per signer. Alternatively, derive the list from `contract_signers.signits_contract_id`.

## Would be nice

- **The "Email signing" option (`sign_method=mail`) does nothing different inside the app.** It is passed straight to SIGNITS, the signer still goes to the same MitID page, and the SIGNITS title still says "Dokument til MitID-signering". The backend also accepts any string. Reason: either make it mean something (and validate it against the values SIGNITS supports) or hide it, so senders know what they are choosing.
- **The direct flow relies on SIGNITS' own invitation mail**, which is Danish only ("[SIGNITS] Underskriv: Dokument til MitID-signering [..]", `signits_handle.py:58`). Reason: the approval flow already sends its own translated Brevo MitID mail because SIGNITS' mail "did not always arrive" (`branches.py:439-440`). The direct flow should do the same for consistency and for da/sv/no.
- **MitID-stage reminders reuse the first invitation unchanged.** They have the same subject "Sign with MitID: …" and the same "Thank you for your signed document" text (`send_eid_invitation`, `branches.py:366`). Reason: a "Reminder:" prefix makes it clear this is a reminder, as the link-stage reminders already do.
- **The reminder beat runs every 60 s** (`sign_dispatcher.py`, `send-due-reminders-every-minute`). With a 1-day interval the real spacing is interval + up to 60 s. Reason: this is harmless in production (days), but it makes the test stack's 30-s day look like 60 s.
- **The declined mail tells the sender to "start over by email"** (`mail_i18n.py:25`, 124, 224, 325). The default flow is now the signing link, and direct-flow contracts have no resend at all. Reason: the instructions are misleading.
- **Direct-flow declined mail says "A signer declined"** (`sign_dispatcher.py:98` calls `notify_sender_of` without `signer_name`). Reason: the declining signer is known from the SIGNITS signer list and could be named.
- **sv and no texts mix "e-legitimation"/"eID" in the link mail with "MitID" in the MitID mail and the declined mail** (`mail_i18n.py:269`, 369 vs the `mitid_*` keys). Reason: MitID is Danish-only, so Swedish and Norwegian readers may be confused.
- **`request_signer` failures are silent** (not reproduced; from reading the code). On a Brevo error, `branches.py:256-267` still sets `awaiting_email`, and that stage only reschedules every 600 s without resending (`branches.py:286-294`). The signer never gets a link unless reminders are on. A queued signer whose `request_signer` task was lost is also claimed forever by `claim_due_signers`, where `check_signer` does nothing for `queued` (`sign_dispatcher.py:61`). Reason: add a "mail not sent" state with retries.
- **Legacy PDFs from the old mail flow are still on disk:** 125 files in `backend/api_handlers/received_emails/` and 26 in `secure_vault/`, dated 19-20 Nov. The test runs created none. Reason: CLAUDE.md says PDFs must never be on local disk, so these leftovers should be deleted.
