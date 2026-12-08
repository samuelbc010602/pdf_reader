// Use case 1: browser signing happy path (Draw, Type, Upload signature + Text)
import { chromium } from "playwright";
const [link, out, sigPng] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
await page.goto(link);
const addSig = page.getByRole("button", { name: "Add signature" });
await addSig.waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);

// locate page canvas area (first rendered page)
const pageBox = async () => {
  const boxes = await page.locator("img, canvas").evaluateAll(() => []);
  return null;
};
const pdfPage = page.locator(".signing-viewer__canvas");
await page.evaluate(() => window.scrollTo(0, document.querySelector(".signing-viewer").getBoundingClientRect().top + window.scrollY - 10));
await page.waitForTimeout(500);
let vb = await pdfPage.boundingBox();
console.log("viewer box", vb);
const cx = vb.x + vb.width / 2;

// --- Draw
await addSig.click();
await page.waitForTimeout(800);
const dlgCanvas = page.locator("canvas").filter({ visible: true }).last();
const cb = await page.getByRole("heading", { name: "Create Signature" }).isVisible();
console.log("dialog visible", cb);
const drawCanvas = page.locator("canvas").last();
const db = await drawCanvas.boundingBox();
console.log("draw canvas", db);
await page.mouse.move(db.x + 40, db.y + 90);
await page.mouse.down();
for (let i = 0; i < 30; i++) await page.mouse.move(db.x + 40 + i * 12, db.y + 70 + Math.sin(i / 2) * 35, { steps: 2 });
await page.mouse.up();
await shot("10-draw-dialog");
await page.getByRole("button", { name: "Save" }).click();
await page.waitForTimeout(800);
await shot("11-placing");
console.log("hint:", await page.locator(".signing-viewer__hint").innerText());
await page.mouse.click(cx - 100, vb.y + 250);
await page.waitForTimeout(800);
await shot("12-placed-draw");
console.log("hint after place:", await page.locator(".signing-viewer__hint").innerText());

// --- Type
const newSig = page.getByRole("button", { name: "New signature" });
console.log("new sig visible", await newSig.isVisible());
await newSig.click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Type", exact: true }).click();
await page.waitForTimeout(400);
const inputs = page.locator("input[type=text], input:not([type])").filter({ visible: true });
console.log("text inputs", await inputs.count());
await inputs.last().fill("Signe Signer");
await shot("13-type-dialog");
await page.getByRole("button", { name: "Save" }).click();
await page.waitForTimeout(800);
await page.mouse.click(cx + 100, vb.y + 250);
await page.waitForTimeout(800);

// --- Upload
await newSig.click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "Upload", exact: true }).click();
await page.waitForTimeout(400);
await shot("14a-upload-tab");
const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Click or drag an image here").click()]);
await chooser.setFiles(sigPng);
await page.waitForTimeout(800);
await shot("14-upload-dialog");
await page.getByRole("button", { name: "Save" }).click();
await page.waitForTimeout(800);
await page.mouse.click(cx, vb.y + 350);
await page.waitForTimeout(800);

// --- Text
await page.getByRole("button", { name: "Text", exact: true }).click();
await page.waitForTimeout(400);
console.log("hint:", await page.locator(".signing-viewer__hint").innerText());
await page.mouse.click(cx - 100, vb.y + 150);
await page.waitForTimeout(600);
await page.keyboard.type("Signe Signer 22-11-2026");
await page.waitForTimeout(300);
await page.keyboard.press("Escape");
await page.mouse.click(vb.x + 20, vb.y + 100); // click gray area to deselect
await page.waitForTimeout(800);
await shot("15-all-added");

// --- Send
await page.getByRole("button", { name: /Send signed document/ }).click();
await page.waitForTimeout(600);
await shot("16-confirm");
const dialogText = await page.locator("[role=dialog], [role=alertdialog]").allInnerTexts();
console.log("dialog:", dialogText);
await page.getByRole("button", { name: "Send", exact: true }).click();
await page.getByText(/Checking your document|Last step: confirm with MitID/).first().waitFor({ timeout: 30000 });
await shot("17-after-submit");
await page.getByRole("link", { name: /Continue to MitID/ }).waitFor({ timeout: 60000 });
await shot("18-mitid");
const href = await page.getByRole("link", { name: /Continue to MitID/ }).getAttribute("href");
console.log("mitid href", href);
await browser.close();
