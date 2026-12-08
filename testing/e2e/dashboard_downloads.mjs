// node dashboard_downloads.mjs <email|guest-url> <title> <prefix>
// Downloads every variant from the "Signed PDF" menu and each signer's "Signed version" menu via the UI.
import { openBrowser, login, gotoDashboard, shot, row, OUT } from "./dashboard_lib.mjs";

const [who, title, prefix] = process.argv.slice(2);
const { browser, context, page } = await openBrowser();
if (who.startsWith("http")) {
  await page.goto(who);
  await page.waitForSelector(".contract-item", { timeout: 20000 });
  await page.waitForTimeout(800);
} else {
  await login(context, who);
  await gotoDashboard(page);
}
const r = row(page, title);
const hist = r.getByRole("button", { name: /Signing history/ });
if (await hist.count()) await hist.click();

async function grab(menuButton, label) {
  const titles = ["Signed document", "Signature proof", "Document + signature proof"];
  for (const t of titles) {
    await menuButton.click();
    await page.waitForTimeout(200);
    if (t === titles[0]) await shot(page, `${prefix}-${label}-menu`, { fullPage: false });
    const dl = page.waitForEvent("download", { timeout: 30000 });
    await page.getByRole("menuitem", { name: /Download/ }).and(page.locator(`[title="Download: ${t}"]`)).click();
    const d = await dl;
    const file = `${OUT}/${prefix}-${label}-${t.replace(/[^a-z]+/gi, "_")}.pdf`;
    await d.saveAs(file);
    console.log("saved", label, t, "->", d.suggestedFilename(), file);
    await page.waitForTimeout(400);
  }
}

await grab(r.getByRole("button", { name: /Signed PDF/ }), "contract");
const signerButtons = r.getByRole("button", { name: /Signed version/ });
const n = await signerButtons.count();
for (let i = 0; i < n; i++) await grab(signerButtons.nth(i), `signer${i + 1}`);
const err = await page.locator(".error-message, [role=alert]").allInnerTexts();
console.log("errors on page:", JSON.stringify(err));
await browser.close();
