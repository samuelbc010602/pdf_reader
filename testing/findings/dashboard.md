# Findings: dashboard (sender dashboard + guest contract page)

Tested 2026-11-22 against the test stack (site :5178, mock :5090, schema `e2e_test`).
Scripts: `testing/runs/dashboard/lib.py`, `pdfcheck.py`; Playwright: `testing/e2e/dashboard_*.mjs`.
Screenshots, downloaded PDFs and logs: `testing/runs/dashboard/`.
Test users: `dashboard-usera1@mock.test` (A), `dashboard-userb1@mock.test` (B), `dashboard-userc1@mock.test` (C, Danish); guests `dashboard-guest1..3@mock.test`.

Line numbers in `backend/signing_service/branches.py` moved while I was testing (the file was being edited at the same time), so I give function names as well as lines.

## Worked

1. **Status, progress, chips and history (per-signer flow, `waitForPdfApproval=true`).** Contract #4 has 2 signers in order. The dashboard showed every stage: "0 of 2 signed", then Awaiting Signature / Queued ("Waiting for the previous signer"), then Awaiting MitID with "Resend MitID", then 2 of 2 Completed with timestamps on all 4 timeline steps. The settings grid matched the options sent. Contract number, date and "Signing method: eID" were shown. Screenshots: `uc1-stage1.png`, `uc1-stage2.png`, `uc1-stage3-row.png`. (Direct contracts fail: see dashboard-1.)
2. **Live updates.** No reload happened. The contract list was polled every 4.0 s (gaps of 4094, 3999 and 4002 ms), and "0 of 2" changed to "1 of 2 signed" by itself 10.8 s after the mock MitID sign. Screenshot: `uc2-live-after.png`.
3. **Downloads.** I used the UI menus. "Signed PDF" offers document, proof and full: the document has 2 pages (both signers' versions), the proof is 1 page "Signeringsbevis – Samlet for alle underskrivere", and the full file has 3 pages. Each signer's "Signed version" gives 1, 1 and 2 pages, and its proof says "Signeringsbevis <signer> signed …". All files start with `%PDF-`. Direct contract #5 is also correct through the API (1, 1 and 2 pages). Files: `uc3-*.pdf`, `uc3-direct-*.pdf`. Menu screenshot: `uc3-contract-menu.png`.
4. **Folders.** Create works; creating a folder also opens it. A duplicate name (case-insensitive) gives a 409 with an inline message. Rename works. Moving through the "Move to folder" menu and by drag-and-drop onto a sidebar folder both change `folder_id`. The folder view filters correctly. Deleting a folder that holds a contract shows a confirm dialog, and the contract becomes Unfiled. Search by title, signer name, signer email and contract # works, including the no-match state. The Pending/Completed/Needs action/Failed filters, the signer filter options and sort by title all work. Screenshots: `uc4-*.png`.
5. **Resend after a MitID decline.** The dashboard showed Declined (red chip and timeline) with "Restart with email" and "New MitID request". "New MitID request" opened a confirm dialog, created a new SIGNITS contract (9039 → 9041) and sent a new "Sign with MitID" mail; the timeline then showed "MitID request sent (2×)". "Resend MitID" re-sent the same link (count 3×). After a second decline, "Restart with email" sent a new signing mail and the status went back to Awaiting Signature. Resubmitting and signing completed the contract. Screenshots: `uc5-*.png`.
6. **Reminders** (every 1 "day" = 30 s). Reminder mails arrived at 21:25:29, 21:26:29 and 21:27:29, then stopped at the maximum of 3. The dashboard showed "Next automatic reminder … (n of 3 sent)" and dropped the next time after the third. Log: `uc6-poll.log`; screenshot: `uc6-reminders-row.png`.
7. **LLM check (real Gemini, 2 contracts).**
   - **Instructions not met** ("Dash UC7 LLM stop"): the signer went to `awaiting_user_confirmation`. The dashboard showed "LLM signing check failed for this signer" with Gemini's explanation, an "Awaiting Confirmation" chip and a "Confirm & proceed" button (`uc7-confirm-before.png`). Confirming through the UI moved the signer to `awaiting_eid_approval`, sent a MitID mail and put the signing page on the `mitid` stage. The signer did not submit again (mail_sent_count stayed 1).
   - **Instructions met** ("Dash UC7 LLM pass"): the contract went straight to `awaiting_eid_approval` with a positive llm_status.
8. **Guest sender.**
   - The "Follow your contract" mail contains a `/contract-access/<token>` link.
   - The guest page shows only that contract, with signing progress and the full history (`uc8-guest-1.png`).
   - It refreshed by itself: "Awaiting signature" changed to "Awaiting MitID" (`uc8-guest-live-changed.png`).
   - After completion, all 9 download variants worked from the guest page, with the correct pages (`uc8-*.pdf`, `uc8-guest-done.png`).
9. **Notifications.**
   - Completed: exactly 1 mail each to A (UC5) and guest1 (UC8).
   - Declined: 1 mail per decline event (UC5: 2 declines → 2 mails; direct UC9: 1 mail). None were repeated by polling (checked again several minutes later).
10. **Access control.**
    - User B gets 404 for A's contract PDF, signer PDF, llm, confirm, proceed and resend, and for PATCH/DELETE on A's folder. Moving A's contract returns `moved: 0`, and A's folder_id is unchanged.
    - Logged-out requests get 401 on all `/api/dashboard/*` routes.
    - A guest token only opens its own contract: another contract id, a foreign signer id, or a bogus or truncated token all give 404. POSTs without CSRF get 400.
11. **Danish and mobile.**
    - Danish profile: the whole dashboard is translated (Oversigt, Underskriftshistorik, Underskrevet PDF, Send e-mail igen, "Næste automatiske påmindelse …"), and signer mails are Danish (`uc11-da.png`).
    - Mobile (390 px): there is no horizontal page overflow, and the timeline wraps into 2×2 (`uc11-mobile-signercard.png`, `uc11-mobile-userA-top.png`).
    - The Dashboard entry is under the toolbar's "More / Flere" menu. Folder rename appears after a tap (Chromium).

## Needs fixing

- **ID**: dashboard-1  **Severity**: bug
- **Use case / steps**: Send a contract with `waitForPdfApproval=false` (direct SIGNITS) to 2 signers, open the dashboard, then let the signers sign or decline.
- **Expected**: Signer chips, "x of y signed" and per-signer status/signed time. The code was built for this: `display_signer_status` and `_record_direct_signatures` both say "the signer rows stay 'queued' in the direct flow".
- **Actual**: `contracts_payload` returns `"signers": []`. The row has no progress, no chips and no history, and the signer filter does not list these signers. The "declined" mail for a direct contract says "A signer declined…" (no name) and tells the sender to "send the signing request again … from the signing history", which does not exist for direct contracts.
- **Evidence**: `uc1-stage1.png` and `uc4-3-moved-menu.png` (row "Dash UC1 direct": no chips). DB: `contract_signers` has no rows for contracts 5 and 84. Mail to dashboard-guest3 about "Dash UC9 direct decline".
- **Cause**: `backend/database.py:90` (`create_contract_in_db`) only inserts `contract_signers` rows `if waitForPdfApproval:`. As a result, `_record_direct_signatures` (`backend/signing_service/sign_dispatcher.py:63-73`) has nothing to update.
- **Suggested fix**: Always insert the signer rows (status `queued`; the dispatcher only claims signers in active statuses, and `request_signer` is only called when waitForPdfApproval is true). Then pass the signer name to `notify_sender_of(check_id, "declined", …)` in `check_contract` (`sign_dispatcher.py:~108`) using the SIGNITS signer that declined. Also use a direct-flow wording in the declined mail, with no "signing history" resend hint.

- **ID**: dashboard-2  **Severity**: bug
- **Use case / steps**: Any direct contract. Sign it in mock SIGNITS and watch the dashboard.
- **Expected**: The status updates within a few seconds, like per-signer contracts (the dashboard polls every 4 s).
- **Actual**: The status stays "Pending" for up to 2 minutes. Contract #5 was fully signed at 21:16:5x but only showed Completed at about 21:18:15.
- **Evidence**: DB `signits_next_check_at` = 21:17:59 while now() = 21:17:33. Worker log: `check_contract` runs about every 120 s per contract.
- **Cause**: `claim_due_signers` (`backend/database.py:~451`) sets `signits_next_check_at = NOW() + lease_seconds`. That is `TASK_LEASE_SECONDS = 120` (`backend/config.py:88`), and `check_contract` never sets a shorter next check (unlike signers, which use `EID_POLL_INTERVAL = 5`).
- **Suggested fix**: At the end of `check_contract`, set `signits_next_check_at = now + EID_POLL_INTERVAL` for non-final statuses, or claim contracts with a lease of `EID_POLL_INTERVAL`.

- **ID**: dashboard-3  **Severity**: bug (found by reading the code; not run, to stay within the LLM budget)
- **Use case / steps**: A contract with LLM check and 2 signers. The LLM stops signer 1 and the sender clicks "Confirm & proceed".
- **Expected**: Only signer 1 is released, and signer 2's PDF is still LLM-checked.
- **Actual**: `_handle_awaiting_user_confirmation_stage` calls `update_contract(contract_id, llm_check=False)` (`backend/signing_service/branches.py:520`, inside the function at :501). This turns the LLM check off for the whole contract, so later signers are never checked. On the tested 1-signer contract, the settings grid changed from "LLM check: On" to "Off" after confirming. In addition, `wait_confirmation` is a single flag per contract (`confirm_response`, `backend/routes/dashboard_routes.py:696-718`), so in a parallel contract one confirm releases every signer that is waiting.
- **Evidence**: API after confirming: `"llmCheck": false` for "Dash UC7 LLM stop". Screenshots: `uc7-confirm-before.png` (On) and `uc7-confirm-after.png`.
- **Suggested fix**: Record the approval per signer (for example, a `llm_approved` flag on `contract_signers`, or move the signer straight to `submitting_eid` with skip_llm in the confirm route) instead of clearing `contracts.llm_check` and a contract-wide flag. The confirm route should take a signer_id.

- **ID**: dashboard-4  **Severity**: ux
- **Use case / steps**: A signer is in `awaiting_user_confirmation` (LLM stopped).
- **Expected**: The signer card points to the action that is needed.
- **Actual**: The card says "No action needed right now", right under "Signing is paused. Use 'Confirm & proceed'…". The "Confirm & proceed" button is a plain grey header button that looks the same as "Move to folder".
- **Evidence**: `uc7-confirm-before.png`.
- **Cause**: `src/components/dashboard/dashboard.jsx:1871-1879` shows the hint for every status other than completed/queued/resending.
- **Suggested fix**: Exclude `awaiting_user_confirmation` from that hint, or render a "Confirm & proceed" button in the signer card. Give the header button a primary/warning style.

- **ID**: dashboard-5  **Severity**: ux
- **Use case / steps**: After a MitID decline, click "Restart with email".
- **Expected**: The signer gets a fresh signing request.
- **Actual**:
  - The mail subject is "Reminder: Dash UC5 resend – please sign", which is odd after the signer declined.
  - The card then says "1 earlier email reply was not used (failed sanity check or replaced after a resend)", although the signer used the signing page, not an email reply.
- **Evidence**: mock mail id 242; `uc5-mail-after.png`.
- **Cause**: `resend_signer_task` kind=mail calls `request_signer(..., reminder=True)` (`backend/signing_service/branches.py:~700-705`). The text is at `dashboard.jsx:1785-1789`.
- **Suggested fix**: Pass `reminder=False` (or a "restart" subject) when the previous status was `declined`. Reword the rejected-replies text to "earlier submitted PDF…" when `EMAIL_REPLY_FALLBACK` is off.

## Would be nice

- The settings grid in the history has 7 cells in a 6-column grid, so a large empty grey block fills the second row (`uc1-stage3-row.png`). Use auto-fill columns or span the last cell.
- Contract titles and "Your contracts" are centred with an odd indent next to the left-aligned meta line (all screenshots). Left-align them for scannability.
- When a contract is in a folder, its action buttons wrap below the meta line, unlike other rows (`uc4-3-moved-menu.png`).
- Status labels are title-cased in Danish ("I Gang", "Afventer Underskrift"), which is unnatural. Use sentence case for da/sv/no.
- "Its 1 contracts are kept…" in the delete-folder dialog: handle singular and plural.
- Reminders only go out on the 60 s beat, so the "Next automatic reminder" time can already be in the past for up to a minute (seen with a 30 s "day"). This does not matter in production, but the UI could say "due now".
- The declined/completed mail for logged-in senders links to the site root (landing page), not to the dashboard or contract. A guest's declined mail says "use the private link from the first email" instead of including it again.
- `/api/dashboard/*` returns HTML 401/400 pages. JSON errors would be easier for `apiFetch`.
- Folder rename/delete buttons only appear on `:hover` / `:focus-within` (`dashboard.css:1392-1404`). On iOS Safari, tapping a button does not focus it, so they may be unreachable. Show them on the selected folder on touch devices.
- After a failed folder create (duplicate name), the input loses focus because it is disabled while busy, so Escape does nothing until the user clicks back into it.
- The combined proof page labels signers "Underskriver n" in Danish even for English contracts (`dashboard_routes.py:604`).
- The backend does not fall back to the logged-in user's email when the `mail` form field is empty. The UI always sends it, but `send_contract` could use `current_user.mail` for robustness (otherwise `notify_sender` silently does nothing).
