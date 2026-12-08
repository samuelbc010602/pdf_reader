// Use case 10: keyboard-only + focus visibility + axe
import { chromium } from "playwright";
const [link, out, signed] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
const describe = () => page.evaluate(() => {
  let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  const cs = getComputedStyle(el);
  const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("placeholder") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
  const focusVisible = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== "none");
  return `${el.tagName}[${el.getAttribute("role") || ""}] "${name}" focusVisible=${focusVisible} (outline:${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}; shadow:${cs.boxShadow.slice(0, 40)})`;
});
const order = [];
for (let i = 0; i < 16; i++) { await page.keyboard.press("Tab"); order.push(`${i + 1}. ${await describe()}`); }
console.log(order.join("\n"));
await page.screenshot({ path: `${out}/10-focus-tab16.png` });
// Back to the method radios: try arrow keys
await page.getByRole("radio", { name: /Sign here in your browser/ }).focus();
await page.screenshot({ path: `${out}/10-focus-radio.png` });
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(300);
console.log("after ArrowRight on radio: upload checked =", await page.getByRole("radio", { name: /Upload a signed PDF/ }).getAttribute("aria-checked"));
// Add signature via keyboard
await page.getByRole("button", { name: "Add signature" }).focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
console.log("dialog opened via Enter:", await page.getByRole("heading", { name: "Create Signature" }).isVisible());
console.log("focus in dialog:", await describe());
const dialogOrder = [];
for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); dialogOrder.push(await describe()); }
console.log("dialog tab order:\n  " + dialogOrder.join("\n  "));
await page.screenshot({ path: `${out}/10-dialog-focus.png` });
// switch to Type tab with keyboard and type
await page.getByRole("button", { name: "Type", exact: true }).focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await page.keyboard.press("Tab");
console.log("after Type tab + Tab focus:", await describe());
await page.keyboard.type("Keyboard Signer");
await page.getByRole("button", { name: "Save" }).focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
console.log("hint after save (placing?):", await page.locator(".signing-viewer__hint").innerText());
console.log("focus after save:", await describe());
// try keyboard placement: Enter / Space
await page.keyboard.press("Enter"); await page.waitForTimeout(300);
console.log("hint after Enter:", await page.locator(".signing-viewer__hint").innerText());
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
console.log("hint after Esc:", await page.locator(".signing-viewer__hint").innerText());
// keyboard upload path
await page.getByRole("radio", { name: /Upload a signed PDF/ }).focus();
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Enter")]);
await fc.setFiles(signed);
await page.waitForTimeout(300);
await page.getByRole("button", { name: /Send signed document/ }).focus();
console.log("send focus:", await describe());
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
console.log("confirm dialog focus:", await describe());
await page.screenshot({ path: `${out}/10-confirm-focus.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
console.log("after Escape, focus:", await describe(), "| dialogs:", await page.locator("[role=dialog],[role=alertdialog]").count());
// axe
try {
  await page.addScriptTag({ url: "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js" });
  const r = await page.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0].target.join(" ")}`));
  console.log("AXE:\n  " + r.join("\n  "));
} catch (e) { console.log("axe unavailable:", e.message.slice(0, 80)); }
await browser.close();
