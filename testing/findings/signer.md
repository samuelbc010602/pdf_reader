# Signer page findings (agent: signer)

Scope: `/sign/<token>` (`src/components/signing/SignPage.jsx`, `SigningViewer.jsx`, `backend/routes/signer_routes.py`).
Contracts were created over HTTP as a guest with `waitForPdfApproval=true` (`testing/runs/signer/helper.py`), and the link was taken from the mock mailbox.
Browser scripts are in `testing/e2e/signer_*.mjs`. Screenshots are in `testing/runs/signer/shots/`. API checks are in `testing/runs/signer/api_tests.py`.
Mock addresses used: `signer-signer1..14@mock.test`.

## Worked

- **UC1, browser happy path:** Add signature → Draw (save, then click to place), New signature → Type, New signature → Upload (generated PNG), plus the Text tool, then "Send signed document" and confirm. The page goes through "Checking your document…" to "Continue to MitID" (link `http://127.0.0.1:5090/signits/sign/9007/1`). Signing at the mock then gives "Signed – thank you!". The PDF stored in the DB (`doc:24`, read with `document_store.load_pdf`) has 4 annotations on page 1: /Ink, /Stamp (typed), /Stamp (uploaded PNG) and /FreeText. Evidence: shots/15-all-added.png, 17-after-submit.png, 18-mitid.png, 19-mock-mitid.png, 19-final.png, case1-received.pdf.png. The Text annotation is clipped, see signer-2.
- **UC2, upload path:** Clicking the "Upload a signed PDF" card opens the file chooser (accept `application/pdf,.pdf`). The file name and size show ("dropped-signed.pdf 1 KB"). "Choose another file" opens the chooser again. "Need the document first? Download the PDF" downloads `Lease 747ed.pdf` (a valid `%PDF-`). Dropping a file anywhere shows the full-page overlay, and dropping switches to upload mode with the file selected. This also works when the file is dropped on the EmbedPDF viewer in browser mode. The submit went through to "Checking your document…". Evidence: shots/20-upload-empty.png, 21-drop-overlay.png, 22-dropped.png, 2-drop-on-viewer.png.
- **UC3, sanity rejections:** Each case shows a red banner with a clear message:
  - unchanged (the downloaded original): "This PDF is identical to the one you received – it hasn't been signed yet…"
  - different document: "This doesn't look like the document you were asked to sign…"
  - 2 pages instead of 1: "…doesn't have the same number of pages…"
  - encrypted: "This PDF is password protected…"
  - PNG renamed to .pdf: HTTP 400, "Please choose a PDF file."
  - 26 MB file: rejected in the browser with "The file is too large (max 25 MB)." The server-side limit does not work, see signer-1.

  Evidence: shots/2-unchanged.png, 2-different.png, 2-pagecount.png, 2-encrypted.png, 2-notpdf.png, 2-big.png.
- **UC4, send with nothing added:** A warning dialog appears: "You haven't signed yet", with "Go back and sign" and "Send anyway". "Go back and sign" and Esc both close it and leave the page unchanged. "Send anyway" leads to the normal confirm dialog, and then the server rejects the submit as "unchanged" with a clear banner. Evidence: shots/4-warning.png, 4-send-anyway-result.png.
- **UC5, password:**
  - The locked page shows only the sender. The title is hidden, `GET /pdf` returns 401, and the browser makes no PDF request.
  - The input is autofocused, and "Open document" is disabled while the field is empty.
  - A wrong password shows "Wrong password.". The 6th attempt shows "Too many wrong attempts. Try again in 15 minutes.", and the correct password then gets 429 while the lock lasts.
  - The correct password (Enter key) unlocks the page, the unlock survives a reload, and a fresh browser context is locked again.

  Evidence: shots/5-locked.png, 5-wrong.png, 5-lockout.png, 5-unlocked-reload.png. Lockout details: see signer-3 and signer-4.
- **UC6, double submit / two tabs:**
  - API: 5 concurrent submits from 5 sessions gave exactly one 202 and four 409s ("This document has already been submitted."), and only one received document was stored.
  - Browser: tab A submitted; tab B then submitted, got the banner "This document has already been submitted.", and refreshed itself to the MitID stage.

  Evidence: shots/6-tab-b.png.
- **UC7, stages:**
  - processing ("Checking your document…"), mitid, done and declined (Decline pressed on the mock page; shows "Signing was declined – Contact … if this was a mistake.") all render.
  - Invalid token, and a token over 128 characters, show "This signing link is invalid or has expired." (API 404).
  - Review (LLM stop) was skipped because it needs Gemini. waiting_turn cannot be reached from a mail link.

  Evidence: shots/17-after-submit.png, 18-mitid.png, 19-final.png, 7-decline-final.png, 7-invalid-bogus.png.
