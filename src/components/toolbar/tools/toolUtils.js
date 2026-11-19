// Shared helpers for the PDF tools (see toolDefinitions.jsx).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { t } from "@/i18n";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
export { pdfjsLib };

// --------------------------------------------------
// Files
// --------------------------------------------------

export function isPdf(file) {
  return (
    file?.type === "application/pdf" ||
    file?.name?.toLowerCase().endsWith(".pdf")
  );
}

export function baseName(name = "document") {
  return name.replace(/\.[^.]+$/, "");
}

export function pdfFile(bytes, name) {
  return new File([bytes], name, { type: "application/pdf" });
}

// Small helpers live in fileHelpers.js (no PDF libraries); re-exported here.
export { downloadFile, formatBytes } from "./fileHelpers";

export async function loadPdf(file) {
  try {
    return await PDFDocument.load(await file.arrayBuffer());
  } catch {
    throw new Error(
      t("Could not read {name}. It may be encrypted or not a valid PDF.", { name: file.name })
    );
  }
}

export async function countPages(file) {
  try {
    return (await loadPdf(file)).getPageCount();
  } catch {
    return null;
  }
}

// --------------------------------------------------
// Page ranges: "1-3, 5, 8-10" -> zero-based indices (order kept)
// --------------------------------------------------

export function parsePageRanges(input, pageCount, { emptyMeansAll = true } = {}) {
  if (!input?.trim()) {
    if (emptyMeansAll) return Array.from({ length: pageCount }, (_, i) => i);
    throw new Error(t("Enter at least one page."));
  }

  const result = [];

  for (const rawPart of input.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;

    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error(t('Invalid page range: "{part}"', { part }));

    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);

    if (start < 1 || end > pageCount) {
      throw new Error(t('"{part}" is outside the document (it has {count} pages).', { part, count: pageCount }));
    }

    const step = start <= end ? 1 : -1;
    for (let page = start; page !== end + step; page += step) {
      result.push(page - 1);
    }
  }

  return result;
}

// --------------------------------------------------
// Rendering (pdf.js)
// --------------------------------------------------

export async function openWithPdfJs(file) {
  return pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
}

export async function renderPageToCanvas(pdf, pageNumber, scale) {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);

  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("Could not create a canvas context."));

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;

  // Size of the page in PDF points (scale 1).
  const base = page.getViewport({ scale: 1 });
  return { canvas, width: base.width, height: base.height };
}

export function canvasToBlob(canvas, type = "image/png", quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(t("Could not render the page.")))),
      type,
      quality
    );
  });
}

// --------------------------------------------------
// Simple document writer: blocks -> PDF (used by HTML / Markdown / Word)
// blocks: [{ type: "h1".."h6" | "p" | "li" | "code" | "quote" | "hr", text }]
// --------------------------------------------------

const PAGE = { width: 595.28, height: 841.89, margin: 56 }; // A4

const BLOCK_STYLE = {
  h1: { size: 22, font: "bold", before: 14, after: 8 },
  h2: { size: 18, font: "bold", before: 12, after: 6 },
  h3: { size: 15, font: "bold", before: 10, after: 5 },
  h4: { size: 13, font: "bold", before: 8, after: 4 },
  h5: { size: 12, font: "bold", before: 6, after: 3 },
  h6: { size: 11, font: "bold", before: 6, after: 3 },
  p: { size: 11, font: "regular", before: 0, after: 8 },
  li: { size: 11, font: "regular", before: 0, after: 3, indent: 16, bullet: "•" },
  quote: { size: 11, font: "italic", before: 2, after: 8, indent: 16 },
  code: { size: 9.5, font: "mono", before: 2, after: 8, indent: 8 },
};

