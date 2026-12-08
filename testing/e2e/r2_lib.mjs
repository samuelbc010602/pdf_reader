import { chromium } from "playwright";
import fs from "fs";
export const SITE = "http://localhost:5178";
export const MOCK = "http://127.0.0.1:5090";
export const OUT = "/Users/samuelcadell/Desktop/pdf_reader/testing/runs/round2-ui/";
fs.mkdirSync(OUT, { recursive: true });
let xff = 0;
export async function launch(opts = {}) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
  const ip = `10.${200 + (process.pid % 50)}.${Math.floor(Math.random() * 250)}.${(xff++ % 250) + 1}`;
  await context.route(/localhost:5178\/api\//, (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": ip } }));
  const page = await context.newPage();
  const log = { console: [], failed: [], pageerrors: [] };
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) log.console.push(`[${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => log.pageerrors.push(String(e)));
  page.on("response", (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  return { browser, context, page, log };
}
export const shot = (page, name, full = false) => page.screenshot({ path: OUT + name + ".png", fullPage: full });
export const dumpLog = (name, log) => fs.writeFileSync(OUT + name + ".log.json", JSON.stringify(log, null, 2));
export async function openEditor(page) {
  await page.goto(SITE);
  await page.getByRole("button", { name: /Open eidasign|Open editor/ }).first().click();
  await page.locator(".toolbar_box").waitFor({ timeout: 20000 });
}
export async function mail(to) { return (await fetch(`${MOCK}/mail/messages?to=${encodeURIComponent(to)}`)).json(); }
export async function waitMail(to, n = 1, timeout = 60000, filter = () => true) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const m = (await mail(to)).filter(filter); if (m.length >= n) return m; await new Promise((r) => setTimeout(r, 1500)); }
  return (await mail(to)).filter(filter);
}
export async function openPdf(page, file) {
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".pdf-empty-secondary").click()]);
  await fc.setFiles(file);
  await page.getByRole("button", { name: "Annotate" }).waitFor({ timeout: 30000 });
  await page.waitForTimeout(2000);
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const run = Date.now().toString(36).slice(-5);
