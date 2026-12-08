// Use cases 2 + 3: upload path (file chooser, drag-and-drop, download link) and sanity rejections.
import { chromium } from "playwright";
import fs from "node:fs";
const [link, out, filesDir, prefix = "2", vw = "1280", vh = "900"] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: +vw, height: +vh }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && console.log("  console:", m.text().slice(0, 150)));
const shot = (n, full = false) => page.screenshot({ path: `${out}/${prefix}${n}.png`, fullPage: full });
await page.goto(link);
await page.getByRole("button", { name: "Add signature" }).waitFor({ timeout: 30000 });

// choose upload method -> file chooser opens
let [chooser] = await Promise.all([
  page.waitForEvent("filechooser", { timeout: 5000 }),
  page.getByRole("radio", { name: /Upload a signed PDF/ }).click(),
]);
console.log("filechooser opened on method click; accept:", await chooser.element().getAttribute("accept"));
await shot("0-upload-empty");
// download link
const dl = page.getByRole("link", { name: /Download the PDF/ });
console.log("download link visible:", await dl.isVisible());
const [download] = await Promise.all([page.waitForEvent("download"), dl.click()]);
const unchangedPath = `${filesDir}/unchanged-downloaded.pdf`;
await download.saveAs(unchangedPath);
console.log("downloaded:", download.suggestedFilename(), fs.statSync(unchangedPath).size, fs.readFileSync(unchangedPath).subarray(0, 5).toString());

async function tryFile(name, label) {
  const [fc] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 5000 }),
    (await page.getByRole("button", { name: "Choose another file" }).isVisible())
      ? page.getByRole("button", { name: "Choose another file" }).click()
      : page.getByRole("button", { name: /Drop your signed PDF here/ }).click(),
  ]);
  await fc.setFiles(name);
  await page.waitForTimeout(300);
  const fileBox = (await page.locator(".sign-file").count()) ? await page.locator(".sign-file").innerText() : "(no file shown)";
  const pre = (await page.locator(".sign-error--banner").count()) ? await page.locator(".sign-error--banner").innerText() : "";
  if (pre) {
    console.log(`[${label}] rejected client-side: ${pre} | file box: ${fileBox.replace(/\n/g, " ")}`);
    await shot(`-${label}`);
    await page.locator(".sign-error--banner button").click();
    return;
  }
  console.log(`[${label}] file box: ${fileBox.replace(/\n/g, " ")} | bar: ${await page.locator(".sign-actionbar span").first().innerText()}`);
  await page.getByRole("button", { name: /Send signed document/ }).click();
  const dlgRows = await page.locator("[role=dialog], [role=alertdialog]").innerText().catch(() => "");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const banner = page.locator(".sign-error--banner");
  try {
    await banner.waitFor({ timeout: 15000 });
    console.log(`[${label}] banner: ${await banner.innerText()}`);
  } catch {
    console.log(`[${label}] no banner; main: ${(await page.locator("main").innerText()).slice(0, 200).replace(/\n/g, " | ")}`);
  }
  await shot(`-${label}`);
  if (await banner.count()) await page.locator(".sign-error--banner button").click();
  if (label === "unchanged") console.log("  confirm dialog had:", dlgRows.replace(/\n/g, " | "));
}

for (const [f, l] of [
  [unchangedPath, "unchanged"],
  [`${filesDir}/different.pdf`, "different"],
  [`${filesDir}/twopages.pdf`, "pagecount"],
  [`${filesDir}/encrypted.pdf`, "encrypted"],
  [`${filesDir}/notpdf.pdf`, "notpdf"],
  [`${filesDir}/big.pdf`, "big"],
]) await tryFile(f, l);

// drag-and-drop the valid file anywhere on the page
const bytes = fs.readFileSync(`${filesDir}/signed.pdf`).toString("base64");
const dt = await page.evaluateHandle((b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const d = new DataTransfer();
  d.items.add(new File([bin], "dropped-signed.pdf", { type: "application/pdf" }));
  return d;
}, bytes);
await page.dispatchEvent("main", "dragenter", { dataTransfer: dt });
await page.dispatchEvent("main", "dragover", { dataTransfer: dt });
await page.waitForTimeout(300);
console.log("overlay visible:", await page.locator(".sign-dropoverlay").isVisible());
await shot("1-drop-overlay");
await page.dispatchEvent("main", "drop", { dataTransfer: dt });
await page.waitForTimeout(300);
console.log("overlay after drop:", await page.locator(".sign-dropoverlay").isVisible());
console.log("file box after drop:", (await page.locator(".sign-file").innerText()).replace(/\n/g, " "));
await shot("2-dropped");
if (process.env.SUBMIT === "1") {
  await page.getByRole("button", { name: /Send signed document/ }).click();
  console.log("confirm dialog:", (await page.locator("[role=dialog], [role=alertdialog]").innerText()).replace(/\n/g, " | "));
  await shot("3-confirm");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByText(/Checking your document|Last step/).first().waitFor({ timeout: 20000 });
  console.log("after submit:", (await page.locator("main").innerText()).slice(0, 160).replace(/\n/g, " | "));
}
await browser.close();
