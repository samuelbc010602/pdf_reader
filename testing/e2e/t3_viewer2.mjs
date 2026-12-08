import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
await fc.setFiles(OUT + "sample.pdf");
await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
// search
await page.getByRole("button", { name: "Zoom & panels" }).click();
await page.getByRole("menuitem", { name: "Search" }).click();
await page.keyboard.press("Escape");
const sb = page.getByPlaceholder("Search");
await sb.fill("pineapple");
await sb.press("Enter");
await page.waitForTimeout(1500);
await shot(page, "03_search_results");
console.log("search panel text:", (await page.locator("embedpdf-container").innerText()).slice(0, 300).replace(/\n+/g, " | "));
// annotate
await page.getByRole("button", { name: "Annotate" }).click();
await page.waitForTimeout(800);
await shot(page, "03_annotate_mode");
const btns = await page.locator("embedpdf-container button").evaluateAll(bs => bs.map(b => (b.getAttribute("aria-label") || b.title || b.innerText).trim()).filter(Boolean));
console.log("viewer buttons:", JSON.stringify(btns));
dumpLog("03_viewer2", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
