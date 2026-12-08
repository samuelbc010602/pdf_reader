import { chromium } from "playwright";
import fs from "fs";
export const SITE = "http://localhost:5178";
export const MOCK = "http://127.0.0.1:5090";
export const OUT = new URL("../runs/editor/", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

export async function launch(opts = {}) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
  const page = await context.newPage();
  const log = { console: [], failed: [], pageerrors: [] };
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) log.console.push(`[${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => log.pageerrors.push(String(e)));
  page.on("requestfailed", (r) => log.failed.push(`FAILED ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  return { browser, context, page, log };
}
export const shot = (page, name, full = false) => page.screenshot({ path: OUT + name + ".png", fullPage: full });
export const dumpLog = (name, log) => fs.writeFileSync(OUT + name + ".log.json", JSON.stringify(log, null, 2));
export async function openEditor(page) {
  await page.goto(SITE);
  await page.getByRole("button", { name: "Open eidasign" }).click();
  await page.locator(".toolbar_box").waitFor({ timeout: 20000 });
}
export async function mail(to) {
  const r = await fetch(`${MOCK}/mail/messages?to=${encodeURIComponent(to)}`);
  return r.json();
}
export async function waitMail(to, n = 1, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const m = await mail(to); if (m.length >= n) return m; await new Promise((r) => setTimeout(r, 1500)); }
  return mail(to);
}
export async function openPdf(page, file) {
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
  await fc.setFiles(file);
  await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
  await page.waitForTimeout(2000);
}
export async function openSendDialog(page) {
  await page.getByRole("button", { name: "Signature", exact: true }).click();
  await page.locator(".signature-modal").waitFor();
}
export async function fillSigner(page, i, name, mail) {
  const card = page.locator(".signer-card").nth(i);
  await card.locator(".signer-name-input").fill(name);
  await card.locator("input[type=email]").fill(mail);
}
export async function errorText(page) {
  return (await page.locator(".signature-error").innerText().catch(() => "")).replace(/^!\s*/, "");
}
