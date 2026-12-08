// "Templates" dialog: ready-made pdfme templates (invoices, quotations,
// labels, ...) that open in the editor. The templates are downloaded from
// the pdfme playground by scripts/fetch-pdfme-templates.mjs into
// public/templates/ (MIT licence, see public/templates/LICENSE.md).
import { useContext, useEffect, useMemo, useState } from "react";
import { generate } from "@pdfme/generator";
import { LayoutTemplate, X, Loader2, AlertCircle, FileText } from "lucide-react";

import { plugins, preparePluginsFor } from "@/components/document/pdf_editors/pdfmePlugins";
import { openWithPdfJs, renderPageToCanvas, canvasToBlob } from "../tools/toolUtils";
import { t as translateNow, useI18n } from "@/i18n";
import { AuthContext } from "@/contexts";
import MyTemplates from "./MyTemplates";
import "../tools/ToolDialog.css";
import "./TemplateGallery.css";

const TEMPLATE_BASE = "/templates/";

// Fetched once per session.
let indexPromise = null;
const templateCache = new Map(); // id -> Promise<template>
const previewCache = new Map(); // id -> Promise<objectURL>

const loadIndex = () => {
  indexPromise ??= fetch(`${TEMPLATE_BASE}index.json`).then((response) => {
    if (!response.ok) throw new Error(translateNow("Could not load the templates."));
    return response.json();
  });
  return indexPromise;
};

const loadTemplate = (entry) => {
  if (!templateCache.has(entry.id)) {
    templateCache.set(
      entry.id,
      fetch(`${TEMPLATE_BASE}${entry.file}`).then((response) => {
        if (!response.ok) throw new Error(translateNow("Could not load the template."));
        return response.json();
      })
    );
  }
  return templateCache.get(entry.id);
};

// Render page 1 of the template (with its sample content) to a small image.
const loadPreview = (entry) => {
  if (!previewCache.has(entry.id)) {
    previewCache.set(
      entry.id,
      (async () => {
        const template = await loadTemplate(entry);
        const inputs = template.schemas.map((page) =>
          Object.fromEntries(page.map((schema) => [schema.name, schema.content ?? ""]))
        );
        await preparePluginsFor(template); // barcode engine, only if needed
        const pdf = await generate({ template, inputs, plugins });
        const source = await openWithPdfJs(new File([pdf], `${entry.id}.pdf`));
        const { canvas } = await renderPageToCanvas(source, 1, 0.5);
        const blob = await canvasToBlob(canvas, "image/png");
        canvas.width = canvas.height = 0;
        return URL.createObjectURL(blob);
      })()
    );
  }
  return previewCache.get(entry.id);
};

function TemplatePreview({ entry }) {
  const { t } = useI18n();
  const [state, setState] = useState({ url: null, error: false });

  useEffect(() => {
    let active = true;
    loadPreview(entry)
      .then((url) => active && setState({ url, error: false }))
      .catch((error) => {
        console.error(`Template preview failed (${entry.id}):`, error);
        if (active) setState({ url: null, error: true });
      });
    return () => {
      active = false;
    };
  }, [entry]);

  if (state.url) {
    return <img src={state.url} alt={t("Preview of {name}", { name: t(entry.title) })} />;
  }

  return (
    <span className="template-card__placeholder">
      {state.error ? <FileText size={28} /> : <Loader2 size={22} className="tool-spin" />}
    </span>
  );
}

export default function TemplateGallery({ onClose }) {
  const { t } = useI18n();
  const { user } = useContext(AuthContext) ?? {};
  // Logged-in users mostly reuse their own templates: start there.
  const [tab, setTab] = useState(user ? "mine" : "gallery");
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("all");
  const [opening, setOpening] = useState(null);

  useEffect(() => {
    loadIndex()
      .then(setEntries)
      .catch((err) => setError(t(err.message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The first tag of each template is its category (Invoice, Quote, ...).
  const categories = useMemo(
    () => [...new Set((entries ?? []).map((entry) => entry.tags[0]).filter(Boolean))],
    [entries]
  );

  const visible = (entries ?? []).filter(
    (entry) => category === "all" || entry.tags[0] === category
  );

  const openTemplate = async (entry) => {
    try {
      setOpening(entry.id);
      setError("");
      const template = await loadTemplate(entry);
      // document.jsx asks before discarding unsaved changes, then opens it
      // in the pdfme editor.
      window.dispatchEvent(
        new CustomEvent("document:request-template", {
          detail: { template: structuredClone(template), name: t(entry.title) },
        })
      );
      onClose();
    } catch (err) {
      setError(t(err.message || "Could not load the template."));
      setOpening(null);
    }
  };

  return (
    <div className="tool-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="tool-dialog template-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-dialog-title"
      >
        <header className="tool-dialog__header">
          <div className="tool-dialog__icon">
            <LayoutTemplate size={20} strokeWidth={1.8} />
          </div>
          <div>
            <h2 id="template-dialog-title">{t("Templates")}</h2>
            <p>
              {t("Reuse your own standard documents, or start from a ready-made design. A template always opens as a new copy.")}
            </p>
          </div>
          <button className="tool-icon-btn" onClick={onClose} aria-label={t("Close")}>
            <X size={18} />
          </button>
        </header>

        <div className="tool-dialog__body">
          <div className="template-tabs" role="tablist" aria-label={t("Templates")}>
            {[["mine", t("My templates")], ["gallery", t("Ready-made designs")]].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                className={`template-tab ${tab === value ? "selected" : ""}`}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "mine" ? (
            <MyTemplates onClose={onClose} />
          ) : (<>
          {categories.length > 1 && (
            <div className="template-filters" role="tablist" aria-label={t("Categories")}>
              {["all", ...categories].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={category === value}
                  className={`template-filter ${category === value ? "selected" : ""}`}
                  onClick={() => setCategory(value)}
                >
                  {value === "all" ? t("All") : t(value)}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="tool-alert tool-alert--error">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          {!entries && !error && (
            <div className="tool-progress__label">
              <Loader2 size={16} className="tool-spin" /> {t("Loading templates…")}
            </div>
          )}

          <div className="template-grid">
            {visible.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="template-card"
                disabled={opening !== null}
                onClick={() => openTemplate(entry)}
              >
                <span className="template-card__preview">
                  <TemplatePreview entry={entry} />
                  {opening === entry.id && (
                    <span className="template-card__opening">
                      <Loader2 size={20} className="tool-spin" />
                    </span>
                  )}
                </span>
                <span className="template-card__body">
                  <strong>{t(entry.title)}</strong>
                  <small>{t(entry.description)}</small>
                  <span className="template-card__meta">
                    {entry.pages === 1 ? t("1 page") : t("{n} pages", { n: entry.pages })}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <p className="template-credit">
            {t("Templates from the open-source pdfme project (MIT licence).")}
          </p>
          </>)}
        </div>
      </div>
    </div>
  );
}
