// Drop a PDF onto the EmbedPDF viewer while in browser mode (real-ish drag: dispatch inside shadow DOM).
import { chromium } from "playwright";
import fs from "node:fs";
const [link, out, file] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
const b64 = fs.readFileSync(file).toString("base64");
const res = await page.evaluate(async (b64) => {
  const host = document.querySelector(".signing-viewer__canvas").firstElementChild;
  const root = host.shadowRoot || host;
  // deepest element at the centre of the viewer
  const r = host.getBoundingClientRect();
  let el = document.elementFromPoint(r.x + r.width / 2, r.y + 150);
  while (el?.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(r.x + r.width / 2, r.y + 150); if (!inner || inner === el) break; el = inner; }
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bin], "dropped-on-viewer.pdf", { type: "application/pdf" }));
  const fire = (type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt }));
  fire("dragenter"); fire("dragover");
  await new Promise((r) => setTimeout(r, 300));
  const overlay = !!document.querySelector(".sign-dropoverlay");
  const notCancelled = fire("drop");
  return { target: el.tagName + "." + el.className, hostTag: host.tagName, overlay, notCancelled };
}, b64);
console.log(res);
await page.waitForTimeout(1500);
console.log("method upload selected:", await page.getByRole("radio", { name: /Upload a signed PDF/ }).getAttribute("aria-checked"));
console.log("file box:", await page.locator(".sign-file").innerText().catch(() => "(none)"));
await page.screenshot({ path: `${out}/2-drop-on-viewer.png` });
await browser.close();
