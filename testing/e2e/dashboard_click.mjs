// node dashboard_click.mjs <email> <title> <buttonText> <shotname> [confirmText]
// Expands the contract's history, clicks a button (e.g. "Resend MitID"), confirms the dialog if given, screenshots.
import { openBrowser, login, gotoDashboard, shot, row } from "./dashboard_lib.mjs";

const [mail, title, button, name, confirm] = process.argv.slice(2);
const { browser, context, page } = await openBrowser();
await login(context, mail);
await gotoDashboard(page);
const r = row(page, title);
const hist = r.getByRole("button", { name: /^.*Signing history|Signeringshistorik/ });
if (await hist.count()) await hist.first().click();
await page.waitForTimeout(500);
await r.screenshot({ path: `/Users/samuelcadell/Desktop/pdf_reader/testing/runs/dashboard/${name}-before.png` });
console.log("BEFORE:\n" + (await r.innerText()).split("\n").filter((l) => l.trim()).slice(-14).join(" | "));
await r.getByRole("button", { name: button }).first().click();
await page.waitForTimeout(500);
if (confirm) {
  await shot(page, `${name}-dialog`, { fullPage: false });
  await page.getByRole("button", { name: confirm }).last().click();
}
await page.waitForTimeout(1500);
await r.screenshot({ path: `/Users/samuelcadell/Desktop/pdf_reader/testing/runs/dashboard/${name}-after.png` });
console.log("AFTER:\n" + (await r.innerText()).split("\n").filter((l) => l.trim()).slice(-14).join(" | "));
const errs = await page.locator(".error-message, [role=alert]").allInnerTexts();
console.log("errors:", JSON.stringify(errs));
await browser.close();
