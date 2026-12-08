import { launch, shot, openEditor, openPdf, openSendDialog, fillSigner, dumpLog, OUT, waitMail, SITE } from "./editor_lib.mjs";
import fs from "fs";
const run = Date.now().toString(36).slice(-5);
const userMail = `editor-user8${run}@mock.test`, pw = "CorrectHorse!Battery9";
const { browser, page, log, context } = await launch();
await openEditor(page);
await page.getByRole("button", { name: "Log in" }).click();
await page.locator(".auth-card").waitFor();
await shot(page, "08_login_modal");
await page.locator(".auth-card button", { hasText: "Create account" }).first().click();
await page.locator("#auth-mail").fill(userMail);
await page.locator("#auth-name").fill("Editor Tester");
const confirm = page.locator("input[type=password]").nth(1);
await page.locator("#auth-terms").check();
await page.locator("#auth-password").fill(pw);
await confirm.fill(pw + "x");
await page.locator(".auth-form button[type=submit]").click();
await page.waitForTimeout(500);
console.log("mismatch:", await page.locator(".auth-error, [role=alert]").allInnerTexts());
await confirm.fill(pw);
await page.locator(".auth-form button[type=submit]").click();
await page.locator(".auth-card").waitFor({ state: "detached", timeout: 15000 }).catch(() => console.log("login modal still open"));
await page.waitForTimeout(800);
await shot(page, "08_logged_in");
console.log("toolbar:", (await page.locator(".toolbar_box").innerText()).replace(/\n/g, " | "));
// send as logged-in
await openPdf(page, OUT + "sample.pdf");
await openSendDialog(page);
await page.locator(".signature-modal").screenshot({ path: OUT + "08_send_dialog_loggedin.png" });
const signer = `editor-signer8${run}@mock.test`;
await fillSigner(page, 0, "Account Signer", signer);
await page.locator(".approval-toggle input").check();
await page.getByRole("button", { name: /Review & send/ }).click();
await page.locator(".site-dialog").waitFor();
console.log("CONFIRM:", (await page.locator(".site-dialog").innerText()).replace(/\n+/g, " | "));
const rp = page.waitForResponse(r => r.url().includes("/api/send_contract"));
await page.locator(".site-dialog__button--primary").click();
const r = await rp; console.log("send", r.status(), await r.text());
const m = await waitMail(signer);
console.log("signer mail:", m.map(x => x.subject + " " + x.links.join(",")));
// dashboard
await page.getByRole("button", { name: "Dashboard" }).click();
await page.waitForTimeout(3000);
await shot(page, "08_dashboard");
console.log("dashboard text:", (await page.locator("body").innerText()).slice(0, 500).replace(/\n+/g, " | "));
// profile -> Danish
await page.locator("[data-guide=profile]").click();
await page.waitForTimeout(1500);
await shot(page, "08_profile_en");
await page.locator(".profile-language", { hasText: "DA" }).click();
await page.waitForTimeout(1500);
await shot(page, "08_profile_da");
fs.writeFileSync(OUT + "08_profile_da.txt", await page.locator("body").innerText());
// back to editor
await page.locator(".dashboard-cancel").click().catch(() => {});
await page.waitForTimeout(800);
await shot(page, "08_editor_da");
fs.writeFileSync(OUT + "08_editor_da.txt", await page.locator(".toolbar_box").innerText());
await page.getByRole("button", { name: "Underskrift" }).click().catch(async () => { console.log("no 'Underskrift' button; toolbar:", await page.locator(".toolbar_box").innerText()); });
await page.waitForTimeout(800);
if (await page.locator(".signature-modal").count()) {
  fs.writeFileSync(OUT + "08_send_dialog_da.txt", await page.locator(".signature-modal").innerText());
  await page.locator(".signature-modal").screenshot({ path: OUT + "08_send_dialog_da.png" });
  await page.locator(".signature-close").click();
}
// tools menu + a tool
await page.locator("[data-guide=tools]").click();
fs.writeFileSync(OUT + "08_tools_da.txt", await page.locator(".dropdown-menu").innerText());
await page.locator(".dropdown-menu .dropdown-item").first().click();
await page.waitForTimeout(500);
fs.writeFileSync(OUT + "08_tool_dialog_da.txt", await page.locator(".tool-dialog").innerText());
await page.keyboard.press("Escape");
// dashboard in DA
await page.locator("[data-guide=dashboard]").click();
await page.waitForTimeout(2000);
await shot(page, "08_dashboard_da");
fs.writeFileSync(OUT + "08_dashboard_da.txt", await page.locator("body").innerText());
// viewer tabs in DA
await page.locator(".dashboard-cancel").first().click().catch(() => {});
// logout
await page.locator("[data-guide=profile]").click();
await page.waitForTimeout(1000);
await page.locator(".profile-logout button").click();
await page.waitForTimeout(1500);
await shot(page, "08_after_logout");
console.log("after logout toolbar:", (await page.locator(".toolbar_box").innerText()).replace(/\n/g, " | "));
const me = await page.evaluate(() => fetch("/api/me").then(r => r.status));
console.log("/api/me after logout:", me);
// log back in with the account
await page.locator(".toolbar_profile button").click();
await page.locator("#auth-mail").fill(userMail);
await page.locator("#auth-password").fill(pw);
await page.locator(".auth-form button[type=submit]").click();
await page.waitForTimeout(2000);
console.log("relogin toolbar:", (await page.locator(".toolbar_box").innerText()).replace(/\n/g, " | "));
console.log("RUN", run, userMail);
dumpLog("08_account", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")), log.failed);
await browser.close();
