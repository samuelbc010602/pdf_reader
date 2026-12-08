// Use case 8: mobile viewport 390x844
import { chromium, devices } from "playwright";
const [link, out] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const shot = (n, full = false) => page.screenshot({ path: `${out}/8-${n}.png`, fullPage: full });
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight }));
console.log("overflow:", ov);
await shot("top");
await shot("full", true);
const bar = page.locator(".signing-viewer__bar");
const bb = await bar.boundingBox();
console.log("toolbar box", bb, "scrollWidth", await bar.evaluate((e) => [e.scrollWidth, e.clientWidth]));
const btns = await page.locator(".signing-viewer__bar button").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return `${e.innerText.trim() || e.getAttribute("aria-label")}:${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`; }));
console.log("tool buttons:", btns.join(" | "));
const ab = page.locator(".sign-actionbar");
console.log("actionbar position:", await ab.evaluate((e) => getComputedStyle(e).position), await ab.boundingBox());
// scroll to viewer
await page.locator(".signing-viewer").scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, 200));
await page.waitForTimeout(500);
console.log("actionbar after scroll:", await ab.boundingBox());
await shot("scrolled");
// signature dialog on mobile
await page.getByRole("button", { name: "Add signature" }).tap();
await page.waitForTimeout(800);
await shot("sig-dialog");
const c = page.locator("canvas").last();
const cb = await c.boundingBox();
console.log("draw canvas", cb);
await page.getByRole("button", { name: "Cancel" }).tap().catch((e) => console.log("cancel fail", e.message.slice(0, 80)));
await page.waitForTimeout(400);
// drop overlay
const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" })); return d; });
await page.dispatchEvent("main", "dragenter", { dataTransfer: dt });
await page.waitForTimeout(300);
await shot("drop-overlay");
await page.dispatchEvent("main", "dragleave", { dataTransfer: dt });
await page.waitForTimeout(200);
console.log("overlay gone after leave:", !(await page.locator(".sign-dropoverlay").isVisible()));
// upload mode
await page.evaluate(() => window.scrollTo(0, 0));
page.on("filechooser", (fc) => fc.setFiles([]).catch(() => {}));
await page.getByRole("radio", { name: /Upload a signed PDF/ }).tap();
await page.waitForTimeout(500);
await shot("upload-mode");
await browser.close();