- **UC8, mobile 390x844:**
  - No horizontal overflow (scrollWidth 390).
  - The EmbedPDF dialog fills the screen and is usable.
  - Typed signature → tap to place → send → processing works with touch.
  - The drop overlay appears and disappears on dragleave.
  - The action bar is sticky and stacked.

  Layout issues: see signer-9. Evidence: shots/8-top.png, 8-scrolled.png, 8-sig-dialog.png, 8-mobile-placed.png, 8-drop-overlay.png, 8-upload-mode.png.
- **UC9, Danish:**
  - `<html lang="da">`. Every SignPage/SigningViewer string, aria-label, dialog, banner ("Vælg en PDF-fil.") and password message ("Forkert adgangskode.") is in Danish.
  - The mail subject is "– underskriv venligst".
  - A static check (`testing/runs/signer/check_i18n.mjs`) finds all 88 UI strings in da, sv and no.
  - The EmbedPDF dialog is still English, see signer-6.

  Evidence: shots/9-da-sign.png, 9-da-warning.png, 9-da-banner.png, 9-da-password.png.
- **UC10, keyboard (partly):**
  - Tab order is logical: method radios → Add signature → Draw/Text/Image/Undo/Zoom → viewer → Send.
  - Every control has a visible focus ring, and icon-only buttons have aria-labels.
  - The upload path works fully by keyboard: Enter on the radio opens the chooser, and Enter on Send opens the confirm dialog with focus on "Send".
  - Esc closes the dialog and returns focus to the Send button.
  - The password input has an aria-label, and the error has role=alert.

## Needs fixing

### signer-1. Server accepts uploads over 25 MB (the upload limit is never applied)
- **Severity:** bug (memory/DoS risk; a 26 MB PDF was forwarded to SIGNITS)
- **Steps:** Run `python3 testing/runs/signer/api_tests.py <case>`. It POSTs a 27.3 MB valid PDF to `/api/sign/<token>/submit`.
- **Expected:** 413 with a JSON error. **Actual:** `big26MB: 202 {"stage":"processing"}`. Signer 47 then went to `awaiting_eid_approval` with `received_pdf_path=doc:35`, so the 26 MB file was stored and sent to SIGNITS. The browser check (SignPage.jsx:158) is the only guard, and a direct API call skips it.
- **Cause:** `backend/app.py:13` uses `app.config.setdefault("MAX_CONTENT_LENGTH", 25*1024*1024)`. Flask's default config already contains `MAX_CONTENT_LENGTH: None`, so `setdefault` never applies (verified: Flask 3.1.3, the value stays `None`). `deploy/Caddyfile` has no `request_body max_size` either.
- **Fix:**
  - Set the limit directly: `app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024`, or `if not app.config.get("MAX_CONTENT_LENGTH"): ...`.
  - Register a 413 handler that returns JSON (`{"error": "The file is too large (max 25 MB)."}`) so SignPage can show it.
  - Optionally add `request_body { max_size 26MB }` in the Caddyfile.
  - This affects every upload route (send_contract too), not only the signing page.

