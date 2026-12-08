import { launch, shot, openEditor, openPdf, openSendDialog, fillSigner, errorText, dumpLog, OUT, waitMail, mail } from "./editor_lib.mjs";
const run = Date.now().toString(36).slice(-5);
const { browser, page, log } = await launch();
await openEditor(page);
await openPdf(page, OUT + "sample.pdf");

async function scenario(tag, { order, approval, same, sanity, pw, llm, reminders, notify }) {
  await openSendDialog(page);
  const sender = `editor-sender7${tag}${run}@mock.test`;
  await page.locator(".guest-access-card input[type=email]").fill(sender);
  await page.locator("#guest-terms").check();
  const signers = [1, 2, 3].map(n => `editor-signer7${tag}${n}${run}@mock.test`);
  while (await page.locator(".signer-card").count() < 3) await page.getByRole("button", { name: "+ Add signer" }).click();
  for (let i = 0; i < 3; i++) await fillSigner(page, i, `Signer ${tag}${i + 1}`, signers[i]);
  const setCb = async (text, v) => { const cb = page.locator(".setting-row", { hasText: text }).locator("input[type=checkbox]").first(); v ? await cb.check() : await cb.uncheck(); };
  await setCb("Signing order matters", order);
  await setCb("Email me about the outcome", notify);
  approval ? await page.locator(".approval-toggle input").check() : await page.locator(".approval-toggle input").uncheck();
  if (approval) {
    await setCb("Sign the same PDF", same);
    await setCb("Protect with a password", pw);
    if (pw) await page.locator("#signer-password").fill("secret123");
    await setCb("Sanity check", sanity);
    await setCb("LLM signing check", llm);
    if (llm) await page.locator("#llm-signing-prompt").fill("Each signer signs at the bottom of page 1.");
    await setCb("Automatic reminders", reminders !== false);
    if (reminders) await page.locator(".setting-select").selectOption(String(reminders));
  }
  await page.locator(".signature-modal").screenshot({ path: `${OUT}07_${tag}_dialog.png` });
  await page.getByRole("button", { name: /Review & send/ }).click();
  await page.locator(".site-dialog").waitFor();
  await page.waitForTimeout(300);
  await shot(page, `07_${tag}_confirm`);
  console.log(`--- ${tag} CONFIRM ---\n` + (await page.locator(".site-dialog").innerText()).replace(/\n+/g, " | "));
  return { sender, signers };
}
// A: LLM on -> just check summary, then cancel
await scenario("llm", { order: true, approval: true, same: true, sanity: true, pw: true, llm: true, reminders: 1, notify: false });
await page.locator(".site-dialog__button--secondary").click();
await page.locator(".signature-close").click();
// B: everything except LLM, send
const B = await scenario("b", { order: true, approval: true, same: true, sanity: true, pw: true, llm: false, reminders: 1, notify: false });
let resp = page.waitForResponse(r => r.url().includes("/api/send_contract"));
await page.locator(".site-dialog__button--primary").click();
let r = await resp; console.log("B send", r.status(), await r.text());
await page.waitForTimeout(800);
console.log("B modal open after send:", await page.locator(".signature-modal").count());
// C: order off, approval off
const C = await scenario("c", { order: false, approval: false, notify: true });
resp = page.waitForResponse(r => r.url().includes("/api/send_contract"));
await page.locator(".site-dialog__button--primary").click();
r = await resp; console.log("C send", r.status(), await r.text());
await page.waitForTimeout(800);
// reopen dialog to see what state is kept
await openSendDialog(page);
await page.locator(".signature-modal").screenshot({ path: `${OUT}07_reopen_after_send.png` });
console.log("reopen signer values:", await page.locator(".signer-card input").evaluateAll(is => is.map(i => i.value)));
await page.locator(".signature-close").click();
// mail
await new Promise(r => setTimeout(r, 15000));
for (const [k, S] of [["B", B], ["C", C]]) {
  for (const s of S.signers) { const m = await mail(s); console.log(k, s, m.length, m.map(x => x.subject + " " + JSON.stringify(x.links)).join(" ; ")); }
  const sm = await mail(S.sender); console.log(k, "sender", sm.map(x => x.subject).join(" ; "));
}
console.log("RUN", run);
dumpLog("07_options", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
