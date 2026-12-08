# Findings: editor (main web app in a headless browser)

Tested on 2026-11-22, 20:55–21:30 CET, against http://localhost:5178 (test stack, schema `e2e_test`), using headless Chromium through Playwright.
- Scripts: `testing/e2e/t*.mjs` (shared helpers in `editor_lib.mjs`; read-only DB helper `q.sh`).
- Evidence: screenshots, logs (`*.log.json`) and downloaded PDFs are in `testing/runs/editor/`.
- Mock addresses: `editor-*@mock.test`.

Note: `backend/routes/auth_routes.py` changed on disk at 21:25 while I was testing (session_version, password length check on register). The running gunicorn (started 20:59) still serves the old code. So editor-6 and editor-7 below describe the running stack. They must be re-checked after a restart.

## Worked

- **UC1 Landing**
  - The page loads in about 0.1 s (about 135 KB).
  - The hero typewriter goes "MitID" → erased at about 4.5 s → "Svensk BankID", with no layout shift.
  - The Features, Signing, Security and FAQ nav links scroll to their sections, and the FAQ `<details>` open.
  - "Open editor", "Open eidasign" and "Get started" all open the editor (about 0.5–0.9 s).
  - The eidasign logo leads back to the landing page.
  - At 375 px the landing page has no horizontal scroll.
  - Screenshots: `01_landing*.png`.
- **UC2 Make a PDF from scratch**
  - With New (pdfme): I dragged in text and typed "Hello eidasign contract", plus a rectangle, a line and a signature field. I drew a signature and uploaded a PNG into an image field.
  - Files → Download PDF gave a valid 1-page PDF. It contains the text, the image, the drawn signature and the shapes (`02_export.pdf`, rendered as `02_export_render.png`).
  - A "PDF exported successfully" popup is shown.
  - The template gallery has 16 templates with rendered previews, and a template opens in the editor (`02_templates.png`, `02_template_opened.png`).
  - The "Discard current changes?" prompt appears when leaving a dirty editor (`10_discard_dialog.png`).
- **UC3 Existing PDF**
  - Upload through Open works and the viewer is ready in about 0.9 s (pdfium wasm is 2 MB).
  - Zoom in/out, Fit page and Fit width work (91% → 127%).
  - Search "pineapple" finds 3 results with page snippets and a highlight (`03_search_results.png`).
  - Annotate → Ink: the annotation is drawn, and the downloaded PDF contains an `/Ink` annotation (`03_annotated.pdf`).
  - Print opens the Print Settings dialog.
  - Tools:
    - Merge (current document plus an upload) gives 4 pages with the correct content.
    - Add page numbers adds "Page n of 4" on every page.
    - Rotate gives 4 pages.
    - Word to PDF gives the .docx text.
    - "Open in viewer" opens the result.
  - Output PDFs were verified with pypdf.
- **UC4 .docx**: only works through Tools → Word to PDF (`03_word.pdf` has the text). Opening a .docx directly is broken (editor-2).
- **UC5 Guest send (1 signer, sanity check off, no approval)**
  - The confirm summary is correct (`05_confirm.png`).
  - `/api/send_contract` returns 202 and the dialog closes.
  - The signer got the SIGNITS mail with a working sign link.
  - The sender got "Follow your contract" with a `/contract-access/...` link.
  - DB: contract 63 has the expected flags.
- **UC6 Validations**: each case shows a clear message.
  - Empty or invalid sender email
  - Missing name
  - Invalid signer email
  - Typo hint "Did you mean name@gmail.com?" (clicking it fixes the address)
  - Duplicate emails, which are case-insensitive and trim spaces (an inline hint on both fields plus a submit error)
  - The 20-signer limit ("+ Add signer" is disabled and the counter shows "20 / 20")
  - Reordering with the arrows and with the mouse grip drag (both verified by the order of the names)
  - The LLM prompt is required
  - A signer password under 6 characters
  - Screenshots: `06_*.png`.
- **UC7 Every option** (3 signers)
  - The confirm summary lists Sequential, "Yes · Sanity check · LLM signing check · Sign same PDF · Password protected", "Every day" reminders, Email me = No, and the LLM instructions. The LLM run was cancelled and not sent.
  - Sent without LLM (contract 75): in the DB, ordering, wait, same-PDF, sanity, password hash, reminders (interval 1) and notify=false all match.
  - Only signer 1 is `awaiting_email` and got the signing-link mail. Signers 2 and 3 are `queued` (correct for sequential order).
  - The signing page asks for the password. A wrong password gives "Wrong password." and the right one unlocks it (`07_b_signpage_*.png`).
  - Order off and approval off (contract 77): all 3 signers got SIGNITS mails immediately.
