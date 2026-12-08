import { launch, shot, openEditor, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
await page.locator(".pdf-empty-primary").click();
const b = page.locator(".pdfme-designer-plugin-text"); await b.waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
const bb = await b.boundingBox();
await page.mouse.move(bb.x + 10, bb.y + 10); await page.mouse.down(); await page.mouse.move(400, 200, { steps: 10 }); await page.mouse.up();
await page.waitForTimeout(500);
await page.locator(".toolbar_box .logo").click();
await page.waitForTimeout(500);
console.log("discard dialog:", await page.locator(".overwrite-dialog").innerText().catch(() => "NONE"));
await shot(page, "10_discard_dialog");
await page.locator(".overwrite-button--secondary").click();
// beforeunload?
const hasBU = await page.evaluate(() => typeof window.onbeforeunload);
let dlg = null; page.on("dialog", d => { dlg = d.type(); d.dismiss(); });
await page.reload().catch(() => {}); await page.waitForTimeout(500);
console.log("beforeunload prompt on reload with unsaved work:", dlg);
await browser.close();
