// Use case 5: password protected link.
import { chromium } from "playwright";
const [linkLock, linkOk, out] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const pdfReqs = [];
page.on("request", (r) => r.url().includes("/pdf") && pdfReqs.push(r.url()));
await page.goto(linkLock);
await page.getByRole("heading", { name: /password protected/ }).waitFor({ timeout: 20000 });
console.log("main text:", (await page.locator("main").innerText()).replace(/\n+/g, " | "));
console.log("focused element:", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
console.log("open button disabled when empty:", await page.getByRole("button", { name: "Open document" }).isDisabled());
await page.screenshot({ path: `${out}/5-locked.png` });
for (let i = 1; i <= 6; i++) {
  await page.getByLabel("Password").fill(`wrong${i}x`);
  await page.getByRole("button", { name: "Open document" }).click();
  await page.waitForTimeout(800);
  console.log(`attempt ${i}:`, await page.locator(".sign-error").innerText().catch(() => "(none)"), "| input value kept:", await page.getByLabel("Password").inputValue());
  if (i === 1) await page.screenshot({ path: `${out}/5-wrong.png` });
}
await page.screenshot({ path: `${out}/5-lockout.png` });
console.log("pdf requests while locked:", pdfReqs.length);

// correct one on second contract + reload
const p2 = await ctx.newPage();
await p2.goto(linkOk);
await p2.getByLabel("Password").fill("correct-horse");
await p2.keyboard.press("Enter");
await p2.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 20000 });
console.log("unlocked, title:", await p2.locator("h1").innerText());
await p2.reload();
await p2.waitForTimeout(500);
const afterReload = await p2.locator("h1").first().innerText();
console.log("after reload h1:", afterReload);
await p2.screenshot({ path: `${out}/5-unlocked-reload.png` });
// fresh context (other browser) must be locked again
const ctx2 = await browser.newContext();
const p3 = await ctx2.newPage();
await p3.goto(linkOk);
await p3.waitForTimeout(1500);
console.log("other browser h1:", await p3.locator("h1").first().innerText());
await browser.close();
