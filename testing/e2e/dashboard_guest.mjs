// node dashboard_guest.mjs <url> <shotname> [--mobile] [--wait-change]
import { openBrowser, shot } from "./dashboard_lib.mjs";

const [url, name] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const mobile = process.argv.includes("--mobile");
const { browser, page } = await openBrowser({ mobile });
let polls = 0;
page.on("request", (r) => { if (r.url().includes("/api/contract-access/")) polls++; });
await page.goto(url);
await page.waitForSelector(".contract-item, .error-message", { timeout: 20000 });
await page.waitForTimeout(1500);
console.log("TEXT:\n" + (await page.locator("body").innerText()).split("\n").filter((l) => l.trim()).join(" | "));
await shot(page, name);
if (process.argv.includes("--wait-change")) {
  const before = await page.locator(".guest-progress").innerText().catch(() => "");
  console.log("waiting for change from:", before.replace(/\n/g, " | "));
  await page.waitForFunction((b) => (document.querySelector(".guest-progress")?.innerText || "") !== b, before, { timeout: 90000 });
  console.log("changed to:", (await page.locator(".guest-progress").innerText()).replace(/\n/g, " | "));
  await shot(page, `${name}-changed`);
}
console.log("api polls:", polls);
await browser.close();
