// Lists UI strings that are missing from src/i18n/locales/<lang>.js.
//
//   npm run i18n:check            -> report missing / unused keys
//   npm run i18n:check -- --json  -> print missing keys as JSON (for copying)
//
// Collected strings:
//   - literals passed to t(...) / translateNow(...) anywhere in src
//   - data that is translated when rendered: guide steps, status labels,
//     viewer toolbar labels, tool groups / option labels, editor messages
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = new URL("../src/", import.meta.url).pathname;
const LANGS = ["da", "sv", "no"];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "locales" ? [] : walk(path);
    return [".js", ".jsx"].includes(extname(path)) ? [path] : [];
  });
}

// JS string literal body -> value
const unescape = (raw, quote) =>
  raw.replace(/\\(.)/g, (_, c) => ({ n: "\n", t: "\t" })[c] ?? c).replace(new RegExp(`\\\\${quote}`, "g"), quote);

const STRING = String.raw`(["'])((?:\\.|(?!\1)[^\\\n])*)\1`;

function collect(source, pattern) {
  const found = [];
  for (const match of source.matchAll(pattern)) {
    found.push(unescape(match[2], match[1]));
  }
  return found;
}

const keys = new Set();
const add = (values) => values.forEach((value) => value.trim() && keys.add(value));

for (const file of walk(SRC)) {
  const source = readFileSync(file, "utf8");
  const rel = file.slice(SRC.length);

  add(collect(source, new RegExp(String.raw`\b(?:t|translateNow)\(\s*` + STRING, "g")));

  // t(err.message || "fallback"), setMessage(error.message || "fallback")
  add(collect(source, new RegExp(String.raw`\b(?:t|translateNow|setMessage)\([^()\n]*?\|\|\s*` + STRING, "g")));
  // translateNow(cond ? "A" : "B")
  for (const match of source.matchAll(new RegExp(String.raw`\btranslateNow\(\s*\w+\s*\?\s*` + STRING + String.raw`\s*:\s*` + STRING.replaceAll("\\1", "\\3"), "g"))) {
    add([unescape(match[2], match[1]), unescape(match[4], match[3])]);
  }
  // line("Label", value) in the signature confirmation summary
  add(collect(source, new RegExp(String.raw`\bline\(\s*` + STRING, "g")));

  // errorText(err, "fallback") in Profile.jsx
  add(collect(source, new RegExp(String.raw`\berrorText\(\s*\w+,\s*` + STRING, "g")));

  if (rel.endsWith("i18n/serverMessages.js")) {
    add(collect(source, new RegExp(STRING, "g")));
  }

  if (rel.endsWith("guide/guideSteps.js")) {
    add(collect(source, new RegExp(String.raw`\b(?:title|text):\s*` + STRING, "g")));
  }

  if (rel.endsWith("dashboard/dashboard.jsx")) {
    const block = source.slice(source.indexOf("const STATUS_LABELS"), source.indexOf("};", source.indexOf("const STATUS_LABELS")));
    add(collect(block, new RegExp(String.raw`:\s*` + STRING, "g")));
  }

  if (rel.endsWith("toolbar/toolbar.jsx")) {
    add(collect(source, new RegExp(String.raw`\b(?:label|group):\s*` + STRING, "g")));
  }

  if (rel.endsWith("tools/toolDefinitions.jsx")) {
    // [value, "Label"] option pairs
    add(collect(source, new RegExp(String.raw`\[\s*"[^"]*",\s*` + STRING + String.raw`\s*\]`, "g")));
    // textConverter({ label, description, hint })
    const converters = source.slice(source.indexOf("const wordToPdf"));
    add(collect(converters, new RegExp(String.raw`\b(?:label|description|hint):\s*` + STRING, "g")));
    const meta = source.slice(source.indexOf("const METADATA_LABELS"), source.indexOf("};", source.indexOf("const METADATA_LABELS")));
    add(collect(meta, new RegExp(String.raw`:\s*` + STRING, "g")));
    const groups = source.slice(source.indexOf("export const TOOL_GROUPS"));
    add(collect(groups, new RegExp(STRING, "g")));
  }

  if (rel.endsWith("pdf_editors/pdfEditor.jsx")) {
    add(collect(source, new RegExp(String.raw`\b(?:setMessage|Error)\(\s*` + STRING, "g")));
  }
}

// Template gallery: titles, descriptions and categories (first tag).
const templateIndex = new URL("../public/templates/index.json", import.meta.url);
try {
  for (const entry of JSON.parse(readFileSync(templateIndex, "utf8"))) {
    add([entry.title, entry.description, entry.tags?.[0] ?? ""]);
  }
} catch {
  // No templates downloaded yet.
}

// Shown as-is in every language (examples of stamped text, numbers, ...).
const IGNORE = new Set([
  "center", "180°", "A4", "1", "1 / 10", "- 1 -",
  "Page 1 of 10", "Side 1 af 10", "Sida 1 av 10", "Side 1 av 10",
  "eID",
]);
for (const key of [...keys]) {
  if (IGNORE.has(key) || !/[A-Za-z]/.test(key)) keys.delete(key);
}

let missingTotal = 0;
const json = process.argv.includes("--json");
const output = {};

for (const lang of LANGS) {
  const url = pathToFileURL(join(SRC, "i18n/locales", `${lang}.js`));
  const dictionary = (await import(url)).default;
  const missing = [...keys].filter((key) => !Object.hasOwn(dictionary, key));
  const unused = Object.keys(dictionary).filter((key) => !keys.has(key));
  missingTotal += missing.length;
  output[lang] = missing;

  if (!json) {
    console.log(`\n${lang}: ${missing.length} missing, ${unused.length} unused (of ${keys.size})`);
    missing.forEach((key) => console.log(`  missing: ${JSON.stringify(key)}`));
    unused.forEach((key) => console.log(`  unused:  ${JSON.stringify(key)}`));
  }
}

if (json) console.log(JSON.stringify(output.da, null, 2));

process.exitCode = missingTotal ? 1 : 0;
