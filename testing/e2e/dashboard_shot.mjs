// node dashboard_shot.mjs <email> <shotname> [title-to-expand] [--mobile]
import { openBrowser, login, gotoDashboard, shot, row } from "./dashboard_lib.mjs";

const [mail, name, title] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const mobile = process.argv.includes("--mobile");
const { browser, context, page } = await openBrowser({ mobile });
await login(context, mail);
await gotoDashboard(page);
if (title) {
  const r = row(page, title);
  await r.scrollIntoViewIfNeeded();
  const btn = r.getByRole("button", { name: /Signing history|Underskriftshistorik|historik/i });
  if (await btn.count()) await btn.first().click();
  await page.waitForTimeout(600);
  console.log("ROWTEXT:\n" + (await r.innerText()));
  await r.screenshot({ path: `/Users/samuelcadell/Desktop/pdf_reader/testing/runs/dashboard/${name}-row.png` });
}
await shot(page, name);
await browser.close();
