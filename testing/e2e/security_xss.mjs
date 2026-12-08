import { chromium } from "playwright";
import fs from "node:fs";
const cfg = JSON.parse(fs.readFileSync("../runs/security/xss.json"));
const out = "../runs/security";
const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
const dialogs = [];
page.on("dialog", d => { dialogs.push(d.message()); d.dismiss(); });
page.on("console", m => { if (m.type() === "error") console.log("console:", m.text().slice(0, 150)); });
await page.goto(cfg.link); await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}/xss_signpage.png`, fullPage: true });
console.log("sign page text:", (await page.innerText("body")).slice(0, 300).replace(/\n/g, " | "));
// login and dashboard
const r = await page.request.get("http://localhost:5178/api/csrf");
const { csrf_token } = await r.json();
const lr = await page.request.post("http://localhost:5178/api/login", { data: { mail: cfg.mail, password: cfg.pw }, headers: { "X-CSRFToken": csrf_token } });
console.log("login", lr.status());
await page.goto("http://localhost:5178/dashboard"); await page.waitForTimeout(4000);
await page.screenshot({ path: `${out}/xss_dashboard.png`, fullPage: true });
console.log("dashboard has title text:", (await page.innerText("body")).includes("onerror=alert"));
await page.goto("http://127.0.0.1:5090/mail"); await page.waitForTimeout(1500);
const link = page.locator("a", { hasText: "Title" }).first();
if (await link.count()) { await link.click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/xss_mail.png` }); }
console.log("dialogs:", JSON.stringify(dialogs));
await browser.close();
