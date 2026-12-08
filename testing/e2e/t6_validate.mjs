import { launch, shot, openEditor, openPdf, openSendDialog, fillSigner, errorText, dumpLog, OUT } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
await openEditor(page);
await openPdf(page, OUT + "sample.pdf");
await openSendDialog(page);
const review = () => page.getByRole("button", { name: /Review & send/ }).click();
const confirmOpen = async () => (await page.locator(".site-dialog").count()) > 0;
async function check(label, tag) {
  await review(); await page.waitForTimeout(300);
  const err = await errorText(page);
  const conf = await confirmOpen();
  const visible = err ? await page.locator(".signature-error").evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }) : null;
  console.log(`${label}: error="${err}" errorInViewport=${visible} confirmOpened=${conf}`);
  if (conf) await page.locator(".site-dialog__button--secondary").click();
  if (tag) await shot(page, tag);
}
await check("A empty everything", "06_a_empty");
await page.locator(".guest-access-card input[type=email]").fill("not-an-email");
await page.locator("#guest-terms").check();
await check("B invalid sender");
await page.locator(".guest-access-card input[type=email]").fill("editor-sender6@mock.test");
await page.locator("#guest-terms").check();
await check("C sender ok, signer empty");
await fillSigner(page, 0, "", "editor-signer6a@mock.test");
await check("D missing name");
await fillSigner(page, 0, "Sig A", "bad@mail");
await check("E invalid signer email", "06_e_invalid");
await fillSigner(page, 0, "Sig A", "name@gmial.com");
await page.waitForTimeout(200);
const hint = await page.locator(".signer-field-hint").first().innerText().catch(() => "");
console.log("F typo hint:", hint);
await page.locator(".signer-card").first().scrollIntoViewIfNeeded();
await shot(page, "06_f_typo");
await page.locator(".signer-field-hint button").first().click();
console.log("F after click value:", await page.locator(".signer-card input[type=email]").first().inputValue());
// duplicates
await page.getByRole("button", { name: "+ Add signer" }).click();
await fillSigner(page, 1, "Sig B", "NAME@gmail.com ");
await page.waitForTimeout(200);
console.log("G dup hints:", await page.locator(".signer-field-hint--error").allInnerTexts());
await page.locator(".signer-card").nth(1).scrollIntoViewIfNeeded();
await shot(page, "06_g_dup");
await check("G duplicate");
await fillSigner(page, 1, "Sig B", "editor-signer6b@mock.test");
// reorder arrows
await page.getByRole("button", { name: "+ Add signer" }).click();
await fillSigner(page, 2, "Sig C", "editor-signer6c@mock.test");
const names = async () => (await page.locator(".signer-card").evaluateAll(cs => cs.map(c => c.querySelector(".signer-name-input").value))).join(",");
console.log("H before:", await names());
await page.getByRole("button", { name: "Move signer 3 up" }).click();
console.log("H after 3 up:", await names());
await page.getByRole("button", { name: "Move signer 1 down" }).click();
console.log("H after 1 down:", await names());
// drag: grip of signer 3 to above signer 1
const g3 = await page.locator(".signer-handle").nth(2).boundingBox();
const c1 = await page.locator(".signer-card").nth(0).boundingBox();
await page.mouse.move(g3.x + 5, g3.y + 5); await page.mouse.down();
await page.mouse.move(c1.x + 50, c1.y + 10, { steps: 15 });
await page.mouse.up();
await page.waitForTimeout(300);
console.log("I after mouse drag 3->top:", await names());
// HTML5 drag via dragTo
await page.locator(".signer-handle").nth(2).hover(); 
await page.locator(".signer-handle").nth(2).dispatchEvent("pointerdown");
await page.locator(".signer-card").nth(2).dragTo(page.locator(".signer-card").nth(0), { targetPosition: { x: 50, y: 5 } });
await page.waitForTimeout(300);
console.log("I after dragTo 3->top:", await names());
await shot(page, "06_i_reorder");
// 20 limit
for (let i = 3; i < 25; i++) { const b = page.getByRole("button", { name: "+ Add signer" }); if (await b.isDisabled()) { console.log("J add disabled at count", await page.locator(".signer-card").count()); break; } await b.click(); }
console.log("J count text:", await page.locator(".signer-count").innerText(), "|", await page.locator(".add-signer-row span").innerText());
await page.locator(".add-signer-row").scrollIntoViewIfNeeded();
await shot(page, "06_j_limit");
// remove extras
while (await page.locator(".signer-card").count() > 3) await page.locator(".remove-signer").last().click();
// LLM prompt required
await page.locator(".approval-toggle input").check();
await page.locator(".setting-row", { hasText: "LLM signing check" }).locator("input").check();
await check("K llm prompt missing", "06_k_llm");
await page.locator("#llm-signing-prompt").fill("Both parties sign at the bottom.");
await page.locator(".setting-row", { hasText: "LLM signing check" }).locator("input").uncheck();
// password < 6
await page.locator(".setting-row", { hasText: "Protect with a password" }).locator("input").check();
await page.locator("#signer-password").fill("abc");
await check("L password short", "06_l_pw");
await page.locator("#signer-password").fill("abcdef");
await check("M all valid -> confirm");
dumpLog("06_validate", log);
console.log(log.pageerrors, log.console.filter(c=>!c.includes("401")));
await browser.close();
