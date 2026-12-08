import { launch, shot, openEditor, dumpLog, OUT } from "./editor_lib.mjs";
import fs from "fs";
const { browser, page, log } = await launch();
await openEditor(page);
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
await fc.setFiles(OUT + "sample.pdf");
await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
async function tool(name) {
  await page.getByRole("button", { name: "Tools" }).click();
  await page.locator(".dropdown-menu .dropdown-item", { hasText: name }).first().click();
  await page.locator(".tool-dialog").waitFor();
}
async function result(tag) {
  await page.locator(".tool-alert--success, .tool-alert--error").first().waitFor({ timeout: 60000 });
  const txt = await page.locator(".tool-alert").first().innerText();
  await shot(page, tag);
  return txt;
}
// Merge: current + second.pdf
await tool("Merge PDFs");
await page.locator(".tool-source", { hasText: "Use current document" }).click();
await page.waitForTimeout(1500);
const [fc2] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".tool-source", { hasText: /Upload|Add more/ }).click()]);
await fc2.setFiles(OUT + "second.pdf");
await page.locator(".tool-dialog__footer .tool-btn--primary").click();
console.log("MERGE:", await result("03_tool_merge"));
const [d1] = await Promise.all([page.waitForEvent("download"), page.locator(".tool-btn", { hasText: "Download" }).click()]);
await d1.saveAs(OUT + "03_merged.pdf");
await page.locator(".tool-btn--primary", { hasText: "Open in viewer" }).click();
await page.waitForTimeout(2500);
await shot(page, "03_merged_in_viewer");
// Page numbers on current (merged)
await tool("page numbers");
await page.locator(".tool-source", { hasText: "Use current document" }).click();
await page.waitForTimeout(1500);
await page.locator(".tool-dialog__footer .tool-btn--primary").click();
console.log("PAGENUM:", await result("03_tool_pagenumbers"));
const [d2] = await Promise.all([page.waitForEvent("download"), page.locator(".tool-btn", { hasText: "Download" }).click()]);
await d2.saveAs(OUT + "03_numbered.pdf");
await page.locator(".tool-btn", { hasText: "Cancel" }).click().catch(() => {});
await page.locator(".tool-icon-btn[aria-label=Close]").click().catch(() => {});
// Word to PDF
await tool("Word to PDF");
const [fc3] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".tool-source", { hasText: "Upload" }).click()]);
await fc3.setFiles(OUT + "sample.docx");
await page.locator(".tool-dialog__footer .tool-btn--primary").click();
console.log("WORD:", await result("03_tool_word"));
const [d3] = await Promise.all([page.waitForEvent("download"), page.locator(".tool-btn", { hasText: "Download" }).click()]);
await d3.saveAs(OUT + "03_word.pdf");
await page.locator(".tool-icon-btn[aria-label=Close]").click();
// Rotate
await tool("Rotate");
await page.locator(".tool-source", { hasText: "Use current document" }).click();
await page.waitForTimeout(1500);
await page.locator(".tool-dialog__footer .tool-btn--primary").click();
console.log("ROTATE:", await result("03_tool_rotate"));
await page.locator(".tool-icon-btn[aria-label=Close]").click();
dumpLog("03_tools", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
