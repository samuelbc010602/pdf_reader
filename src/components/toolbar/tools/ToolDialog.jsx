// Shared popup for every PDF tool:
//   1. Choose document  — current document in the viewer/editor, or upload
//   2. Options          — tool specific (toolDefinitions.jsx)
//   3. Run              — with progress
//   4. Result           — preview, download, open in viewer / editor
// Opening a result goes through document.jsx ("document:request-open"),
// which asks to discard unsaved changes when needed.
import { useContext, useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n";
import {
  X,
  Upload,
  FileCheck2,
  ArrowUp,
  ArrowDown,
  Download,
  Eye,
  PenSquare,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { DocFileContext, DocActionsContext } from "@/contexts";
import { downloadFile, formatBytes } from "./fileHelpers";
import "./ToolDialog.css";

let nextId = 0;
const makeItem = (file, fromCurrent = false) => ({ id: `item-${++nextId}`, file, fromCurrent });

export default function ToolDialog({ tool, onClose }) {
  const { t } = useI18n();
  const { uploadedFile, newPdf, fileName } = useContext(DocFileContext);
  const { getCurrentFile } = useContext(DocActionsContext);

  const [items, setItems] = useState([]);
  const [options, setOptions] = useState(tool.defaultOptions);
  const [status, setStatus] = useState({ state: "idle" }); // idle | loading | running | done | error
  const [result, setResult] = useState(null); // { file, url, pages }
  const fileInputRef = useRef(null);
  const resultRef = useRef(null);

  const { input } = tool;
  const hasCurrentDocument = input.allowCurrent && (Boolean(uploadedFile) || newPdf);
  const currentLabel = newPdf ? t("Document in the editor") : fileName || t("Document in the viewer");
  const busy = status.state === "running" || status.state === "loading";

  // Close on Escape.
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  // Bring the result into view when it is ready.
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  // Revoke the preview URL when the result changes / dialog closes.
  useEffect(() => () => result?.url && URL.revokeObjectURL(result.url), [result]);

  const setOption = (key, value) => setOptions((current) => ({ ...current, [key]: value }));

  const clearResult = () => {
    setResult(null);
    setStatus({ state: "idle" });
  };

  const addItems = (newItems) => {
    clearResult();
    setItems((current) => (input.multiple ? [...current, ...newItems] : newItems.slice(0, 1)));
  };

  // ---------------- choose document ----------------

  async function useCurrentDocument() {
    setStatus({ state: "loading", message: t("Getting the current document…") });
    try {
      const file = await getCurrentFile();
      if (!file) throw new Error(t("No document is open."));
      addItems([makeItem(file, true)]);
      setStatus({ state: "idle" });
    } catch (error) {
      setStatus({ state: "error", message: error.message || t("Could not read the current document.") });
    }
  }

  function handleUpload(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length) addItems(files.map((file) => makeItem(file)));
  }

  function moveItem(index, direction) {
    clearResult();
    setItems((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeItem(id) {
    clearResult();
    setItems((current) => current.filter((item) => item.id !== id));
  }

  // ---------------- run ----------------

  async function run() {
    setResult(null);
    setStatus({ state: "running", progress: 0, message: t("Working…") });
    try {
      const file = await tool.run({
        items,
        options,
        onProgress: (progress, message) => setStatus({ state: "running", progress, message }),
      });
      // pdf-lib is already loaded by the tool that just ran.
      const { countPages } = await import("./toolUtils");
      setResult({ file, url: URL.createObjectURL(file), pages: await countPages(file) });
      setStatus({ state: "done" });
    } catch (error) {
      console.error(`${tool.label} failed:`, error);
      setStatus({ state: "error", message: error.message || t("{tool} failed.", { tool: tool.label }) });
    }
  }

  // ---------------- result actions ----------------

  function openResult(target) {
    window.dispatchEvent(
      new CustomEvent("document:request-open", { detail: { file: result.file, target } })
    );
    onClose();
  }

  const canRun = items.length > 0 && !busy;
  const Icon = tool.icon;
  const Options = tool.Options;

  return (
    <div className="tool-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="tool-dialog" role="dialog" aria-modal="true" aria-labelledby="tool-dialog-title">
        <header className="tool-dialog__header">
          <div className="tool-dialog__icon"><Icon size={20} strokeWidth={1.8} /></div>
          <div>
            <h2 id="tool-dialog-title">{tool.label}</h2>
            <p>{tool.description}</p>
          </div>
          <button className="tool-icon-btn" onClick={onClose} disabled={busy} aria-label={t("Close")}>
            <X size={18} />
          </button>
        </header>

        <div className="tool-dialog__body">
          {/* 1. Document */}
          <section className="tool-section">
            <h3><span className="tool-step">1</span>{input.multiple ? t("Choose files") : t("Choose a file")}</h3>

            <div className="tool-sources">
              {hasCurrentDocument && (
                <button className="tool-source" onClick={useCurrentDocument} disabled={busy}>
                  <FileCheck2 size={20} />
                  <span>
                    <strong>{t("Use current document")}</strong>
                    <small>{currentLabel}</small>
                  </span>
                </button>
              )}
              <button className="tool-source" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                <Upload size={20} />
                <span>
                  <strong>{items.length && input.multiple ? t("Add more files") : t("Upload a file")}</strong>
                  <small>{input.hint}</small>
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={input.accept}
                multiple={input.multiple}
                hidden
                onChange={handleUpload}
              />
            </div>

            {items.length > 0 && (
              <ul className="tool-files">
                {items.map((item, index) => (
                  <li key={item.id}>
                    <span className="tool-files__name">
                      {item.fromCurrent && <em>{t("Current")}</em>}
                      {item.file.name}
                    </span>
                    <span className="tool-files__size">{formatBytes(item.file.size)}</span>
                    {input.multiple && (
                      <>
                        <button className="tool-icon-btn" onClick={() => moveItem(index, -1)} disabled={index === 0 || busy} aria-label={t("Move up")}>
                          <ArrowUp size={15} />
                        </button>
                        <button className="tool-icon-btn" onClick={() => moveItem(index, 1)} disabled={index === items.length - 1 || busy} aria-label={t("Move down")}>
                          <ArrowDown size={15} />
                        </button>
                      </>
                    )}
                    <button className="tool-icon-btn" onClick={() => removeItem(item.id)} disabled={busy} aria-label={t("Remove")}>
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 2. Options */}
          {Options && (
            <section className="tool-section">
              <h3><span className="tool-step">2</span>{t("Options")}</h3>
              <Options
                options={options}
                setOption={(key, value) => {
                  clearResult();
                  setOption(key, value);
                }}
                items={items}
              />
            </section>
          )}

          {/* Status */}
          {status.state === "running" && (
            <div className="tool-progress">
              <div className="tool-progress__label">
                <Loader2 size={16} className="tool-spin" /> {status.message}
              </div>
              <div className="tool-progress__bar">
                <div style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }} />
              </div>
            </div>
          )}
          {status.state === "loading" && (
            <div className="tool-progress__label"><Loader2 size={16} className="tool-spin" /> {status.message}</div>
          )}
          {status.state === "error" && (
            <div className="tool-alert tool-alert--error"><AlertCircle size={16} /> {status.message}</div>
          )}

          {/* 3. Result */}
          {result && (
            <section className="tool-section" ref={resultRef}>
              <h3><span className="tool-step">{Options ? 3 : 2}</span>{t("Result")}</h3>
              <div className="tool-alert tool-alert--success">
                <CheckCircle2 size={16} />
                <span>
                  <strong>{result.file.name}</strong> {t("is ready")}
                  {result.pages != null &&
                    ` · ${result.pages === 1 ? t("1 page") : t("{n} pages", { n: result.pages })}`}
                  {` · ${formatBytes(result.file.size)}`}
                  {items.length === 1 && ` ${t("(was {size})", { size: formatBytes(items[0].file.size) })}`}
                </span>
              </div>
              <iframe className="tool-preview" src={result.url} title={t("Preview of the result")} />
            </section>
          )}
        </div>

        <footer className="tool-dialog__footer">
          {result ? (
            <>
              <button className="tool-btn" onClick={clearResult}>
                <RotateCcw size={16} /> {t("Change options")}
              </button>
              <div className="tool-footer-spacer" />
              <button className="tool-btn" onClick={() => downloadFile(result.file)}>
                <Download size={16} /> {t("Download")}
              </button>
              <button className="tool-btn" onClick={() => openResult("editor")}>
                <PenSquare size={16} /> {t("Open in editor")}
              </button>
              <button className="tool-btn tool-btn--primary" onClick={() => openResult("viewer")}>
                <Eye size={16} /> {t("Open in viewer")}
              </button>
            </>
          ) : (
            <>
              <button className="tool-btn" onClick={onClose} disabled={busy}>{t("Cancel")}</button>
              <div className="tool-footer-spacer" />
              <button className="tool-btn tool-btn--primary" onClick={run} disabled={!canRun}>
                {status.state === "running" ? <Loader2 size={16} className="tool-spin" /> : <Icon size={16} />}
                {tool.actionLabel}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
