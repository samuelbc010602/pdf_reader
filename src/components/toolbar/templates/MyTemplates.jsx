// "My templates" tab of the Templates dialog: the user's own saved PDFs
// (e.g. a law firm's standard lease contract). Opening one creates a new,
// unsaved copy in the editor, so the template itself never changes.
// Backend: routes/template_routes.py (stored encrypted, per account).
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, FileText, Loader2, Pencil, Trash2, Upload, Save, Check, X } from "lucide-react";

import { apiFetch } from "@/api";
import { AuthContext, DocActionsContext, DocFileContext } from "@/contexts";
import { confirmDialog } from "@/components/dialog/dialog";
import { useI18n } from "@/i18n";
import { openWithPdfJs, renderPageToCanvas, canvasToBlob, formatBytes } from "../tools/toolUtils";
import { getActiveTemplate, linkActiveTemplate, setActiveTemplate } from "./activeTemplate";
import { hasUnsavedChanges } from "@/components/document/dirtyCheck";

const MAX_NAME = 120;
const MAX_DESCRIPTION = 500;

// Preview images, keyed by id + last change (rename keeps the image).
const previewCache = new Map();

async function fetchTemplatePdf(template) {
  const response = await fetch(`/api/templates/${template.id}/pdf`, { credentials: "same-origin" });
  if (!response.ok) throw new Error("Could not load the template.");
  const blob = await response.blob();
  return new File([blob], template.file_name || `${template.name}.pdf`, { type: "application/pdf" });
}

function loadPreview(template) {
  const key = `${template.id}:${template.size_bytes}`;
  if (!previewCache.has(key)) {
    previewCache.set(
      key,
      (async () => {
        const file = await fetchTemplatePdf(template);
        const source = await openWithPdfJs(file);
        const { canvas } = await renderPageToCanvas(source, 1, 0.5);
        const blob = await canvasToBlob(canvas, "image/png");
        canvas.width = canvas.height = 0;
        return URL.createObjectURL(blob);
      })()
    );
  }
  return previewCache.get(key);
}

function Preview({ template }) {
  const { t } = useI18n();
  const [state, setState] = useState({ url: null, error: false });

  useEffect(() => {
    let active = true;
    loadPreview(template)
      .then((url) => active && setState({ url, error: false }))
      .catch(() => active && setState({ url: null, error: true }));
    return () => {
      active = false;
    };
  }, [template]);

  if (state.url) return <img src={state.url} alt={t("Preview of {name}", { name: template.name })} />;
  return (
    <span className="template-card__placeholder">
      {state.error ? <FileText size={28} /> : <Loader2 size={22} className="tool-spin" />}
    </span>
  );
}

const stripExtension = (name = "") => name.replace(/\.(pdf|docx?)$/i, "");

