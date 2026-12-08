import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
const t0 = Date.now();
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
await fc.setFiles(OUT + "sample.pdf");
await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
console.log("viewer tabs visible ms", Date.now() - t0);
await page.waitForTimeout(2500);
console.log("viewer ready-ish ms", Date.now() - t0);
await shot(page, "03_viewer");
// shadow DOM?
console.log("embedpdf hosts", await page.evaluate(() => [...document.querySelectorAll("*")].filter(e => e.shadowRoot).map(e => e.tagName)));
// zoom
await page.getByRole("button", { name: "Zoom & panels" }).click();
await shot(page, "03_zoom_menu");
await page.getByRole("menuitem", { name: "Zoom in" }).click();
await page.getByRole("menuitem", { name: "Zoom in" }).click();
await page.waitForTimeout(800);
console.log("zoom label", await page.locator(".pdf-viewer__zoom, [class*=zoom]").allInnerTexts().catch(() => ""));
await shot(page, "03_zoomed");
await page.getByRole("menuitem", { name: "Fit page" }).click();
await page.getByRole("menuitem", { name: "Search" }).click();
await page.keyboard.press("Escape");
await page.waitForTimeout(800);
await shot(page, "03_search_panel");
dumpLog("03_viewer", log);
console.log(log);
await browser.close();
