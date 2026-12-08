import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
await fc.setFiles(OUT + "sample.pdf");
await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Annotate" }).click();
await page.waitForTimeout(500);
await page.locator("embedpdf-container button[aria-label='Ink']").click();
await page.mouse.move(450, 400); await page.mouse.down();
for (let i = 0; i < 25; i++) await page.mouse.move(450 + i * 8, 400 + Math.sin(i / 2) * 30);
await page.mouse.up();
await page.waitForTimeout(800);
// highlight text: select "pineapple" region with highlight tool
await page.locator("embedpdf-container button[aria-label='Highlight']").click();
await page.mouse.move(372, 147); await page.mouse.down(); await page.mouse.move(690, 150, { steps: 10 }); await page.mouse.up();
await page.waitForTimeout(800);
await shot(page, "03_annotated");
// Download
await page.getByRole("button", { name: "Files" }).click();
await shot(page, "03_files_menu_viewer");
let dl = null;
try {
  [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.getByRole("button", { name: "Download", exact: true }).click()]);
  await dl.saveAs(OUT + "03_annotated.pdf"); console.log("download ok", dl.suggestedFilename());
} catch (e) { console.log("DOWNLOAD FAILED", e.message.split("\n")[0]); }
await page.waitForTimeout(800);
await shot(page, "03_after_download");
// Print
await page.getByRole("button", { name: "Files" }).click();
await page.getByRole("button", { name: "Print" }).click();
await page.waitForTimeout(2000);
await shot(page, "03_after_print");
// Protect
const prot = page.getByRole("button", { name: "Protect" });
if (await prot.count()) { await prot.click(); await page.waitForTimeout(1000); await shot(page, "03_protect"); }
// More menu
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "More" }).first().click();
await page.waitForTimeout(400);
await shot(page, "03_more_menu");
console.log("more items", await page.locator(".dropdown-menu").innerText().catch(()=>""));
dumpLog("03_viewer3", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
