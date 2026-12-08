import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
import fs from "fs";
const { browser, page, log } = await launch();
await openEditor(page);
await page.locator(".pdf-empty-primary").click();
const btn = (t) => page.locator(`.pdfme-designer-plugin-${t}`);
await btn("text").waitFor({ timeout: 30000 });
await page.waitForTimeout(800);
async function drag(type, x, y) {
  const b = await btn(type).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(x - 20, y - 20, { steps: 5 });
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}
await drag("text", 400, 150);
const bb = await page.getByText("Type Something...").first().boundingBox();
await page.mouse.dblclick(bb.x + 20, bb.y + bb.height / 2);
await page.keyboard.press("Meta+A");
await page.keyboard.type("Hello eidasign contract");
await page.mouse.click(950, 700);
await drag("rectangle", 400, 350);
await drag("line", 420, 480);
await drag("signature", 400, 580);
// draw signature
const sig = page.locator(".pdf-editor__designer canvas").nth(2);
let s = await sig.boundingBox();
await page.mouse.dblclick(s.x + 10, s.y + 10);
await page.waitForTimeout(300);
s = await sig.boundingBox();
await page.mouse.move(s.x + 20, s.y + 60); await page.mouse.down();
for (let i = 0; i < 30; i++) await page.mouse.move(s.x + 20 + i * 4, s.y + 60 + Math.sin(i / 3) * 25);
await page.mouse.up();
await page.waitForTimeout(300);
await shot(page, "02_sig_drawn");
await page.mouse.click(950, 700);
await drag("image", 650, 300);
const img = await page.locator("text=IMG").first().boundingBox().catch(() => null);
await page.mouse.dblclick(680, 330);
await page.waitForTimeout(400);
console.log("all file inputs", await page.evaluate(() => [...document.querySelectorAll("input[type=file]")].map(e => e.outerHTML.slice(0, 160))));
const fi = page.locator(".pdf-editor__designer input[type=file]");
if (await fi.count()) { await fi.first().setInputFiles(OUT + "red.png"); await page.waitForTimeout(800); console.log("image set"); }
await page.mouse.click(950, 700);
await page.waitForTimeout(300);
await shot(page, "02_all_fields");
// export via Files > Download PDF
await page.getByRole("button", { name: "Files" }).click();
await shot(page, "02_files_menu");
const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.getByRole("button", { name: "Download PDF" }).click()]);
await dl.saveAs(OUT + "02_export.pdf");
console.log("downloaded", dl.suggestedFilename());
await page.waitForTimeout(800);
await shot(page, "02_after_export");
dumpLog("02_make2", log);
console.log(log.pageerrors, log.console);
await browser.close();
