// Every tool in the "Tools" menu is described here. ToolDialog.jsx renders
// the shared flow (choose document -> options -> run -> preview / download /
// open) and calls `run` with the selected files and options.
//
// Tool shape:
//   id, label, icon, group, description, actionLabel
//   input: { accept, multiple, allowCurrent, hint }
//   defaultOptions, Options({ options, setOption, items })
//   run({ items, options, onProgress }) -> Promise<File>   (always a PDF)
import {
  Combine,
  Scissors,
  Trash2,
  RotateCw,
  Hash,
  Droplets,
  Minimize2,
  ScanText,
  Tags,
  Image as ImageIcon,
  Globe,
  FileText,
  FileType,
} from "lucide-react";
import { t } from "@/i18n";

// The tool list (labels, icons, option forms) is needed by the toolbar on
// every page load; the libraries that do the work (pdf-lib, pdf.js,
// tesseract, mammoth) are loaded only when a tool actually runs.
const loadLibs = async () => {
  const [pdfLib, utils] = await Promise.all([import("pdf-lib"), import("./toolUtils")]);
  return { ...pdfLib, ...utils };
};

const PDF_INPUT = {
  accept: ".pdf,application/pdf",
  multiple: false,
  allowCurrent: true,
  get hint() {
    return t("PDF file");
  },
};

// --------------------------------------------------
// Small form helpers used by the option panels
// --------------------------------------------------

export function Field({ label, hint, children }) {
  return (
    <label className="tool-field">
      <span className="tool-field__label">{label}</span>
      {children}
      {hint && 
        <span className="tool-field__hint">{hint}</span>
      }
    </label>
  );
}

// Option labels are English and translated here.
function Select({ value, onChange, options }) {
  return (
    <select className="tool-input" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, label]) => (
        <option key={v} value={v}>{t(label)}</option>
      ))}
    </select>
  );
}

function TextInput({ value, onChange, ...rest }) {
  return (
    <input
      className="tool-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
    />
  );
}

function NumberInput({ value, onChange, ...rest }) {
  return (
    <input
      className="tool-input"
      type="number"
      value={value}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      {...rest}
    />
  );
}

function Range({ value, onChange, min, max, step = 1, format = (v) => v }) {
  return (
    <div className="tool-range">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span>{format(value)}</span>
    </div>
  );
}

