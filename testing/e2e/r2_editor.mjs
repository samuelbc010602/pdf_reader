import { launch, shot, openEditor, dumpLog, OUT, openPdf } from "./r2_lib.mjs";
const { browser, page, log } = await launch();
// editor-11 landing copy
await page.goto("http://localhost:5178");
await page.waitForTimeout(1500);
const land = await page.locator("body").innerText();
console.log("landing step2:", (land.match(/[^\n]*(signer|Signer)[^\n]*(link|PDF|reply|replies)[^\n]*/g) || []).slice(0, 5));
await openEditor(page);
// editor-2 docx
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
console.log("accept attr:", await fc.element().getAttribute("accept"));
await fc.setFiles(OUT + "sample.docx");
await page.waitForTimeout(3000);
await shot(page, "ed_02_docx_open");
console.log("after docx dialogs:", await page.locator(".site-dialog, [role=dialog], [role=alertdialog]").allInnerTexts());
console.log("after docx content:", (await page.locator(".content-container").innerText().catch(() => "")).slice(0, 300).replace(/\n+/g, " | "));
console.log("toolbar:", (await page.locator(".toolbar_box").innerText()).replace(/\n/g, " | "));
await page.keyboard.press("Escape");
const okb = page.locator(".site-dialog__button--primary"); if (await okb.count()) await okb.first().click();
await page.waitForTimeout(500);
// open pdf in viewer
await page.goto("http://localhost:5178"); await openEditor(page);
await openPdf(page, OUT + "sample.pdf");
await shot(page, "ed_04_viewer");
const zb = await page.locator(".pdf-viewer-zoombar").boundingBox().catch(() => null);
console.log("zoombar box", zb);
// find page nav in shadow DOM
const nav = await page.evaluate(() => {
  const out = [];
  const walk = (root) => { for (const el of root.querySelectorAll("*")) { if (el.shadowRoot) walk(el.shadowRoot);
    const t = (el.textContent || "").trim(); const al = el.getAttribute && el.getAttribute("aria-label");
    if (al && /page/i.test(al)) { const r = el.getBoundingClientRect(); if (r.width) out.push([al, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]); } } };
  walk(document); return out;
});
console.log("page-nav elements", JSON.stringify(nav));
await page.locator(".pdf-viewer-zoombar").screenshot({ path: OUT + "ed_04_zoombar.png" }).catch(() => {});
await page.screenshot({ path: OUT + "ed_04_bottom.png", clip: { x: 300, y: 650, width: 900, height: 250 } });
// editor-3 download
await page.getByRole("button", { name: "Files" }).click();
await page.waitForTimeout(300);
await shot(page, "ed_03_files_menu");
try {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.getByRole("button", { name: "Download", exact: true }).click()]);
  await dl.saveAs(OUT + "ed_03_dl.pdf"); console.log("download name:", dl.suggestedFilename());
} catch (e) { console.log("DOWNLOAD FAILED", e.message.split("\n")[0]); }
await page.keyboard.press("Escape");
// editor-9 send dialog with empty sender
await page.getByRole("button", { name: "Signature", exact: true }).click();
await page.locator(".signature-modal").waitFor();
await page.locator(".signer-card .signer-name-input").first().fill("X Y");
await page.locator(".signer-card input[type=email]").first().fill("round2-ui-x@mock.test");
await page.getByRole("button", { name: /Review & send/ }).click();
await page.waitForTimeout(600);
await shot(page, "ed_09_empty_sender");
console.log("err:", await page.locator(".signature-error").innerText().catch(() => "none"));
console.log("focused:", await page.evaluate(() => { const a = document.activeElement; return a && (a.outerHTML.slice(0, 160)); }));
console.log("aria-invalid:", await page.locator("[aria-invalid=true]").evaluateAll(es => es.map(e => e.outerHTML.slice(0, 120))));
await page.locator(".guest-access-card input[type=email]").fill("round2-ui-sender-x@mock.test");
await page.locator("#guest-terms").check();
await page.waitForTimeout(300);
console.log("err after fix:", await page.locator(".signature-error").innerText().catch(() => "none"));
// bad signer email then fix
await page.locator(".signer-card input[type=email]").first().fill("bad@");
await page.getByRole("button", { name: /Review & send/ }).click();
await page.waitForTimeout(500);
console.log("err signer:", await page.locator(".signature-error").innerText().catch(() => "none"), "focused:", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
await page.locator(".signer-card input[type=email]").first().fill("round2-ui-x@mock.test");
await page.waitForTimeout(300);
console.log("err after signer fix:", await page.locator(".signature-error").innerText().catch(() => "none"));
await shot(page, "ed_09_after_fix");
await page.keyboard.press("Escape");
dumpLog("ed", log);
console.log("pageerrors", log.pageerrors, "console", log.console, "failed", log.failed);
await browser.close();