- **UC8 Account**
  - Register, then auto-login. The toolbar shows the initials and Profile.
  - A logged-in send gives a summary with "Account dashboard" access, and the signer got the mail. The dashboard shows contract 79 with "0 of 1 signed" (`08_dashboard.png`).
  - Profile → DA translates the editor toolbar, menus, send dialog, tool dialogs, templates, dashboard, profile and guide tour (see `08_*_da.txt`). The exceptions are listed under Would be nice.
  - Log out takes the UI back to the "Log in" state, and logging in again works.
- **UC9 Console/network**: no page errors and no failed requests on any page I covered. The only console noise is the expected 401 on `/api/me` for guests (Would be nice #1).
- **UC10 Performance**
  - The editor shell takes about 0.5 s and the PDF viewer about 0.9 s.
  - The pdfme editor takes 2.5–6 s (1.25 MB + 0.56 MB of JS plus designer init). A spinner is shown meanwhile, which is acceptable.

## Needs fixing

### editor-1  **Severity**: blocker
- **Use case / steps**:
  1. Editor → New (or Templates → any template, or a tool result → "Open in editor").
  2. Signature → fill the sender and a signer → Review & send.
- **Expected**: the PDF made in the editor is sent (`getCurrentFile` already renders it through `buildPdfFile`).
- **Actual**: the red error "No document has been selected." appears and you cannot send. Making a PDF from scratch or a template and sending it for signature is impossible, even though the Signature button is shown for these documents.
- **Evidence**: `testing/runs/editor/02_template_send_result.png` (output of `t2_template_send.mjs`).
- **Cause**
  - `src/components/toolbar/signatureDropDown/makeSignature.jsx:283-286` checks `if (!uploadedFile)`.
  - In editor mode `uploadedFile` is always null, because `src/components/document/document.jsx:76-85` calls `setUploadedFile(null)` for the new, edit and template actions.
  - `toolbar.jsx:364` still shows the button (`uploadedFile || newPdf`).
- **Suggested fix**: read `newPdf` from `DocFileContext` and check `if (!uploadedFile && !newPdf)`. Alternatively, drop the check and rely on `getCurrentFile()` throwing. Also use the editor's file name as `title`, since `fileName` is empty for editor documents and the title becomes "Untitled document".

### editor-2  **Severity**: bug
- **Use case / steps**: Editor → Open (or Files → Open) → pick a `.docx` (or a `.png`).
- **Expected**: either the file is shown or converted (for example offer Word to PDF or Images to PDF), or a clear "only PDF files can be opened" message.
- **Actual**: a completely blank content area, and no message. The toolbar shows Signature, Protect, Capture and Fullscreen as if a document were open. Pressing Signature → send would fail with "PDF viewer is not available".
- **Evidence**: `testing/runs/editor/04_docx_open.png` (output of `t4_docx.mjs`). The file chooser `accept` attribute was `null`.
- **Cause**
  - `src/components/toolbar/fileDropDown/openFile.jsx:11-13`: the input has no `accept`.
  - `src/components/document/document.jsx:168-178`: an object URL is only created for `pdf`.
  - `document.jsx:244`: `showStartscreen` is false because `currentFile` is set, so nothing renders.
  - CLAUDE.md still mentions a Word editor through `@extend-ai/react-docx`, but it is no longer in `src/`.
- **Suggested fix**: set `input.accept = ".pdf,application/pdf"`. In `document.jsx`, either reject non-PDF files with a message or route `.docx`, images, `.md` and `.html` to the matching conversion tool. Update CLAUDE.md.

### editor-3  **Severity**: bug
- **Use case / steps**: open `sample.pdf` in the viewer → Files → Download.
- **Expected**: the download is called `sample.pdf`.
- **Actual**: the download is called `09acd9e5-d281-4fa6-a01e-6e22d240ce17.pdf`. The content is correct and includes the annotations.
- **Evidence**: output of `t3_viewer3.mjs` ("download ok 09acd9e5-...pdf").
- **Cause**
  - `src/components/document/pdf_editors/pdfViewer.jsx` passes only `src: config.src` (a `blob:` URL) to EmbedPDF.
  - Download runs EmbedPDF's own `document:export` (`commandsMap.toExport`), which names the file after the blob UUID.
- **Suggested fix**: implement Download as `downloadFile(await getModifiedPDF())`, which already uses `config.fileName`. Alternatively, give EmbedPDF the document name when it opens the document.

### editor-4  **Severity**: ux
- **Use case / steps**: open any multi-page PDF in the viewer and look at the bottom centre.
- **Expected**: the page navigation ("< 1 / 3 >") and the zoom bar are both readable and clickable.
- **Actual**: the custom zoom bar sits on top of EmbedPDF's page-navigation pill. The page count and the "next page" arrow are hidden behind it.
- **Evidence**: `testing/runs/editor/03_search_panel.png`, `03_zoomed.png`, `05_after_send.png`.
- **Cause**: `src/components/document/pdf_editors/pdfViewer.css:3-17`: `.pdf-viewer-zoombar` is at `left:50%; bottom:24px`, which is the same spot as EmbedPDF's page navigation.
- **Suggested fix**: move the zoom bar (for example `bottom: 72px`, or right-aligned), or merge the page navigation into the custom bar and hide EmbedPDF's.

### editor-5  **Severity**: bug
- **Use case / steps**: phone viewport (375×740) → Open eidasign (→ open a PDF).
- **Expected**: every toolbar control is reachable (it collapses into "More" or scrolls).
- **Actual**
  - On the start screen, "Log in" is cut off ("Log").
  - With a PDF open, the toolbar is 544 px wide inside 373 px. "Zoom & panels", "More", the guide "?" and "Log in" are off-screen and cannot be reached. The page does not scroll horizontally, so they are clipped.
- **Evidence**: `testing/runs/editor/01_editor_mobile.png`, `10_mobile_viewer.png`. From `t10_mobile.mjs`: `toolbar_box scrollWidth 402/544 vs clientWidth 373`.
- **Cause**
  - `src/components/toolbar/toolbar.css:115-125`: `nowrap` plus `flex-shrink:0` on every child.
  - `useToolbarOverflow` only collapses the "collapsible" items. Files, Signature, Tools, the zoom menu, the guide and the profile/login are never collapsed.
- **Suggested fix**: below about 480 px, also move Tools and the zoom menu into "More" and show only the "e" icon of the wordmark. Alternatively, as a fallback, set `overflow-x:auto` on `.toolbar_box`.

### editor-6  **Severity**: bug (security)
- **Use case / steps**:
  1. Log in (with or without "Remember me").
  2. Profile → Log out.
  3. `fetch('/api/me')`.
- **Expected**: 401.
- **Actual**: 200 with the user's data. The UI shows "Log in", but the browser is still authenticated. After a reload the user is logged in again.
- **Evidence**: browser `t8_profile.mjs` gives "/api/me after logout: 200". Python check against the running stack:
  ```
  login 200 cookies ['session','remember_token']
  logout 200 set-cookie: session=; Max-Age=0   (no remember_token deletion)
  cookies after ['remember_token']  -> me 200
  ```
  `remember: false` also still left a `remember_token` cookie.
- **Cause**: `backend/routes/auth_routes.py` `logout()` calls `logout_user()` and then `session.clear()`. The clear wipes the `_remember = "clear"` flag that Flask-Login uses to delete the remember cookie in `after_request`, so the cookie survives and logs the user back in.
- **Suggested fix**: call `session.clear()` before `logout_user()`, or delete `remember_token` explicitly on the response. The working-tree version (changed at 21:25, `bump_session_version` in `logout()` plus a version check in `load_user`) should invalidate the old cookie. Restart gunicorn and re-run `t8_profile.mjs` to confirm, and still delete the cookie.

### editor-7  **Severity**: bug
- **Use case / steps**: Log in → Create account → password "short" (5 characters) → Create account.
- **Expected**: rejected. The placeholder says "At least 12 characters", and the profile's change-password route enforces 12.
- **Actual**: `201 Account created`, then logged in (account `editor-short…@mock.test`, user_id 24).
- **Evidence**: output of `t8_short.mjs` (`201 /api/register {"message":"Account created"}`).
- **Cause**: `/api/register` in the running code has no length check. There is also no `minLength` on `#auth-password` in `src/components/auth/Login.jsx:236`.
- **Suggested fix**: the working tree now checks `len(password) < MIN_PASSWORD_LENGTH` in `register()` (verify after a restart). Also add `minLength={12}` on the register password input so the user gets immediate feedback.

### editor-8  **Severity**: ux
- **Use case / steps**: send any contract (guest or logged in) → Send contract.
- **Expected**: a confirmation such as "Contract sent – we emailed you a tracking link", or opening the dashboard.
- **Actual**: the dialog just disappears, with no toast, banner or message. When the dialog is reopened it still holds the previous signers (`07_reopen_after_send.png`), which makes an accidental second send to the same people easy.
- **Evidence**: `testing/runs/editor/05_after_send.png`, `07_reopen_after_send.png`.
- **Cause**: `makeSignature.jsx:493-508` only logs to the console (`console.log("Contract accepted:")`) and calls `setIsOpen(false)`. The signer state is not reset.
- **Suggested fix**: show an `alertDialog` or toast with the next step (guest: "check your inbox for the tracking link"; account: a link to the Dashboard). Reset `signers`, the password and the LLM prompt after a successful send.

### editor-9  **Severity**: ux
- **Use case / steps**: send dialog → leave "Your email address" empty → Review & send.
- **Expected**: the field in question is highlighted or focused, and the error clears once fixed.
- **Actual**
  - "Please provide a valid email address." appears at the bottom of the long modal. The sender field it refers to is scrolled out of view at the top, so it is not clear which email is meant (there are also signer emails).
  - Errors stay after the user fixes the input: "Please enter valid email addresses for all signers." was still shown after correcting the address (`06_g_dup.png`).
- **Evidence**: `testing/runs/editor/06_a_empty.png`, `06_g_dup.png`.
- **Cause**: `makeSignature.jsx:288-326` sets one global `error` string. There is no per-field `aria-invalid` and no focus or scroll. The error is only cleared on the next submit.
- **Suggested fix**
  - Use specific text such as "Please enter your own email address".
  - Focus or scroll the first invalid input and set `aria-invalid`.
  - Clear `error` in `updateSigner` and in the sender `onChange`.

### editor-10  **Severity**: ux
- **Use case / steps**: Log in / Create account modal.
- **Expected**: eidasign branding.
- **Actual**: it says "PDF Pro" with a "P" logo ("New to PDF Pro?", "PDF Pro · Your documents, your workspace").
- **Evidence**: `testing/runs/editor/08_login_modal.png`.
- **Cause**: `src/components/auth/Login.jsx:88, 137, 354, 375`.
- **Suggested fix**: replace with `<Wordmark />` and "eidasign".

### editor-11  **Severity**: ux
- **Use case / steps**: Landing → "Signing" section, step 2.
- **Expected**: the copy matches the current flow, where signers get a link to the signing page and no PDF is attached.
- **Actual**: "Each signer receives the PDF by email, signs it and replies." This is the old Gmail-reply flow, which is now only a fallback.
- **Evidence**: `src/Landing.jsx:75`.
- **Suggested fix**: for example, "Each signer gets a secure link, signs in the browser and sends it back…".

## Would be nice

1. `src/api.js:37` logs `console.error("API error: 401 {}")` on every guest page load because of the expected `/api/me` 401. Skip the log for 401 on `/api/me`, so real errors stand out in the console.
2. The landing page is hard-coded English (`Landing.jsx`), even for users whose language is DA, SV or NO. It is the only untranslated page.
3. The pdfme editor is forced to `lang: "en"` (`pdfEditor.jsx:126`), so "Field List", "Edit Field" and "Bulk update field names" stay English in Danish. pdfme has no Danish, but it could use `de`/`en` per locale, or the labels could be overridden.
4. There is no `beforeunload` guard in the editor. Reloading or closing the tab silently discards an unsaved pdfme design; only the in-app navigation asks.
5. Guest confirm summary: it shows "From x@mail (x@mail)" because the sender name falls back to the email (`makeSignature.jsx:140-141, 362`). Show only the email when no name is known.
6. In the send dialog, text is centred by the inherited `#root { text-align:center }` (`src/index.css:106`). Card titles like "eID" are centred while their subtitles are left-aligned, and the setting labels float centred away from their checkboxes (`05_send_dialog_full.png`). Setting `text-align:left` on `.signature-modal` fixes it.
7. Dashboard status label "I Gang" has odd capitalisation in Danish. "I gang" is expected.
8. In the template gallery and the tool dialogs, the "Signature" toolbar button keeps a permanent dark outline (`toolbar_button--signature`) that looks like a focus ring and could be mistaken for the active tab.