function Checkbox({ checked, onChange, label }) {
  return (
    <label className="tool-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

const pageRangeHint = () => t('e.g. "1-3, 5, 8-10". Leave empty for all pages.');

function hexToRgb(hex, rgb) {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const single = (items) => items[0].file;

// ==================================================
// Page tools
// ==================================================

const merge = {
  id: "merge",
  get label() { return t("Merge PDFs"); },
  icon: Combine,
  group: "Pages",
  get description() {
    return t("Combine several PDFs into one. Reorder the files and optionally pick which pages to keep from each.");
  },
  get actionLabel() { return t("Merge PDFs"); },
  get input() {
    return { ...PDF_INPUT, multiple: true, hint: t("Two or more PDF files") };
  },
  defaultOptions: { pages: {} },
  Options: ({ options, setOption, items }) =>
    items.length === 0 ? (
      <p className="tool-muted">{t("Add the PDFs you want to merge above.")}</p>
    ) : (
      <div className="tool-stack">
        {items.map((item, index) => (
          <Field key={item.id} label={`${index + 1}. ${item.file.name}`}>
            <TextInput
              placeholder={t("All pages")}
              value={options.pages[item.id] ?? ""}
              onChange={(v) => setOption("pages", { ...options.pages, [item.id]: v })}
            />
          </Field>
        ))}
        <span className="tool-field__hint">{pageRangeHint()}</span>
      </div>
    ),
  async run({ items, options, onProgress }) {
    const { PDFDocument, pdfFile, loadPdf, parsePageRanges } = await loadLibs();
    if (items.length < 2) throw new Error(t("Add at least two PDFs to merge."));
    const merged = await PDFDocument.create();

    for (const [index, item] of items.entries()) {
      onProgress(index / items.length, t("Adding {name}", { name: item.file.name }));
      const source = await loadPdf(item.file);
      const indices = parsePageRanges(options.pages[item.id] ?? "", source.getPageCount());
      const pages = await merged.copyPages(source, indices);
      pages.forEach((page) => merged.addPage(page));
    }

    return pdfFile(await merged.save(), "merged.pdf");
  },
};

const extract = {
  id: "extract",
  get label() { return t("Extract / reorder pages"); },
  icon: Scissors,
  group: "Pages",
  get description() {
    return t("Create a new PDF with only the pages you list, in the order you list them (e.g. \"3, 1-2\").");
  },
  get actionLabel() { return t("Extract pages"); },
  input: PDF_INPUT,
  defaultOptions: { pages: "" },
  Options: ({ options, setOption }) => (
    <Field label={t("Pages")} hint={t("e.g. \"1-3, 5\" or \"5-1\" to reverse.")}>
      <TextInput value={options.pages} placeholder="1-3, 5" onChange={(v) => setOption("pages", v)} />
    </Field>
  ),
  async run({ items, options }) {
    const { PDFDocument, baseName, pdfFile, loadPdf, parsePageRanges } = await loadLibs();
    const file = single(items);
    const source = await loadPdf(file);
    const indices = parsePageRanges(options.pages, source.getPageCount(), { emptyMeansAll: false });
    const out = await PDFDocument.create();
    (await out.copyPages(source, indices)).forEach((page) => out.addPage(page));
    return pdfFile(await out.save(), `${baseName(file.name)}_pages.pdf`);
  },
};

const removePages = {
  id: "delete-pages",
  get label() { return t("Delete pages"); },
  icon: Trash2,
  group: "Pages",
  get description() { return t("Remove pages from the PDF."); },
  get actionLabel() { return t("Delete pages"); },
  input: PDF_INPUT,
  defaultOptions: { pages: "" },
  Options: ({ options, setOption }) => (
    <Field label={t("Pages to delete")} hint={t("e.g. \"2, 4-6\".")}>
      <TextInput value={options.pages} placeholder="2, 4-6" onChange={(v) => setOption("pages", v)} />
    </Field>
  ),
  async run({ items, options }) {
    const { baseName, pdfFile, loadPdf, parsePageRanges } = await loadLibs();
    const file = single(items);
    const pdf = await loadPdf(file);
    const remove = new Set(parsePageRanges(options.pages, pdf.getPageCount(), { emptyMeansAll: false }));
    if (remove.size >= pdf.getPageCount()) throw new Error(t("You cannot delete every page."));
    [...remove].sort((a, b) => b - a).forEach((index) => pdf.removePage(index));
    return pdfFile(await pdf.save(), `${baseName(file.name)}_edited.pdf`);
  },
};

const rotate = {
  id: "rotate",
  get label() { return t("Rotate pages"); },
  icon: RotateCw,
  group: "Pages",
  get description() { return t("Rotate all pages or selected pages."); },
  get actionLabel() { return t("Rotate pages"); },
  input: PDF_INPUT,
  defaultOptions: { angle: "90", pages: "" },
  Options: ({ options, setOption }) => (
    <div className="tool-grid">
      <Field label={t("Rotation")}>
        <Select
          value={options.angle}
          onChange={(v) => setOption("angle", v)}
          options={[["90", "90° clockwise"], ["180", "180°"], ["270", "90° counter-clockwise"]]}
        />
      </Field>
      <Field label={t("Pages")} hint={pageRangeHint()}>
        <TextInput value={options.pages} placeholder={t("All pages")} onChange={(v) => setOption("pages", v)} />
      </Field>
    </div>
  ),
  async run({ items, options }) {
    const { degrees, baseName, pdfFile, loadPdf, parsePageRanges } = await loadLibs();
    const file = single(items);
    const pdf = await loadPdf(file);
    const pages = pdf.getPages();
    for (const index of new Set(parsePageRanges(options.pages, pages.length))) {
      const page = pages[index];
      page.setRotation(degrees((page.getRotation().angle + Number(options.angle)) % 360));
    }
    return pdfFile(await pdf.save(), `${baseName(file.name)}_rotated.pdf`);
  },
};

// ==================================================
// Stamp / enhance tools
// ==================================================

const POSITIONS = [
  ["bottom-center", "Bottom center"],
  ["bottom-right", "Bottom right"],
  ["bottom-left", "Bottom left"],
  ["top-center", "Top center"],
  ["top-right", "Top right"],
  ["top-left", "Top left"],
];

const pageNumbers = {
  id: "page-numbers",
  get label() { return t("Add page numbers"); },
  icon: Hash,
  group: "Edit",
  get description() { return t("Stamp page numbers on every page."); },
  get actionLabel() { return t("Add page numbers"); },
  input: PDF_INPUT,
  defaultOptions: {
    format: "Page {n} of {total}",
    position: "bottom-center",
    start: 1,
    fontSize: 10,
    skipFirst: false,
  },
  Options: ({ options, setOption }) => (
    <div className="tool-grid">
      <Field label={t("Format")}>
        <Select
          value={options.format}
          onChange={(v) => setOption("format", v)}
          options={[
            ["Page {n} of {total}", "Page 1 of 10"],
            ["{n} / {total}", "1 / 10"],
            ["{n}", "1"],
            ["- {n} -", "- 1 -"],
            ["Side {n} af {total}", "Side 1 af 10"],
            ["Sida {n} av {total}", "Sida 1 av 10"],
            ["Side {n} av {total}", "Side 1 av 10"],
          ]}
        />
      </Field>
      <Field label={t("Position")}>
        <Select value={options.position} onChange={(v) => setOption("position", v)} options={POSITIONS} />
      </Field>
      <Field label={t("Start at")}>
        <NumberInput min={0} value={options.start} onChange={(v) => setOption("start", v)} />
      </Field>
      <Field label={t("Font size")}>
        <NumberInput min={6} max={36} value={options.fontSize} onChange={(v) => setOption("fontSize", v)} />
      </Field>
      <Checkbox
        checked={options.skipFirst}
        onChange={(v) => setOption("skipFirst", v)}
        label={t("Don't number the first page (cover)")}
      />
    </div>
  ),
  async run({ items, options }) {
    const { StandardFonts, rgb, baseName, pdfFile, loadPdf } = await loadLibs();
    const file = single(items);
    const pdf = await loadPdf(file);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();
    const size = Number(options.fontSize) || 10;
    const offset = options.skipFirst ? 1 : 0;
    const total = pages.length - offset + (Number(options.start) || 1) - 1;
    const [vertical, horizontal] = options.position.split("-");

    pages.forEach((page, index) => {
      if (index < offset) return;
      const n = index - offset + (Number(options.start) || 1);
      const text = options.format.replace("{n}", n).replace("{total}", total);
      const { width, height } = page.getSize();
      const textWidth = font.widthOfTextAtSize(text, size);
      const margin = 28;
      const x =
        horizontal === "left" ? margin : horizontal === "right" ? width - margin - textWidth : (width - textWidth) / 2;
      const y = vertical === "top" ? height - margin - size : margin - size / 2 + 6;
      page.drawText(text, { x, y, size, font, color: rgb(0.3, 0.3, 0.3) });
    });

    return pdfFile(await pdf.save(), `${baseName(file.name)}_numbered.pdf`);
  },
};

const WATERMARK_PLACEMENTS = [
  ["across", "Across the whole page (diagonal)"],
  ["center", "Center"],
  ["top-left", "Top left"],
  ["top-center", "Top center"],
  ["top-right", "Top right"],
  ["middle-left", "Middle left"],
  ["middle-right", "Middle right"],
  ["bottom-left", "Bottom left"],
  ["bottom-center", "Bottom center"],
  ["bottom-right", "Bottom right"],
  ["custom", "Custom position…"],
];

const watermark = {
  id: "watermark",
  get label() { return t("Add watermark"); },
  icon: Droplets,
  group: "Edit",
  get description() {
    return t("Place a text watermark (e.g. CONFIDENTIAL or KOPI) on the pages. By default it is written diagonally across the whole page.");
  },
  get actionLabel() { return t("Add watermark"); },
  input: PDF_INPUT,
  defaultOptions: {
    text: "CONFIDENTIAL",
    placement: "across",
    customX: 50,
    customY: 50,
    fontSize: 60,
    opacity: 0.15,
    rotation: 45,
    color: "#d32f2f",
    pages: "",
  },
  Options: ({ options, setOption }) => {
    const across = options.placement === "across";
    return (
      <div className="tool-grid">
        <Field label={t("Text")}>
          <TextInput value={options.text} onChange={(v) => setOption("text", v)} />
        </Field>
        <Field label={t("Color")}>
          <input
            type="color"
            className="tool-input tool-input--color"
            value={options.color}
            onChange={(e) => setOption("color", e.target.value)}
          />
        </Field>
        <Field label={t("Position")}>
          <Select
            value={options.placement}
            onChange={(v) => setOption("placement", v)}
            options={WATERMARK_PLACEMENTS}
          />
        </Field>
        {options.placement === "custom" && (
          <>
            <Field label={t("From left")} hint={t("Center of the watermark, % of page width")}>
              <Range min={0} max={100} value={options.customX} onChange={(v) => setOption("customX", v)} format={(v) => `${v}%`} />
            </Field>
            <Field label={t("From top")} hint={t("Center of the watermark, % of page height")}>
              <Range min={0} max={100} value={options.customY} onChange={(v) => setOption("customY", v)} format={(v) => `${v}%`} />
            </Field>
          </>
        )}
        {!across && (
          <>
            <Field label={t("Size")}>
              <Range min={8} max={140} value={options.fontSize} onChange={(v) => setOption("fontSize", v)} format={(v) => `${v}pt`} />
            </Field>
            <Field label={t("Angle")}>
              <Range min={-90} max={90} step={5} value={options.rotation} onChange={(v) => setOption("rotation", v)} format={(v) => `${v}°`} />
            </Field>
          </>
        )}
        <Field label={t("Opacity")}>
          <Range min={0.05} max={1} step={0.05} value={options.opacity} onChange={(v) => setOption("opacity", v)} format={(v) => `${Math.round(v * 100)}%`} />
        </Field>
        <Field label={t("Pages")} hint={pageRangeHint()}>
          <TextInput value={options.pages} placeholder={t("All pages")} onChange={(v) => setOption("pages", v)} />
        </Field>
      </div>
    );
  },
  async run({ items, options }) {
    const { StandardFonts, rgb, degrees, baseName, pdfFile, loadPdf, parsePageRanges } = await loadLibs();
    const text = options.text.trim();
    if (!text) throw new Error(t("Enter the watermark text."));
    const file = single(items);
    const pdf = await loadPdf(file);
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pages = pdf.getPages();
    const margin = 24;

    for (const index of new Set(parsePageRanges(options.pages, pages.length))) {
      const page = pages[index];
      const { width, height } = page.getSize();

      let size = options.fontSize;
      let angleDeg = options.rotation;
      let cx;
      let cy;

      if (options.placement === "across") {
        // Corner-to-corner diagonal, text spanning ~80% of it.
        angleDeg = (Math.atan2(height, width) * 180) / Math.PI;
        size = (0.8 * Math.hypot(width, height)) / font.widthOfTextAtSize(text, 1);
        size = Math.min(size, Math.min(width, height) * 0.3); // keep short words sensible
        cx = width / 2;
        cy = height / 2;
      }

      const angle = (angleDeg * Math.PI) / 180;
      const textWidth = font.widthOfTextAtSize(text, size);
      const textHeight = font.heightAtSize(size);

      if (options.placement === "custom") {
        cx = (options.customX / 100) * width;
        cy = (1 - options.customY / 100) * height;
      } else if (options.placement !== "across") {
        // Size of the rotated text's bounding box, so it stays inside the margins.
        const boxW = Math.abs(Math.cos(angle)) * textWidth + Math.abs(Math.sin(angle)) * textHeight;
        const boxH = Math.abs(Math.sin(angle)) * textWidth + Math.abs(Math.cos(angle)) * textHeight;
        const [vertical, horizontal] =
          options.placement === "center" ? ["middle", "center"] : options.placement.split("-");

        cx =
          horizontal === "left" ? margin + boxW / 2
          : horizontal === "right" ? width - margin - boxW / 2
          : width / 2;
        cy =
          vertical === "top" ? height - margin - boxH / 2
          : vertical === "bottom" ? margin + boxH / 2
          : height / 2;
      }

      // pdf-lib rotates around the text origin; shift it so (cx, cy) is the text's center.
      const x = cx - (Math.cos(angle) * textWidth) / 2 + (Math.sin(angle) * textHeight) / 2;
      const y = cy - (Math.sin(angle) * textWidth) / 2 - (Math.cos(angle) * textHeight) / 2;

      page.drawText(text, {
        x,
        y,
        size,
        font,
        color: hexToRgb(options.color, rgb),
        opacity: options.opacity,
        rotate: degrees(angleDeg),
      });
    }

    return pdfFile(await pdf.save(), `${baseName(file.name)}_watermarked.pdf`);
  },
};

const METADATA_LABELS = { title: "Title", author: "Author", subject: "Subject", keywords: "Keywords" };

const metadata = {
  id: "metadata",
  get label() { return t("Edit properties"); },
  icon: Tags,
  group: "Edit",
  get description() { return t("Set the document title, author, subject and keywords. Empty fields are left unchanged."); },
  get actionLabel() { return t("Save properties"); },
  input: PDF_INPUT,
  defaultOptions: { title: "", author: "", subject: "", keywords: "" },
  Options: ({ options, setOption }) => (
    <div className="tool-grid">
      {["title", "author", "subject", "keywords"].map((key) => (
        <Field key={key} label={t(METADATA_LABELS[key])} hint={key === "keywords" ? t("Comma separated") : undefined}>
          <TextInput value={options[key]} onChange={(v) => setOption(key, v)} />
        </Field>
      ))}
    </div>
  ),
  async run({ items, options }) {
    const { pdfFile, loadPdf } = await loadLibs();
    const file = single(items);
    const pdf = await loadPdf(file);
    if (options.title.trim()) pdf.setTitle(options.title.trim());
    if (options.author.trim()) pdf.setAuthor(options.author.trim());
    if (options.subject.trim()) pdf.setSubject(options.subject.trim());
    if (options.keywords.trim()) pdf.setKeywords(options.keywords.split(",").map((k) => k.trim()).filter(Boolean));
    pdf.setModificationDate(new Date());
    return pdfFile(await pdf.save(), file.name);
  },
};

const compress = {
  id: "compress",
  get label() { return t("Compress PDF"); },
  icon: Minimize2,
  group: "Edit",
  get description() {
    return t("Reduce file size. \"Optimize\" keeps everything selectable; the stronger levels turn pages into images (text is no longer selectable — run OCR afterwards if needed).");
  },
  get actionLabel() { return t("Compress"); },
  input: PDF_INPUT,
  defaultOptions: { level: "optimize" },
  Options: ({ options, setOption }) => (
    <Field label={t("Level")}>
      <Select
        value={options.level}
        onChange={(v) => setOption("level", v)}
        options={[
          ["optimize", "Optimize (lossless)"],
          ["medium", "Medium (images, good quality)"],
          ["strong", "Strong (images, smallest file)"],
        ]}
      />
    </Field>
  ),
  async run({ items, options, onProgress }) {
    const { PDFDocument, baseName, pdfFile, loadPdf, openWithPdfJs, renderPageToCanvas, canvasToBlob } = await loadLibs();
    const file = single(items);
    const name = `${baseName(file.name)}_compressed.pdf`;

    if (options.level === "optimize") {
      const pdf = await loadPdf(file);
      return pdfFile(await pdf.save({ useObjectStreams: true }), name);
    }

    const { scale, quality } = options.level === "medium" ? { scale: 1.5, quality: 0.72 } : { scale: 1.1, quality: 0.5 };
    const source = await openWithPdfJs(file);
    const out = await PDFDocument.create();

    for (let n = 1; n <= source.numPages; n++) {
      onProgress((n - 1) / source.numPages, t("Compressing page {n} of {total}", { n, total: source.numPages }));
      const { canvas, width, height } = await renderPageToCanvas(source, n, scale);
      const jpg = await out.embedJpg(await (await canvasToBlob(canvas, "image/jpeg", quality)).arrayBuffer());
      out.addPage([width, height]).drawImage(jpg, { x: 0, y: 0, width, height });
      canvas.width = canvas.height = 0;
    }

    return pdfFile(await out.save({ useObjectStreams: true }), name);
  },
};

const ocr = {
  id: "ocr",
  get label() { return t("Make searchable (OCR)"); },
  icon: ScanText,
  group: "Edit",
  get description() {
    return t("Recognize text in scanned pages and add an invisible text layer so the PDF can be searched and copied from.");
  },
  get actionLabel() { return t("Run OCR"); },
  input: PDF_INPUT,
  defaultOptions: { language: "eng+dan" },
  Options: ({ options, setOption }) => (
    <Field label={t("Document language")} hint={t("Language data is downloaded the first time it is used.")}>
      <Select
        value={options.language}
        onChange={(v) => setOption("language", v)}
        options={[
          ["eng+dan", "English + Danish"],
          ["eng", "English"],
          ["dan", "Danish"],
          ["deu", "German"],
          ["swe", "Swedish"],
          ["nor", "Norwegian"],
        ]}
      />
    </Field>
  ),
  async run({ items, options, onProgress }) {
    const { PDFDocument, StandardFonts, baseName, pdfFile, openWithPdfJs, renderPageToCanvas, canvasToBlob } = await loadLibs();
    const file = single(items);
    onProgress(0, t("Loading OCR engine"));
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker(options.language);

    try {
      const source = await openWithPdfJs(file);
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const scale = 2;

      for (let n = 1; n <= source.numPages; n++) {
        onProgress((n - 1) / source.numPages, t("Reading page {n} of {total}", { n, total: source.numPages }));
        const { canvas, width, height } = await renderPageToCanvas(source, n, scale);
        const imageBlob = await canvasToBlob(canvas, "image/png");
        const { data = {} } = (await worker.recognize(imageBlob, {}, { blocks: true })) ?? {};

        const words = Array.isArray(data.words)
          ? data.words
          : (data.blocks ?? []).flatMap((b) =>
              (b.paragraphs ?? []).flatMap((p) => (p.lines ?? []).flatMap((l) => l.words ?? []))
            );

        const page = out.addPage([width, height]);
        const png = await out.embedPng(await imageBlob.arrayBuffer());
        page.drawImage(png, { x: 0, y: 0, width, height });

        for (const word of words) {
          const { x0, y0, x1, y1 } = word.bbox ?? {};
          const text = word.text?.trim();
          if (!text || !(x1 > x0) || !(y1 > y0)) continue;
          try {
            page.drawText(text, {
              x: x0 / scale,
              y: height - y1 / scale,
              size: Math.max(1, (y1 - y0) / scale),
              font,
              opacity: 0,
            });
          } catch {
            // Character not supported by the standard font; skip the word.
          }
        }
        canvas.width = canvas.height = 0;
      }

      return pdfFile(await out.save(), `${baseName(file.name)}_ocr.pdf`);
    } finally {
      await worker.terminate().catch(() => {});
    }
  },
};

// ==================================================
// Convert to PDF
// ==================================================

const imagesToPdf = {
  id: "images-to-pdf",
  get label() { return t("Images to PDF"); },
  icon: ImageIcon,
  group: "Convert to PDF",
  get description() { return t("Turn one or more images (JPG, PNG, WebP, GIF) into a PDF, one image per page."); },
  get actionLabel() { return t("Create PDF"); },
  get input() {
    return { accept: "image/*", multiple: true, allowCurrent: false, hint: t("Image files") };
  },
  defaultOptions: { pageSize: "fit", margin: 24 },
  Options: ({ options, setOption }) => (
    <div className="tool-grid">
      <Field label={t("Page size")}>
        <Select
          value={options.pageSize}
          onChange={(v) => setOption("pageSize", v)}
          options={[["fit", "Same as image"], ["a4", "A4"], ["letter", "US Letter"]]}
        />
      </Field>
      {options.pageSize !== "fit" && (
        <Field label={t("Margin (pt)")}>
          <NumberInput min={0} max={144} value={options.margin} onChange={(v) => setOption("margin", v)} />
        </Field>
      )}
    </div>
  ),
  async run({ items, options, onProgress }) {
    const { PDFDocument, baseName, pdfFile, canvasToBlob } = await loadLibs();
    if (!items.length) throw new Error(t("Add at least one image."));
    const out = await PDFDocument.create();
    const sizes = { a4: [595.28, 841.89], letter: [612, 792] };

    for (const [index, { file }] of items.entries()) {
      onProgress(index / items.length, t("Adding {name}", { name: file.name }));
      const bytes = await file.arrayBuffer();
      let image;
      if (file.type === "image/jpeg") image = await out.embedJpg(bytes);
      else if (file.type === "image/png") image = await out.embedPng(bytes);
      else {
        // Other formats: draw on a canvas and convert to PNG.
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        image = await out.embedPng(await (await canvasToBlob(canvas)).arrayBuffer());
      }

      if (options.pageSize === "fit") {
        out.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
      } else {
        let [pw, ph] = sizes[options.pageSize];
        if (image.width > image.height) [pw, ph] = [ph, pw]; // landscape images
        const m = Number(options.margin) || 0;
        const s = Math.min((pw - 2 * m) / image.width, (ph - 2 * m) / image.height, 1);
        const w = image.width * s;
        const h = image.height * s;
        out.addPage([pw, ph]).drawImage(image, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
    }

    return pdfFile(await out.save(), items.length === 1 ? `${baseName(items[0].file.name)}.pdf` : "images.pdf");
  },
};

const textConverter = ({ id, label, icon, description, accept, hint, toBlocks }) => ({
  id,
  get label() { return t(label); },
  icon,
  group: "Convert to PDF",
  get description() { return t(description); },
  get actionLabel() { return t("Convert to PDF"); },
  get input() {
    return { accept, multiple: false, allowCurrent: false, hint: t(hint) };
  },
  defaultOptions: {},
  Options: null,
  async run({ items }) {
    const libs = await loadLibs();
    const { baseName, pdfFile, blocksToPdf } = libs;
    const file = single(items);
    const blocks = await toBlocks(file, libs);
    return pdfFile(await blocksToPdf(blocks), `${baseName(file.name)}.pdf`);
  },
});

const wordToPdf = textConverter({
  id: "word-to-pdf",
  label: "Word to PDF",
  icon: FileType,
  description: "Convert a Word document (.docx) to PDF. Headings, paragraphs, lists and tables are kept; images and exact styling are not.",
  accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  hint: "Word document (.docx)",
  toBlocks: async (file, { htmlToBlocks }) => {
    const { default: mammoth } = await import("mammoth");
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return htmlToBlocks(value);
  },
});

const htmlToPdf = textConverter({
  id: "html-to-pdf",
  label: "HTML to PDF",
  icon: Globe,
  description: "Convert an HTML page to a text-based PDF (headings, paragraphs, lists, tables).",
  accept: ".html,.htm,text/html",
  hint: "HTML file",
  toBlocks: async (file, { htmlToBlocks }) => htmlToBlocks(await file.text()),
});

const markdownToPdf = textConverter({
  id: "markdown-to-pdf",
  label: "Markdown to PDF",
  icon: FileText,
  description: "Convert a Markdown file to PDF (headings, lists, quotes, code blocks, tables).",
  accept: ".md,.markdown,text/markdown",
  hint: "Markdown file",
  toBlocks: async (file, { markdownToBlocks }) => markdownToBlocks(await file.text()),
});

export const TOOLS = [
  merge,
  extract,
  removePages,
  rotate,
  pageNumbers,
  watermark,
  compress,
  ocr,
  metadata,
  imagesToPdf,
  wordToPdf,
  htmlToPdf,
  markdownToPdf,
];

export const TOOL_GROUPS = ["Pages", "Edit", "Convert to PDF"];
