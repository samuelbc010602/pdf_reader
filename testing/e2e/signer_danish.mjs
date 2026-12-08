// Use case 9: Danish contract
import { chromium } from "playwright";
const [link, linkPw, out, notpdf] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(link);
await page.locator(".signing-viewer__signature").waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
console.log("html lang:", await page.evaluate(() => document.documentElement.lang), "| title:", await page.title());
console.log("TEXT:", (await page.locator("body").innerText()).replace(/\n+/g, " | "));
const attrs = await page.evaluate(() => [...document.querySelectorAll("[aria-label],[title],[placeholder]")].map((e) => `${e.tagName}:${e.getAttribute("aria-label") || ""}/${e.getAttribute("title") || ""}/${e.getAttribute("placeholder") || ""}`));
console.log("ATTRS:", attrs.join(" ; "));
await page.screenshot({ path: `${out}/9-da-sign.png` });
await page.locator(".signing-viewer__signature").click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/9-da-sigdialog.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
// hint texts per tool
for (const sel of [2, 3, 4]) {
  const btn = page.locator(".signing-viewer__tools button").nth(sel - 1);
}
await page.locator(".signing-viewer__tools button", { hasText: "Tekst" }).click().catch((e) => console.log("no Tekst button", e.message.slice(0, 60)));
await page.waitForTimeout(300);
console.log("hint text tool:", await page.locator(".signing-viewer__hint").innerText());
await page.keyboard.press("Escape");
// warning dialog
await page.locator(".sign-actionbar button").click();
await page.waitForTimeout(400);
console.log("warning dialog:", (await page.locator("[role=dialog], [role=alertdialog]").innerText()).replace(/\n+/g, " | "));
await page.screenshot({ path: `${out}/9-da-warning.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
// upload mode + rejected file
page.once("filechooser", (fc) => fc.setFiles(notpdf));
await page.locator(".sign-method--upload").click();
await page.waitForTimeout(500);
console.log("upload TEXT:", (await page.locator("main").innerText()).replace(/\n+/g, " | ").slice(0, 900));
await page.locator(".sign-actionbar button").click();
await page.waitForTimeout(400);
console.log("confirm dialog:", (await page.locator("[role=dialog], [role=alertdialog]").innerText()).replace(/\n+/g, " | "));
await page.locator("[role=dialog] button, [role=alertdialog] button").last().click();
await page.locator(".sign-error--banner").waitFor({ timeout: 10000 });
console.log("banner:", await page.locator(".sign-error--banner").innerText());
await page.screenshot({ path: `${out}/9-da-banner.png` });
// password page
const p2 = await browser.newPage();
await p2.goto(linkPw);
await p2.locator("input[type=password]").waitFor();
console.log("pw page:", (await p2.locator("main").innerText()).replace(/\n+/g, " | "));
await p2.fill("input[type=password]", "forkert1");
await p2.keyboard.press("Enter");
await p2.waitForTimeout(800);
console.log("pw error:", await p2.locator(".sign-error").innerText());
await p2.screenshot({ path: `${out}/9-da-password.png` });
// invalid link in da? language unknown, expected English
await browser.close();
