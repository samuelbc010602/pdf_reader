// Folders: create, rename, move via menu, drag-and-drop, search, filters, delete.
import { openBrowser, login, gotoDashboard, shot, row, SITE } from "./dashboard_lib.mjs";

const mail = process.argv[2];
const { browser, context, page } = await openBrowser();
await login(context, mail);
await gotoDashboard(page);
const api = async () => (await (await context.request.get(`${SITE}/api/dashboard/contracts`)).json()).contracts;
const folders = async () => (await (await context.request.get(`${SITE}/api/dashboard/folders`)).json()).folders;
const log = (...a) => console.log(...a);
const sidebar = page.locator(".folder-sidebar");

// cleanup from earlier runs
for (const f of await folders()) { const c = await (await context.request.get(`${SITE}/api/csrf`)).json(); await context.request.delete(`${SITE}/api/dashboard/folders/${f.folder_id}`, { headers: { "X-CSRFToken": c.csrf_token } }); }
await page.reload(); await gotoDashboard(page);
// create
await sidebar.locator(".folder-sidebar__new").click();
await sidebar.getByPlaceholder("Folder name").fill("Clients A");
await sidebar.getByPlaceholder("Folder name").press("Enter");
await page.waitForTimeout(800);
log("after create:", JSON.stringify(await folders()));
await shot(page, "uc4-1-created", { fullPage: false });

// duplicate name
await sidebar.locator(".folder-sidebar__new").click();
await sidebar.getByPlaceholder("Folder name").fill("clients a");
await sidebar.getByPlaceholder("Folder name").press("Enter");
await page.waitForTimeout(800);
log("dup error text:", JSON.stringify(await page.locator("[role=alert], .error-message, .folder-sidebar__error").allInnerTexts()));
await shot(page, "uc4-2-duplicate", { fullPage: false });
await sidebar.getByPlaceholder("Folder name").press("Escape");

// rename
await sidebar.locator(".folder-item").filter({ hasText: "Clients A" }).hover();
await sidebar.getByRole("button", { name: "Rename folder Clients A" }).click();
const inp = sidebar.locator(".folder-name-form input");
await inp.fill("Clients Renamed");
await inp.press("Enter");
await page.waitForTimeout(800);
log("after rename:", JSON.stringify(await folders()));

// second folder
await sidebar.locator(".folder-sidebar__new").click();
await sidebar.getByPlaceholder("Folder name").fill("Archive");
await sidebar.getByPlaceholder("Folder name").press("Enter");
await page.waitForTimeout(800);
const fl = await folders();
const renamed = fl.find((f) => f.name === "Clients Renamed");
const archive = fl.find((f) => f.name === "Archive");

// move via menu (creating a folder opens it, so go back to All contracts)
await sidebar.locator(".folder-item").filter({ hasText: "All contracts" }).locator(".folder-item__button").click();
await page.waitForTimeout(500);
let r = row(page, "Dash UC1 sequential");
await r.locator(".folder-menu__toggle").click();
await r.getByRole("menuitemradio", { name: "Clients Renamed" }).click();
await page.waitForTimeout(1000);
let cs = await api();
log("menu move -> folder_id", cs.find((c) => c.title === "Dash UC1 sequential").folder_id, "expected", renamed.folder_id);
await shot(page, "uc4-3-moved-menu", { fullPage: false });

// drag-and-drop
r = row(page, "Dash UC1 direct");
const target = sidebar.locator(".folder-item").filter({ hasText: "Archive" });
await r.locator(".contract-item-header").dragTo(target);
await page.waitForTimeout(1200);
cs = await api();
log("dnd move -> folder_id", cs.find((c) => c.title === "Dash UC1 direct").folder_id, "expected", archive.folder_id);

// select folder view
await target.locator(".folder-item__button").click();
await page.waitForTimeout(600);
log("Archive view titles:", JSON.stringify(await page.locator(".contract-item strong").allInnerTexts()));
await shot(page, "uc4-4-archive-view", { fullPage: false });
await sidebar.locator(".folder-item").filter({ hasText: "All contracts" }).locator(".folder-item__button").click();
await page.waitForTimeout(400);

// search
const search = page.getByLabel("Search contracts");
for (const q of ["alpha", "Zeta", "dashboard-signer2", String(cs.find((c) => c.title === "Dash UC1 sequential").contract_id), "nomatchxyz"]) {
  await search.fill(q);
  await page.waitForTimeout(400);
  log(`search "${q}":`, JSON.stringify(await page.locator(".contract-item strong").allInnerTexts()));
}
await shot(page, "uc4-5-search-nomatch", { fullPage: false });
await search.fill("");

// filters
for (const f of ["Pending", "Completed", "Needs action", "Failed / declined", "All"]) {
  await page.locator(".dashboard-filters button, button").filter({ hasText: new RegExp(`^\\s*${f.replace("/", "\\/")}\\s*$`) }).first().click();
  await page.waitForTimeout(400);
  log(`filter ${f}:`, JSON.stringify(await page.locator(".contract-item strong").allInnerTexts()));
}
await page.getByLabel("Filter by signer").selectOption({ label: "Zeta Person" }).catch((e) => log("signer filter option missing", e.message));
await page.waitForTimeout(400);
log("signer filter Zeta:", JSON.stringify(await page.locator(".contract-item strong").allInnerTexts()));
log("signer options:", JSON.stringify(await page.getByLabel("Filter by signer").locator("option").allInnerTexts()));
await page.getByLabel("Filter by signer").selectOption("all");
await page.getByLabel("Sort contracts").selectOption("title");
await page.waitForTimeout(300);
log("sort title:", JSON.stringify(await page.locator(".contract-item strong").allInnerTexts()));
await page.getByLabel("Sort contracts").selectOption("newest");

// delete folder (with contract in it) -> contract unfiled
await sidebar.locator(".folder-item").filter({ hasText: "Archive" }).hover();
await sidebar.getByRole("button", { name: "Delete folder Archive" }).click();
await page.waitForTimeout(400);
await shot(page, "uc4-6-delete-confirm", { fullPage: false });
await page.getByRole("button", { name: "Delete folder" }).last().click();
await page.waitForTimeout(1000);
cs = await api();
log("after delete folders:", JSON.stringify(await folders()), "direct folder_id:", cs.find((c) => c.title === "Dash UC1 direct").folder_id);
await shot(page, "uc4-7-after-delete", { fullPage: false });
await browser.close();