export default function MyTemplates({ onClose }) {
  const { t } = useI18n();
  const { user } = useContext(AuthContext) ?? {};
  const { fileName, uploadedFile, newPdf } = useContext(DocFileContext) ?? {};
  const { getCurrentFile } = useContext(DocActionsContext) ?? {};

  const [templates, setTemplates] = useState(null);
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(null); // "save" | "upload" | template id
  const [name, setName] = useState(stripExtension(fileName));
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState(null); // { id, name, description }
  const fileInput = useRef(null);

  const hasDocument = Boolean(uploadedFile || newPdf);

  const reload = useCallback(async () => {
    try {
      const data = await apiFetch("/api/templates");
      setTemplates(data.templates);
      setLimit(data.limit ?? 20);
    } catch (err) {
      setError(t(err.message || "Could not load your templates."));
      setTemplates([]);
    }
  }, [t]);

  useEffect(() => {
    if (user) reload();
  }, [user, reload]);

  if (!user) {
    return (
      <div className="my-templates__empty">
        <FileText size={28} />
        <p>{t("Log in to save your own templates, for example your standard lease contract, and reuse them for every new case.")}</p>
      </div>
    );
  }

  const save = async (file, source, linkTo = null) => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("Give the template a name (at most 120 characters)."));
      return;
    }
    setBusy(source);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("pdf", file, file.name || "template.pdf");
      body.append("name", trimmed);
      body.append("description", description.trim());
      const data = await apiFetch("/api/templates", { method: "POST", body });
      // The open document is now this template, so saving it again unchanged is refused.
      if (linkTo) linkActiveTemplate(linkTo, data.template);
      setNotice(t("Template “{name}” saved.", { name: trimmed }));
      setDescription("");
      await reload();
    } catch (err) {
      setError(t(err.message || "Could not save the template."));
    } finally {
      setBusy(null);
    }
  };

  const saveCurrent = async () => {
    const source = getActiveTemplate(uploadedFile);
    if (source && !hasUnsavedChanges()) {
      setNotice("");
      setError(t("This document is already saved as the template “{name}”.", { name: source.name }));
      return;
    }
    try {
      const file = await getCurrentFile?.();
      if (!file) throw new Error("Open a PDF first.");
      await save(file, "save", uploadedFile);
    } catch (err) {
      setError(t(err.message === "PDF viewer is not available" ? "Open a PDF first." : err.message));
    }
  };

  const uploadFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // Use the file name when no name was typed.
    const finalName = name.trim() || stripExtension(file.name).slice(0, MAX_NAME);
    setName(finalName);
    const body = new FormData();
    body.append("pdf", file, file.name);
    body.append("name", finalName);
    body.append("description", description.trim());
    setBusy("upload");
    setError("");
    setNotice("");
    try {
      await apiFetch("/api/templates", { method: "POST", body });
      setNotice(t("Template “{name}” saved.", { name: finalName }));
      setDescription("");
      await reload();
    } catch (err) {
      setError(t(err.message || "Could not save the template."));
    } finally {
      setBusy(null);
    }
  };

  const open = async (template) => {
    setBusy(template.id);
    setError("");
    try {
      const file = await fetchTemplatePdf(template);
      // The send dialog fills in this template's signing setup for this file.
      setActiveTemplate(file, template);
      // document.jsx asks before discarding unsaved changes, then opens the copy.
      window.dispatchEvent(new CustomEvent("document:request-open", { detail: { file, target: "viewer" } }));
      onClose();
    } catch (err) {
      setError(t(err.message || "Could not load the template."));
      setBusy(null);
    }
  };

  const remove = async (template) => {
    const ok = await confirmDialog({
      title: t("Delete template?"),
      message: t("“{name}” is deleted permanently. Documents you already made from it are not affected.", { name: template.name }),
      confirmLabel: t("Delete"),
      tone: "danger",
    });
    if (!ok) return;
    setBusy(template.id);
    try {
      await apiFetch(`/api/templates/${template.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setError(t(err.message || "Could not delete the template."));
    } finally {
      setBusy(null);
    }
  };

  const saveEdit = async () => {
    if (!editing.name.trim()) {
      setEditing({ ...editing, error: t("Give the template a name (at most 120 characters).") });
      return;
    }
    setBusy(editing.id);
    setError("");
    try {
      await apiFetch(`/api/templates/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: editing.name.trim(), description: editing.description.trim() }),
      });
      setEditing(null);
      await reload();
    } catch (err) {
      setError(t(err.message || "Could not save the template."));
    } finally {
      setBusy(null);
    }
  };

  const full = templates && templates.length >= limit;

  return (
    <div className="my-templates">
      <section className="my-templates__save" aria-label={t("Save a template")}>
        <div className="my-templates__fields">
          <label className="tool-field">
            <span className="tool-field__label">{t("Template name")}</span>
            <input
              className="tool-input"
              type="text"
              value={name}
              maxLength={MAX_NAME}
              placeholder={t("E.g. Lease contract – standard")}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="tool-field">
            <span className="tool-field__label">{t("Description (optional)")}</span>
            <input
              className="tool-input"
              type="text"
              value={description}
              maxLength={MAX_DESCRIPTION}
              placeholder={t("E.g. Typeformular A10 with our standard clauses")}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>
        <div className="my-templates__actions">
          <button
            type="button"
            className="tool-btn tool-btn--primary"
            onClick={saveCurrent}
            disabled={!hasDocument || busy !== null || full}
            title={hasDocument ? undefined : t("Open a PDF first.")}
          >
            {busy === "save" ? <Loader2 size={16} className="tool-spin" /> : <Save size={16} />}
            {t("Save current document")}
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={() => fileInput.current?.click()}
            disabled={busy !== null || full}
          >
            {busy === "upload" ? <Loader2 size={16} className="tool-spin" /> : <Upload size={16} />}
            {t("Upload a PDF")}
          </button>
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={uploadFile} />
        </div>
        {full && <p className="my-templates__hint">{t("You have reached the maximum of 20 templates. Delete one to save a new one.")}</p>}
      </section>

      {notice && <div className="tool-alert tool-alert--success" role="status"><Check size={16} /> {notice}</div>}
      {error && <div className="tool-alert tool-alert--error" role="alert"><AlertCircle size={16} /> {error}</div>}

      {!templates && (
        <div className="tool-progress__label">
          <Loader2 size={16} className="tool-spin" /> {t("Loading templates…")}
        </div>
      )}

      {templates && templates.length === 0 && (
        <p className="my-templates__hint">
          {t("No saved templates yet. Open your standard document and choose “Save current document”, or upload a PDF.")}
        </p>
      )}

      <div className="template-grid">
        {(templates ?? []).map((template) =>
          editing?.id === template.id ? (
            <div key={template.id} className="template-card template-card--editing">
              <span className="template-card__body">
                <input
                  className="tool-input"
                  type="text"
                  value={editing.name}
                  maxLength={MAX_NAME}
                  aria-label={t("Template name")}
                  placeholder={t("Template name")}
                  aria-invalid={Boolean(editing.error)}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value, error: "" })}
                />
                {editing.error && (
                  <span className="my-templates__edit-error" role="alert">{editing.error}</span>
                )}
                <input
                  className="tool-input"
                  type="text"
                  value={editing.description}
                  maxLength={MAX_DESCRIPTION}
                  aria-label={t("Description (optional)")}
                  placeholder={t("Description (optional)")}
                  onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                />
                <span className="my-templates__card-actions">
                  <button type="button" className="tool-btn tool-btn--primary" onClick={saveEdit} disabled={busy !== null}>
                    <Check size={14} /> {t("Save")}
                  </button>
                  <button type="button" className="tool-btn" onClick={() => setEditing(null)}>
                    <X size={14} /> {t("Cancel")}
                  </button>
                </span>
              </span>
            </div>
          ) : (
            <div key={template.id} className="template-card my-templates__card">
              <button
                type="button"
                className="my-templates__open"
                disabled={busy !== null}
                onClick={() => open(template)}
                aria-label={t("Open {name}", { name: template.name })}
              >
                <span className="template-card__preview">
                  <Preview template={template} />
                  {busy === template.id && (
                    <span className="template-card__opening"><Loader2 size={20} className="tool-spin" /></span>
                  )}
                </span>
                <span className="template-card__body">
                  <strong>{template.name}</strong>
                  {template.description && <small>{template.description}</small>}
                  <span className="template-card__meta">
                    {template.page_count === 1 ? t("1 page") : t("{n} pages", { n: template.page_count })}
                    {" · "}
                    {formatBytes(template.size_bytes)}
                  </span>
                  {template.settings && (
                    <span className="my-templates__setup">
                      {t("Signing setup: {roles}", {
                        roles: template.settings.roles
                          .map((role, index) => role.label || t("Signer {n}", { n: index + 1 }))
                          .join(", "),
                      })}
                    </span>
                  )}
                </span>
              </button>
              <span className="my-templates__card-actions">
                <button
                  type="button"
                  className="tool-icon-btn"
                  aria-label={t("Rename {name}", { name: template.name })}
                  onClick={() => setEditing({ id: template.id, name: template.name, description: template.description })}
                  disabled={busy !== null}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="tool-icon-btn"
                  aria-label={t("Delete {name}", { name: template.name })}
                  onClick={() => remove(template)}
                  disabled={busy !== null}
                >
                  <Trash2 size={15} />
                </button>
              </span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
