// Use case 4 (send with nothing added) + 6 (two tabs).
import { chromium } from "playwright";
const [link, out, signed] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const a = await ctx.newPage(), b = await ctx.newPage();
for (const p of [a, b]) { await p.goto(link); await p.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 }); }
await a.waitForTimeout(2000);
// --- case 4 in tab A
await a.getByRole("button", { name: /Send signed document/ }).click();
await a.waitForTimeout(500);
const d1 = await a.locator("[role=dialog], [role=alertdialog]").innerText();
console.log("warning dialog:", d1.replace(/\n+/g, " | "));
await a.screenshot({ path: `${out}/4-warning.png` });
await a.getByRole("button", { name: "Go back and sign" }).click();
await a.waitForTimeout(300);
console.log("after go back, dialogs:", await a.locator("[role=dialog], [role=alertdialog]").count(), "stage still sign:", await a.getByRole("button", { name: "Add signature" }).isVisible());
// Escape closes?
await a.getByRole("button", { name: /Send signed document/ }).click();
await a.waitForTimeout(300);
await a.keyboard.press("Escape");
await a.waitForTimeout(300);
console.log("after Escape dialogs:", await a.locator("[role=dialog], [role=alertdialog]").count());
// Send anyway -> confirm -> server rejects unchanged?
await a.getByRole("button", { name: /Send signed document/ }).click();
await a.getByRole("button", { name: "Send anyway" }).click();
await a.waitForTimeout(300);
console.log("second dialog:", (await a.locator("[role=dialog], [role=alertdialog]").innerText()).replace(/\n+/g, " | "));
await a.getByRole("button", { name: "Send", exact: true }).click();
await a.locator(".sign-error--banner").waitFor({ timeout: 20000 });
console.log("send anyway result:", await a.locator(".sign-error--banner").innerText());
await a.screenshot({ path: `${out}/4-send-anyway-result.png` });

// --- case 6: tab A uploads and sends; tab B (still on sign stage) then sends too
await a.getByRole("radio", { name: /Upload a signed PDF/ }).click().catch(() => {});
const [fc] = await Promise.all([a.waitForEvent("filechooser"), a.getByRole("button", { name: /Drop your signed PDF here/ }).click()]);
await fc.setFiles(signed);
await a.getByRole("button", { name: /Send signed document/ }).click();
await a.getByRole("button", { name: "Send", exact: true }).click();
await a.getByText(/Checking your document|Last step/).first().waitFor({ timeout: 20000 });
console.log("tab A:", (await a.locator(".sign-status h2").innerText()));
// tab B
await b.bringToFront();
await b.getByRole("radio", { name: /Upload a signed PDF/ }).click().catch(() => {});
const [fc2] = await Promise.all([b.waitForEvent("filechooser"), b.getByRole("button", { name: /Drop your signed PDF here/ }).click()]);
await fc2.setFiles(signed);
await b.getByRole("button", { name: /Send signed document/ }).click();
await b.getByRole("button", { name: "Send", exact: true }).click();
await b.waitForTimeout(2500);
console.log("tab B banner:", await b.locator(".sign-error--banner").innerText().catch(() => "(none)"));
console.log("tab B status:", await b.locator(".sign-status h2").innerText().catch(() => "(none)"));
await b.screenshot({ path: `${out}/6-tab-b.png` });
await browser.close();
