// Downloads ready-made templates from the pdfme playground
// (https://github.com/pdfme/pdfme, MIT licence) into public/templates/.
//
//   node scripts/fetch-pdfme-templates.mjs
//
// Writes:
//   public/templates/<id>.json   pdfme template (basePdf + schemas)
//   public/templates/index.json  gallery list (title, description, tags, ...)
//   public/templates/LICENSE.md  pdfme's licence + attribution
//
// Templates whose field types or fonts the editor does not support are
// skipped (see SUPPORTED_TYPES / the font check below). The files are
// committed so the app does not depend on GitHub at runtime.
import { mkdir, writeFile } from "node:fs/promises";

const REPO_RAW = "https://raw.githubusercontent.com/pdfme/pdfme/main";
const ASSETS = `${REPO_RAW}/playground/public/template-assets`;
const OUT = new URL("../public/templates/", import.meta.url);

// General-purpose templates (the playground also has many Japanese
// government forms, which are left out).
const WANTED = [
  "invoice",
  "invoice-blue",
  "invoice-green",
  "invoice-white",
  "new-sale-quotation",
  "quotes",
  "certificate-black",
  "certificate-blue",
  "certificate-gold",
  "certificate-white",
  "address-label-6",
  "address-label-10",
  "address-label-30",
  "z-fold-brochure",
  "pedigree",
  "qr-title",
  "qr-lines",
  "table-image-column",
  "location-arrow",
  "location-number",
];

// Field types registered in src/components/document/pdf_editors/pdfmePlugins.js
const SUPPORTED_TYPES = new Set([
  "text", "multiVariableText", "list", "table", "line", "rectangle", "ellipse",
  "image", "svg", "signature", "qrcode", "code128", "ean13",
  "dateTime", "date", "time", "select", "checkbox", "radioGroup",
]);

// Only pdfme's built-in font is available in the editor.
const SUPPORTED_FONTS = new Set([undefined, null, "", "Roboto"]);

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

// Older templates store each page as { name: schema }; the editor expects
// an array of schemas with a `name`.
function normalizeSchemas(schemas) {
  return schemas.map((page) =>
    Array.isArray(page)
      ? page
      : Object.entries(page).map(([name, schema]) => ({ name, ...schema }))
  );
}

function allSchemas(template) {
  const staticSchema =
    typeof template.basePdf === "object" && template.basePdf?.staticSchema
      ? template.basePdf.staticSchema
      : [];
  return [...template.schemas.flat(), ...staticSchema];
}

function problems(template) {
  const issues = [];
  for (const schema of allSchemas(template)) {
    if (!SUPPORTED_TYPES.has(schema.type)) issues.push(`type "${schema.type}"`);
    if (!SUPPORTED_FONTS.has(schema.fontName)) issues.push(`font "${schema.fontName}"`);
  }
  return [...new Set(issues)];
}

await mkdir(OUT, { recursive: true });

const index = [];

for (const id of WANTED) {
  try {
    const [template, metadata] = await Promise.all([
      fetchJson(`${ASSETS}/${id}/template.json`),
      fetchJson(`${ASSETS}/${id}/metadata.json`).catch(() => ({})),
    ]);

    template.schemas = normalizeSchemas(template.schemas);

    const issues = problems(template);
    if (issues.length) {
      console.log(`skip ${id}: unsupported ${issues.join(", ")}`);
      continue;
    }

    await writeFile(new URL(`${id}.json`, OUT), JSON.stringify(template));

    index.push({
      id,
      file: `${id}.json`,
      title: metadata.title || id,
      description: metadata.description || "",
      tags: metadata.tags || [],
      pages: template.schemas.length,
      fields: template.schemas.flat().length,
    });
    console.log(`ok   ${id}`);
  } catch (error) {
    console.log(`fail ${id}: ${error.message}`);
  }
}

await writeFile(new URL("index.json", OUT), JSON.stringify(index, null, 2) + "\n");

const licence = await (await fetch(`${REPO_RAW}/LICENSE.md`)).text();
await writeFile(
  new URL("LICENSE.md", OUT),
  "Templates in this folder come from the pdfme playground\n" +
    "(https://github.com/pdfme/pdfme/tree/main/playground/public/template-assets)\n" +
    "and are used under pdfme's MIT licence:\n\n" +
    licence
);

console.log(`\n${index.length} templates written to public/templates/`);
