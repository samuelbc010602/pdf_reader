import { chromium } from "playwright";
import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync("../runs/security/xss.json"));
const browser = await chromium.launch(); const page = await browser.newPage();
const dialogs = []; page.on("dialog", d => { dialogs.push(d.message()); d.dismiss(); });
await page.goto(cfg.access); await page.waitForTimeout(5000);
await page.screenshot({ path: "../runs/security/xss_guestdash.png", fullPage: true });
console.log("text has payload literal:", (await page.innerText("body")).includes("onerror=alert"));
// Expand any contract rows
const rows = page.locator("text=Title"); if (await rows.count()) { await rows.first().click().catch(()=>{}); await page.waitForTimeout(1500); }
await page.screenshot({ path: "../runs/security/xss_guestdash2.png", fullPage: true });
console.log("dialogs:", JSON.stringify(dialogs));
await browser.close();
