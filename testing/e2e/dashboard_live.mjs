// Live update check: open dashboard, trigger mock MitID sign, wait for the row to change without reload.
// node dashboard_live.mjs <email> <title> <signitsId> <signerEmail>
import { openBrowser, login, gotoDashboard, shot, row } from "./dashboard_lib.mjs";

const [mail, title, cid, signer] = process.argv.slice(2);
const { browser, context, page } = await openBrowser();
await login(context, mail);
let navs = 0;
page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
let polls = [];
page.on("request", (r) => { if (r.url().includes("/api/dashboard/contracts")) polls.push(Date.now()); });
await gotoDashboard(page);
const navsBefore = navs;
const r = row(page, title);
await r.getByRole("button", { name: /Signing history/ }).click();
const before = await r.locator(".signer-summary__count").innerText();
console.log("before:", before);
const t0 = Date.now();
await fetch(`http://127.0.0.1:5090/signits/mock/contracts/${cid}/sign?email=${encodeURIComponent(signer)}`, { method: "POST" });
await page.waitForFunction(
  ([t, b]) => {
    const el = [...document.querySelectorAll(".contract-item")].find((e) => e.innerText.includes(t));
    return el && el.querySelector(".signer-summary__count")?.innerText !== b;
  },
  [title, before],
  { timeout: 60000 }
);
console.log("after:", await r.locator(".signer-summary__count").innerText(), "in", (Date.now() - t0) / 1000, "s; navigations since load:", navs - navsBefore);
const gaps = polls.slice(1).map((t, i) => t - polls[i]);
console.log("poll gaps ms:", gaps.join(","));
await shot(page, "uc2-live-after");
await browser.close();
