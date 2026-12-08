import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
console.log("accept attr:", await fc.element().getAttribute("accept"));
await fc.setFiles(OUT + "sample.docx");
await page.waitForTimeout(3000);
await shot(page, "04_docx_open");
console.log("body text:", (await page.locator(".content-container").innerText()).slice(0, 200));
console.log("toolbar:", (await page.locator(".toolbar_box").innerText()).replace(/\n/g, " | "));
// also open a png directly
await page.getByRole("button", { name: "Files" }).click();
const [fc2] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open", exact: true }).click()]);
await fc2.setFiles(OUT + "red.png");
await page.waitForTimeout(2000);
await shot(page, "04_png_open");
// try sending the docx
await page.getByRole("button", { name: "Signature", exact: true }).click().catch(e => console.log("no signature btn"));
dumpLog("04_docx", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