### signer-2. Text typed with the "Text" tool is clipped in the submitted PDF
- **Severity:** bug (the signer's typed name and date only partly reach the contract)
- **Steps:** UC1. Click Text, click on the page, type "Signe Signer 22-11-2026", then send.
- **Expected:** The whole text is visible in the submitted PDF. **Actual:** The FreeText annotation is created with a fixed 100x20 pt box. The text wraps to a second line, and the appearance stream clips it:
  `/Rect [94.7 611.4 194.7 631.4]`, AP: `94.71669 611.36908 100 20 re W n … (Signe Signer ) Tj 0 -16.37 Td (22-11-2026) Tj`.
  The rendered PDF shows only "Signe Signer", and the date is missing. While editing, the box shows only "2-11-2026". The default text colour is also red (`.894 .259 .204 rg`), which looks odd on a contract.
- **Evidence:** shots/15-all-added.png, shots/case1-received.pdf.png, testing/runs/signer/case1-received.pdf
- **Cause:** EmbedPDF's default FreeText tool size and colour. `SigningViewer.jsx:237-256` does not override the annotation tool defaults.
- **Fix:** In the PDFViewer config, override the FreeText tool defaults (wider box, e.g. 250x24 pt, or auto-grow to the text; black font colour). Alternatively, after a FreeText annotation is committed, resize its rect to the measured text width. Until then, the hint (SigningViewer.jsx:26) could tell the user to drag the box wider.

### signer-3. After a lockout expires, the next single wrong password locks the link again for 15 minutes
- **Severity:** bug (found by reading the code; I could not wait 15 minutes, and the DB is read-only for me)
- **Steps:** Enter 5 wrong passwords → locked. Wait 15 minutes → enter 1 wrong password.
- **Expected:** The counter starts again from 0 (or the signer has a few more tries). **Actual:** `link_failed_attempts` is only reset when the correct password is entered (`database.py:1262-1267`). `record_failed_link_password` (`database.py:1248-1259`) increments to 6, sees 6 >= 5, and sets `link_locked_until = NOW()+15min` again. From then on, every typo costs another 15 minutes.
- **Cause:** `backend/database.py:1250-1258`, together with `backend/routes/signer_routes.py:128-140`.
- **Fix:** In the UPDATE, use `link_failed_attempts = CASE WHEN link_locked_until IS NOT NULL AND link_locked_until <= NOW() THEN 1 ELSE link_failed_attempts + 1 END`, and apply the same CASE in the lock condition. Alternatively, call `reset_link_password_attempts` in `unlock()` when `locked_until` is set but already in the past.

### signer-4. The 5th wrong attempt says "Wrong password." although it has just locked the link; the lock message is always "15 minutes"
- **Severity:** ux
- **Steps:** UC5 (`node testing/e2e/signer_password.mjs …`). Attempts 1 to 5 all say "Wrong password.", and only the 6th says "Too many wrong attempts…". The user is never warned that the next try will lock the link, and the "15 minutes" text is fixed even when 1 minute is left.
- **Cause:** `signer_routes.py:136-140` always returns "Wrong password." after `record_failed_link_password`, and `signer_routes.py:129-132` uses a fixed text.
- **Fix:** Have `record_failed_link_password` return the new count and lock time. Return 429 with the lock message on the locking attempt, and optionally "N attempts left" when 2 or fewer remain. Compute the remaining minutes from `link_locked_until` (the frontend already translates the message through `t()`).

### signer-5. The EmbedPDF signature dialog does not take or trap keyboard focus, so keyboard-only signing in the browser is impossible
- **Severity:** ux (accessibility)
- **Steps:**
  1. Focus "Add signature" and press Enter. The dialog opens, but focus stays on "Add signature".
  2. Tab moves through the toolbar behind the modal (Draw, Text, Image, Undo, Zoom, the viewer).
  3. Typing after selecting "Type" lands on the "Upload" tab button, not in the name field, so Save stays disabled.
  4. Placing a signature also needs a pointer click; Enter does nothing.
- **Evidence:** shots/10-dialog-focus.png (blue focus ring on the viewer behind the dialog); `node testing/e2e/signer_a11y.mjs` output.
- **Cause:** EmbedPDF's dialog has no focus management. `SigningViewer.jsx:136-141` (`addSignature`) only runs `signature:create`.
- **Fix:**
  - After running `signature:create`, move focus into the dialog (find its first tab or input inside the viewer's shadow root) and restore focus when it closes.
  - Support keyboard placement, e.g. pressing Enter while placing puts the signature in the centre of the current page, which the user can then move.
  - At minimum, make the hint point keyboard users to the upload option.

### signer-6. The signature dialog is English on a Danish (or Norwegian) signing page
- **Severity:** ux (untranslated strings)
- **Steps:** UC9. Create the contract with `language=da` and click "Tilføj underskrift". The dialog shows "Create Signature", "Draw / Type / Upload", "Signature", "Clear", "Color", "Cancel", "Save" and "Click or drag an image here", all in English. The browser tab title is English too ("eidasign – free PDF editing with MitID signatures").
- **Evidence:** shots/9-da-sigdialog.png
- **Cause:** `SigningViewer.jsx:243-245` falls back to `en` because EmbedPDF ships no da/no locale.
- **Fix:** EmbedPDF's i18n plugin accepts custom locales (`I18nPluginConfig.locales: Locale[]`, `node_modules/@embedpdf/plugin-i18n/dist/lib/types.d.ts:23-27`; `registerLocale` also exists). Pass `i18n: { defaultLocale: language, fallbackLocale: "en", locales: [{ code: "da", name: "Dansk", translations: {...} }] }` with at least the signature dialog keys translated for da and no.

### signer-7. The step indicator shows "1 Sign the document" as the current step on the declined, failed and waiting_turn pages
- **Severity:** ux
- **Steps:** UC7, decline at the mock MitID page. The page says "Signing was declined", but the steps show step 1 as current and steps 2 and 3 as not done, which looks like the signer has to start over.
- **Evidence:** shots/7-decline-final.png
- **Cause:** `SignPage.jsx:259`: `{ sign:0, processing:1, review:1, mitid:2, done:3 }[stage] ?? 0`. declined, failed and waiting_turn fall back to 0.
- **Fix:** Hide the `<ol className="sign-steps">` (SignPage.jsx:303-313) for `declined`, `failed` and `waiting_turn`, or give them their own state (no current step).

### signer-8. A rejected file choice leaves the previous file selected ("Ready to send …")
- **Severity:** ux
- **Steps:** In upload mode, choose any file, then choose a file over 25 MB (or a non-PDF by name). The banner says "The file is too large", but the old file is still shown and "Send signed document" would send it.
- **Evidence:** shots/2-big.png (shows notpdf.pdf still selected after the big-file rejection)
- **Cause:** `SignPage.jsx:150-164`: `pickFile` returns early without clearing `uploadFile`.
- **Fix:** Call `setUploadFile(null)` before the early returns. Optionally also clear the file after a 422 from the server, so the bar does not keep saying "Ready to send <rejected file>".

### signer-9. The sticky send bar covers part of the viewer; on mobile the tool row takes 4 rows and is partly hidden under the bar
- **Severity:** ux
- **Desktop (1280x900):** In the first view, the sticky bar covers the lower part of the visible PDF area (y≈815-890). A placement click there landed on the bar, and the signature was not placed. Evidence: shots/01-sign-page.png, 12-placed-draw.png from the first run.
- **Mobile (390x844):** The tool row is 193 px tall: "Add signature" full width, then Draw/Text/Image, then Undo alone, then zoom on its own row. The 109 px tall stacked send bar sits on top of the Undo and zoom buttons in the first view. The hint then takes another 2 lines. Evidence: shots/8-top.png, 8-scrolled.png.
- **Cause:** `SignPage.css:377-393` (`.sign-actionbar` sticky) and the mobile rules at `SignPage.css:559-568`.
- **Fix:**
  - Mobile: keep Undo and zoom on one icon-only row; make the bar compact (button only, or text and button in one row with a smaller font).
  - Add `scroll-padding-bottom` or bottom padding on `.signing-viewer__canvas` equal to the bar height, so the bar never hides a placeable area.

### signer-10. Smaller accessibility issues (axe-core plus manual checks)
- **Severity:** ux
- **Findings:**
  - axe "serious" `aria-prohibited-attr`: `aria-label="eidasign"` on a plain `<span>` (`src/components/Wordmark.jsx:7`). Fix: add `role="img"`, or use visually hidden text.
  - axe "serious" `color-contrast`: inactive step labels `#6b766f` at 13 px on `#f4f4f0` (`SignPage.css:72`). Fix: darken to about `#56615a`.
  - The method radiogroup (`SignPage.jsx:326-353`) uses `role="radio"`, but ArrowRight does not change the selection and both radios are tab stops. Fix: use roving tabindex with arrow keys, or drop the radio roles and use `aria-pressed` buttons.

## Would be nice

- Invalid-link page (SignPage.jsx:85, 271-272): add a line such as "Use the newest email from the sender or contact them". It is a dead end now.
- Announce stage changes (processing → MitID → done) for screen readers: add `aria-live="polite"` on the StatusCard area. Polling changes the page silently.
- Mobile: the texts "drag it onto this page", "Drop your signed PDF here" and "Press Esc to cancel" (SigningViewer.jsx:24) make little sense on a phone. Show touch wording when `(pointer: coarse)`.
- The password page h1 has very tight letter-spacing ("Thisdocumentispasswordprotected" almost runs together; shots/5-locked.png). It reads poorly.
- `POST /submit` without CSRF (for example, an expired session) returns Flask's HTML 400 page. `apiFetch` then shows "Request failed (400)". A JSON CSRF error handler would give a readable message.
- The SIGNITS document title is always Danish with the title in brackets ("Dokument til MitID-signering [...]", `backend/api_handlers/signits_handle.py:58`), even for English contracts. The signer sees it on the MitID page. Consider using the contract language.
- After a successful upload, the "Upload a signed PDF" hint suggests drag-and-drop. Showing a short preview or the page count of the chosen PDF would help the signer check they picked the right file before sending.
