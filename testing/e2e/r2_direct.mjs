import { launch, shot, OUT, sleep, MOCK } from "./r2_lib.mjs";
import fs from "fs";
const j = JSON.parse(fs.readFileSync(OUT + "e2e_run.json"));
const { browser, page, log } = await launch();
await page.goto(j.sl[0]);
await page.waitForTimeout(4000);
await shot(page, "d_01_access", true);
console.log("TEXT0:", (await page.locator("body").innerText()).slice(0, 1200).replace(/\n+/g, " | "));
const t0 = Date.now();
await fetch(`${MOCK}/signits/mock/contracts/9002/sign?email=${encodeURIComponent(j.s1)}`, { method: "POST" });
let seen = null;
for (let i = 0; i < 40; i++) {
  await sleep(3000);
  const tx = await page.locator("body").innerText();
  if (/1 of 2|1\/2|1 af 2/.test(tx)) { seen = (Date.now() - t0) / 1000; break; }
}
console.log("signed visible after s:", seen);
await shot(page, "d_02_after_sign1", true);
console.log("TEXT1:", (await page.locator("body").innerText()).slice(0, 1200).replace(/\n+/g, " | "));
await fetch(`${MOCK}/signits/mock/contracts/9002/decline?email=${encodeURIComponent(j.s2)}`, { method: "POST" });
const t1 = Date.now(); seen = null;
for (let i = 0; i < 40; i++) { await sleep(3000); if (/declined|Declined|Afvist/.test(await page.locator("body").innerText())) { seen = (Date.now() - t1) / 1000; break; } }
console.log("decline visible after s:", seen);
await shot(page, "d_03_after_decline", true);
console.log("TEXT2:", (await page.locator("body").innerText()).slice(0, 1500).replace(/\n+/g, " | "));
console.log("pageerrors", log.pageerrors, "console", log.console, "failed", log.failed);
await browser.close();
