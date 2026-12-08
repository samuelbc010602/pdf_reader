
import { lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DocFileContext, DocActionsContext } from "@/contexts";
import {
  loadViewer,
  loadEditor,
  preloadViewer,
  preloadEditor,
} from "./pdf_editors/loaders";

// The viewer (EmbedPDF) and editor (pdfme) are large: load on demand.
const PdfViewer = lazy(loadViewer);
const PdfEditor = lazy(loadEditor);

function DocumentLoading() {
  return (
    <div className="document-loading" role="status" aria-live="polite">
      <span className="document-loading__spinner" />
    </div>
  );
}
import OpenFile from "../toolbar/fileDropDown/openFile";
import "./document.css";
import { DEV_MODE } from "@/config/devConfig";
import { useI18n } from "@/i18n";
import { setDirtyCheck } from "./dirtyCheck";
import { AlertTriangle } from "lucide-react";

export default function CustomDocument() {
  const { t } = useI18n();
  const { uploadedFile, fileType, fileName, newPdf } = useContext(DocFileContext);
  const { setUploadedFile, setFileType, setFileName, setNewPdf } =
    useContext(DocActionsContext);

  // The document actually being displayed. `uploadedFile` in context is only
  // a *request* to open something; it becomes `currentFile` once accepted.
  const [currentFile, setCurrentFile] = useState(null);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [activeFileType, setActiveFileType] = useState(fileType);
  const [activeFileName, setActiveFileName] = useState(fileName);

  // Bumped to remount a fresh pdfme editor; optional PDF to start from.
  const [editorKey, setEditorKey] = useState(0);
  const [editorInitialPdf, setEditorInitialPdf] = useState(null);
  // Or a pdfme template from the Templates gallery: { template, name }.
  const [editorInitialTemplate, setEditorInitialTemplate] = useState(null);

  // Pending destructive action awaiting confirmation:
  //   { type: "new" } | { type: "open", file, fileType, fileName }
  //   | { type: "edit", file }   (open a PDF in the pdfme editor)
  //   | { type: "template", template, name }   (Templates gallery)
  //   | { type: "landing" }   (eidasign logo: back to the landing page)
  const [pendingAction, setPendingAction] = useState(null);

  // The active viewer/editor registers a function reporting unsaved changes.
  const dirtyCheckRef = useRef(() => false);
  const registerDirtyCheck = useCallback((fn) => {
    dirtyCheckRef.current = fn;
    return () => {
      if (dirtyCheckRef.current === fn) dirtyCheckRef.current = () => false;
    };
  }, []);

  useEffect(() => {
    setDirtyCheck(() => dirtyCheckRef.current());
    return () => setDirtyCheck(() => false);
  }, []);

  const hasActiveDocument = Boolean(currentFile) || newPdf;

  // ------------------------------------------------------------------
  // Apply actions (no questions asked)
  // ------------------------------------------------------------------

  const applyAction = useCallback((action) => {
    // Back to the landing page (eidasign logo in the toolbar).
    if (action.type === "landing") {
      window.dispatchEvent(new Event("app:show-landing"));
      return;
    }

    if (action.type === "new" || action.type === "edit" || action.type === "template") {
      setCurrentFile(null);
      setUploadedFile(null);
      setEditorInitialPdf(action.type === "edit" ? action.file : null);
      setEditorInitialTemplate(
        action.type === "template" ? { template: action.template, name: action.name } : null
      );
      setEditorKey((key) => key + 1);
      setNewPdf(true);
    }

    if (action.type === "open") {
      // Keep the shared context in sync (e.g. when opened from a tool).
      setUploadedFile(action.file);
      setFileName(action.fileName);
      setFileType(action.fileType);

      setCurrentFile(action.file);
      setActiveFileType(action.fileType);
      setActiveFileName(action.fileName);
      setNewPdf(false);
    }
  }, [setUploadedFile, setFileName, setFileType, setNewPdf]);

  // Ask for confirmation only when there is something to lose.
  const requestAction = useCallback((action) => {
    if (hasActiveDocument && dirtyCheckRef.current()) {
      setPendingAction(action);
      return;
    }
    applyAction(action);
  }, [hasActiveDocument, applyAction]);

  // ------------------------------------------------------------------
  // Requests coming from the toolbar / tools
  // ------------------------------------------------------------------

  // A file was chosen (Open, or produced by a tool such as Merge / OCR).
  useEffect(() => {
    if (!uploadedFile || uploadedFile === currentFile) return;
    if (pendingAction) return;

    requestAction({
      type: "open",
      file: uploadedFile,
      fileType,
      fileName,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadedFile]);

  // "New" from the toolbar.
  useEffect(() => {
    const onRequestNew = () => requestAction({ type: "new" });
    window.addEventListener("document:request-new", onRequestNew);
    return () => window.removeEventListener("document:request-new", onRequestNew);
  }, [requestAction]);

  // eidasign logo in the toolbar: leave the editor for the landing page.
  useEffect(() => {
    const onRequestLanding = () => requestAction({ type: "landing" });
    window.addEventListener("document:request-landing", onRequestLanding);
    return () => window.removeEventListener("document:request-landing", onRequestLanding);
  }, [requestAction]);

  // Open a file produced by a tool: detail = { file, target: "viewer" | "editor" }.
  useEffect(() => {
    const onRequestOpen = (event) => {
      const { file, target } = event.detail ?? {};
      if (!file) return;
      requestAction(
        target === "editor"
          ? { type: "edit", file, fileName: file.name }
          : { type: "open", file, fileType: "pdf", fileName: file.name }
      );
    };
    window.addEventListener("document:request-open", onRequestOpen);
    return () => window.removeEventListener("document:request-open", onRequestOpen);
  }, [requestAction]);

  // A template picked in the Templates gallery: detail = { template, name }.
  useEffect(() => {
    const onRequestTemplate = (event) => {
      const { template, name } = event.detail ?? {};
      if (!template) return;
      requestAction({ type: "template", template, name });
    };
    window.addEventListener("document:request-template", onRequestTemplate);
    return () => window.removeEventListener("document:request-template", onRequestTemplate);
  }, [requestAction]);

  // Object URL for the active PDF.
  useEffect(() => {
    if (!currentFile || activeFileType !== "pdf") {
      setPdfUrl(null);
      return;
    }

    const url = URL.createObjectURL(currentFile);
    setPdfUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [currentFile, activeFileType]);

  // Development: load a sample PDF once on mount.
  useEffect(() => {
    if (!DEV_MODE) return;

    (async () => {
      try {
        const response = await fetch("/mangler_underskrift.pdf");
        if (!response.ok) throw new Error("Could not load development PDF");

        const file = new File(
          [await response.blob()],
          "mangler_underskrift.pdf",
          { type: "application/pdf" }
        );

        setFileName(file.name);
        setFileType("pdf");
        setUploadedFile(file);
        applyAction({
          type: "open",
          file,
          fileType: "pdf",
          fileName: file.name,
        });
      } catch (error) {
        console.error("Error loading development PDF:", error);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------
  // Start screen buttons
  // ------------------------------------------------------------------

  function requestNew() {
    requestAction({ type: "new" });
  }

  function requestOpen() {
    // Download the viewer while the file picker is open.
    preloadViewer();
    OpenFile({ setUploadedFile, setFileName, setFileType });
  }

  // ------------------------------------------------------------------
  // Confirmation dialog
  // ------------------------------------------------------------------

  function handleOverwrite() {
    const action = pendingAction;
    setPendingAction(null);
    if (action) applyAction(action);
  }

  // Keep the current document and restore the context to match it.
  function handleCancelOverwrite() {
    setPendingAction(null);
    setUploadedFile(currentFile);
    setFileType(activeFileType);
    setFileName(activeFileName);
  }

  const showOverwriteConfirm = pendingAction !== null;
  const showStartscreen = !pdfUrl && !newPdf && !currentFile;

  const confirmationMessage =
    pendingAction?.type === "landing"
      ? t("You have unsaved changes. Leave the editor anyway? Your current changes will be lost.")
      : pendingAction?.type === "new"
      ? t("You have unsaved changes. Create a new PDF anyway? Your current changes will be lost.")
      : t("You have unsaved changes. Open {name} anyway? Your current changes will be lost.", {
          name: pendingAction?.fileName ?? pendingAction?.name ?? t("another document"),
        });

  return (
    <>
      <div className="document-app">
        <div className="document-viewer">
        <Suspense fallback={<DocumentLoading />}>
        {pdfUrl && !newPdf && (
            <PdfViewer
              key={pdfUrl}
              config={{ src: pdfUrl, fileName: activeFileName }}
              style={{ width: "100%", height: "100%" }}
              registerDirtyCheck={registerDirtyCheck}
            />
        )}

          {newPdf && (
            <PdfEditor
              key={`new-pdf-editor-${editorKey}`}
              registerDirtyCheck={registerDirtyCheck}
              initialPdf={editorInitialPdf}
              initialTemplate={editorInitialTemplate}
            />
          )}
        </Suspense>

          {!pdfUrl && !newPdf && showStartscreen && (
            <div className="pdf-empty-state">
              <div className="pdf-empty-icon">
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                  <path d="M8 13h8M8 17h5" />
                </svg>
              </div>

              <h4>
                {t("To get started, make a new PDF or open an existing PDF file.")}
              </h4>

              <div className="pdf-empty-actions">
                <button
                  className="pdf-empty-primary"
                  onClick={requestNew}
                  onPointerEnter={preloadEditor}
                  onFocus={preloadEditor}
                >
                  <span>＋</span> {t("New")}
                </button>

                <button
                  className="pdf-empty-secondary"
                  onClick={requestOpen}
                  onPointerEnter={preloadViewer}
                  onFocus={preloadViewer}
                >
                  {t("Open")}
                </button>
              </div>

              <span className="pdf-empty-hint">
                {t("Create a document from scratch or continue working on an existing file.")}
              </span>
            </div>
          )}
        </div>
      </div>

      {showOverwriteConfirm && (
        <div
          className="overwrite-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) handleCancelOverwrite();
          }}
        >
          <div
            className="overwrite-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="overwrite-title"
            aria-describedby="overwrite-message"
            onKeyDown={(event) => {
              if (event.key === "Escape") handleCancelOverwrite();
            }}
          >
            <div className="overwrite-icon" aria-hidden="true">
              <AlertTriangle size={22} strokeWidth={2} />
            </div>

            <h3 id="overwrite-title">{t("Discard current changes?")}</h3>

            <p id="overwrite-message">{confirmationMessage}</p>

            <div className="overwrite-actions">
              {/* Cancel is focused so Enter / Escape never lose work. */}
              <button
                type="button"
                className="overwrite-button overwrite-button--secondary"
                onClick={handleCancelOverwrite}
                autoFocus
              >
                {t("Cancel")}
              </button>

              <button
                type="button"
                className="overwrite-button overwrite-button--danger"
                onClick={handleOverwrite}
              >
                {t("Discard changes")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
