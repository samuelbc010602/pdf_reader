// Mobile: type a signature, tap to place, send.
import { chromium, devices } from "playwright";
const [link, out] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
await page.getByRole("button", { name: "Add signature" }).tap();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Type", exact: true }).tap();
await page.locator("input[type=text], input:not([type])").filter({ visible: true }).last().fill("Mobile Signer");
await page.getByRole("button", { name: "Save" }).tap();
await page.waitForTimeout(800);
console.log("hint:", await page.locator(".signing-viewer__hint").innerText());
// scroll so the pdf page is visible above the sticky bar
await page.locator(".signing-viewer__hint").evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/8-mobile-placing.png` });
const hb = await page.locator(".signing-viewer__hint").boundingBox();
const ab = await page.locator(".sign-actionbar").boundingBox();
console.log("hint box", hb, "actionbar", ab, "visible pdf height between:", Math.round(ab.y - (hb.y + hb.height)));
await page.touchscreen.tap(195, hb.y + hb.height + 120);
await page.waitForTimeout(800);
console.log("hint after tap:", await page.locator(".signing-viewer__hint").innerText());
await page.screenshot({ path: `${out}/8-mobile-placed.png` });
await page.locator(".sign-actionbar button").tap();
await page.waitForTimeout(500);
const dlg = await page.locator("[role=dialog],[role=alertdialog]").innerText();
console.log("dialog:", dlg.replace(/\n+/g, " | "));
await page.screenshot({ path: `${out}/8-mobile-confirm.png` });
if (/Send the signed/.test(dlg)) {
  await page.getByRole("button", { name: "Send", exact: true }).tap();
  await page.getByText(/Checking your document|Last step/).first().waitFor({ timeout: 20000 });
  console.log("submitted:", await page.locator(".sign-status h2").innerText());
}
await browser.close();
