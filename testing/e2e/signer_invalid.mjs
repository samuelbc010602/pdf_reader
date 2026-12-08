import { chromium } from "playwright";
const [base, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
for (const [n, t] of [["bogus", "thisIsNotAValidToken123"], ["long", "x".repeat(200)], ["empty", ""]]) {
  await page.goto(`${base}/sign/${t}`);
  await page.waitForTimeout(2000);
  console.log(n, "->", (await page.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 200), "| title:", await page.title());
  await page.screenshot({ path: `${out}/7-invalid-${n}.png` });
}
await browser.close();
