// Helpers for the "dashboard" test agent.
import { chromium } from "playwright";

export const SITE = "http://localhost:5178";
export const OUT = "/Users/samuelcadell/Desktop/pdf_reader/testing/runs/dashboard";

export async function openBrowser({ mobile = false } = {}) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true }
      : { viewport: { width: 1400, height: 1000 }, acceptDownloads: true }
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text()); });
  return { browser, context, page };
}

export async function login(context, mail, password = "Passw0rd!x") {
  const csrf = (await (await context.request.get(`${SITE}/api/csrf`)).json()).csrf_token;
  const r = await context.request.post(`${SITE}/api/login`, {
    data: { mail, password }, headers: { "X-CSRFToken": csrf },
  });
  if (!r.ok()) throw new Error("login failed " + r.status());
}

export async function gotoDashboard(page) {
  await page.goto(SITE);
  await page.getByRole("button", { name: /Open editor|Åbn editor/ }).first().click();
  await page.waitForTimeout(1500);
  const direct = page.locator(".toolbar_button:visible").filter({ hasText: /^(Dashboard|Oversigt)$/ });
  if (await direct.count()) await direct.first().click();
  else {
    await page.locator("button[title='More']:visible, button[title='Flere']:visible, button[title='Mere…']:visible").first().click();
    await page.waitForTimeout(400);
    await page.locator(":visible").getByText(/^(Dashboard|Oversigt)$/).first().click({ timeout: 10000 });
  }
  await page.waitForSelector(".contract-item, .dashboard-empty, .empty-state", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
}

export async function shot(page, name, opts = {}) {
  const path = `${OUT}/${name}.png`;
  await page.screenshot({ path, fullPage: true, ...opts });
  console.log("screenshot", path);
}

export function row(page, title) {
  return page.locator(".contract-item").filter({ hasText: title }).first();
}
