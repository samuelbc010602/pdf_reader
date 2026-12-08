import { chromium } from "playwright";
const [link, out] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/01-sign-page.png`, fullPage: true });
await page.getByRole("button", { name: "Add signature" }).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/02-sig-dialog.png` });
// dump dialog text (shadow DOM pierced by locator)
const txt = await page.locator("body").evaluate(() => {
  const all = [];
  const walk = (root) => { root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) walk(el.shadowRoot); if (["BUTTON","INPUT","CANVAS","LABEL","H2","H3"].includes(el.tagName)) all.push(`${el.tagName} ${el.getAttribute("type")||""} ${el.getAttribute("aria-label")||""} | ${(el.innerText||el.value||"").slice(0,40).replace(/\n/g," ")}`); }); };
  walk(document); return all.join("\n");
});
console.log(txt);
await browser.close();
