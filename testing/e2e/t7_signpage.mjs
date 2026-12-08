import { launch, shot, OUT, mail } from "./editor_lib.mjs";
const { browser, page, log } = await launch();
const m = await mail("editor-signer7b1a9ci3@mock.test");
await page.goto(m[0].links[0]);
await page.waitForTimeout(2500);
await shot(page, "07_b_signpage_locked");
console.log((await page.locator("body").innerText()).slice(0, 400).replace(/\n+/g, " | "));
const pw = page.locator("input[type=password]");
if (await pw.count()) {
  await pw.fill("wrongpw"); await pw.press("Enter"); await page.waitForTimeout(1200);
  console.log("wrong:", (await page.locator("body").innerText()).slice(0, 300).replace(/\n+/g, " | "));
  await pw.fill("secret123"); await pw.press("Enter"); await page.waitForTimeout(2500);
  await shot(page, "07_b_signpage_unlocked");
  console.log("right:", (await page.locator("body").innerText()).slice(0, 300).replace(/\n+/g, " | "));
}
console.log(log);
await browser.close();