export async function blocksToPdf(blocks) {
  const pdf = await PDFDocument.create();
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
    mono: await pdf.embedFont(StandardFonts.Courier),
  };

  // Standard fonts only support WinAnsi characters; replace the rest.
  const encodable = new Map();
  const clean = (text, font) =>
    [...text]
      .map((ch) => {
        const key = `${ch}`;
        if (!encodable.has(key)) {
          try {
            font.encodeText(ch);
            encodable.set(key, true);
          } catch {
            encodable.set(key, false);
          }
        }
        return encodable.get(key) ? ch : "?";
      })
      .join("");

  const maxWidth = PAGE.width - PAGE.margin * 2;
  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;

  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };

  for (const block of blocks.length ? blocks : [{ type: "p", text: " " }]) {
    if (block.type === "hr") {
      if (y < PAGE.margin + 20) newPage();
      y -= 8;
      page.drawLine({
        start: { x: PAGE.margin, y },
        end: { x: PAGE.width - PAGE.margin, y },
        thickness: 0.75,
        color: rgb(0.75, 0.75, 0.75),
      });
      y -= 12;
      continue;
    }

    const style = BLOCK_STYLE[block.type] ?? BLOCK_STYLE.p;
    const font = fonts[style.font];
    const lineHeight = style.size * 1.35;
    const indent = style.indent ?? 0;
    const width = maxWidth - indent;

    y -= style.before;

    // Code keeps its own line breaks; other blocks wrap freely.
    const sourceLines =
      block.type === "code" ? block.text.split("\n") : [block.text.replace(/\s+/g, " ").trim()];

    const lines = [];
    for (const sourceLine of sourceLines) {
      const words = clean(sourceLine, font).split(" ");
      let current = "";
      for (const word of words) {
        const test = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(test, style.size) > width && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      lines.push(current);
    }

    lines.forEach((line, index) => {
      if (y - lineHeight < PAGE.margin) newPage();
      y -= lineHeight;

      if (index === 0 && style.bullet) {
        page.drawText(style.bullet, {
          x: PAGE.margin + indent - 10,
          y,
          size: style.size,
          font: fonts.regular,
        });
      }

      page.drawText(line, {
        x: PAGE.margin + indent,
        y,
        size: style.size,
        font,
        color: block.type === "quote" ? rgb(0.35, 0.35, 0.35) : rgb(0.08, 0.08, 0.08),
      });
    });

    y -= style.after;
  }

  return pdf.save();
}

// HTML string -> blocks
export function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, head, template").forEach((el) => el.remove());

  const blocks = [];
  const text = (el) => el.textContent.replace(/\s+/g, " ").trim();
  const LEAF = {
    H1: "h1", H2: "h2", H3: "h3", H4: "h4", H5: "h5", H6: "h6",
    P: "p", LI: "li", BLOCKQUOTE: "quote", PRE: "code", DT: "p", DD: "p",
    FIGCAPTION: "p", CAPTION: "p",
  };

  const walk = (node) => {
    let inline = "";
    const flush = () => {
      const value = inline.replace(/\s+/g, " ").trim();
      if (value) blocks.push({ type: "p", text: value });
      inline = "";
    };

    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        inline += child.textContent;
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName;
      if (LEAF[tag]) {
        flush();
        const value = tag === "PRE" ? child.textContent.replace(/\n$/, "") : text(child);
        if (value) blocks.push({ type: LEAF[tag], text: value });
      } else if (tag === "HR") {
        flush();
        blocks.push({ type: "hr" });
      } else if (tag === "BR") {
        inline += "\n";
        flush();
      } else if (tag === "TR") {
        flush();
        const cells = [...child.children].map(text).filter(Boolean);
        if (cells.length) blocks.push({ type: "p", text: cells.join("  |  ") });
      } else if (tag === "IMG") {
        const alt = child.getAttribute("alt");
        if (alt) inline += ` [${alt}] `;
      } else if (getComputedStyleDisplay(tag) === "inline") {
        inline += child.textContent;
      } else {
        flush();
        walk(child);
      }
    }
    flush();
  };

  walk(doc.body);
  return blocks;
}

const INLINE_TAGS = new Set([
  "A", "ABBR", "B", "BDI", "BDO", "CITE", "CODE", "DATA", "DFN", "EM", "I",
  "KBD", "LABEL", "MARK", "Q", "S", "SAMP", "SMALL", "SPAN", "STRONG", "SUB",
  "SUP", "TIME", "U", "VAR",
]);
function getComputedStyleDisplay(tag) {
  return INLINE_TAGS.has(tag) ? "inline" : "block";
}

// Markdown string -> blocks (headings, lists, quotes, code, rules, paragraphs)
export function markdownToBlocks(markdown) {
  const blocks = [];
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let paragraph = [];

  const inline = (s) =>
    s
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "[$1]")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/(\*|_)(.+?)\1/g, "$2")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/~~(.+?)~~/g, "$1");

  const flush = () => {
    if (paragraph.length) blocks.push({ type: "p", text: inline(paragraph.join(" ")) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;

    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      blocks.push({ type: "code", text: code.join("\n") });
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      flush();
      blocks.push({ type: `h${m[1].length}`, text: inline(m[2].replace(/#+\s*$/, "")) });
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ type: "hr" });
    } else if ((m = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/))) {
      flush();
      blocks.push({ type: "li", text: inline(m[1].replace(/^\[[ xX]\]\s*/, "")) });
    } else if ((m = line.match(/^\s*>\s?(.*)$/))) {
      flush();
      blocks.push({ type: "quote", text: inline(m[1]) });
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(line)) {
        const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
        blocks.push({ type: "p", text: cells.join("  |  ") });
      }
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}
