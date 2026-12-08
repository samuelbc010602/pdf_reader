import { launch, OUT, SITE, openEditor, shot } from "./editor_lib.mjs";
const { browser, page } = await launch();
await openEditor(page);
await page.waitForLoadState("networkidle");
await page.locator(".pdf-empty-primary").click();
await page.waitForTimeout(900); await shot(page, "10_editor_loading_0.9s");
await page.waitForTimeout(700); await shot(page, "10_editor_loading_1.6s");
await browser.close();
