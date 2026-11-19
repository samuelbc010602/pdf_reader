import { useEffect, useRef, useState, useCallback, useContext } from "react";
import { DocActionsContext } from "@/contexts";
import { BLANK_PDF } from "@pdfme/common";
import { FaInfoCircle } from "react-icons/fa";
import { Designer } from "@pdfme/ui";
import {
  plugins,
  EXTRA_FIELD_TYPES,
  usesExtraFields,
  preparePluginsFor,
  loadBarcodeEngine,
} from "./pdfmePlugins";

import "./PdfEditor.css";
import { useI18n } from "@/i18n";


const createBlankTemplate = () => ({
  basePdf: BLANK_PDF,
  schemas: [[]],
});

// The PDF generator is only needed on export / "Send for signature".
const loadGenerate = () => import("@pdfme/generator").then((m) => m.generate);

// Hides the extra field types in pdfme's left sidebar until "More fields".
const COMPACT_SIDEBAR_CSS = `${EXTRA_FIELD_TYPES.map(
  (type) => `.pdf-editor--compact .pdfme-designer-plugin-${type}`
).join(",\n")} { display: none; }`;

export default function PdfEditor({ style, registerDirtyCheck, initialPdf, initialTemplate }) {
  const { t } = useI18n();
  const { registerCurrentFileGetter } = useContext(DocActionsContext);
  const containerRef = useRef(null);
  const designerRef = useRef(null);
  const templateInputRef = useRef(null);
  const pdfInputRef = useRef(null);

  const [fileName, setFileName] = useState("Untitled");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // Only the most used field types are shown in the sidebar at first.
  // A template that already contains extra fields opens with all of them.
  const [showAllFields, setShowAllFields] = useState(() =>
    usesExtraFields(initialTemplate?.template)
  );
  const [loadingFields, setLoadingFields] = useState(false);

  // Unsaved-changes tracking, used by document.jsx before discarding.
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!registerDirtyCheck) return;
    return registerDirtyCheck(() => dirtyRef.current);
  }, [registerDirtyCheck]);

  // --------------------------------------------------
  // Designer initialization
  // --------------------------------------------------

  useEffect(() => {
    if (!containerRef.current) return;

    let cancelled = false;

    const createDesigner = (template) => {
      const designer = new Designer({
        domContainer: containerRef.current,
        template,
        plugins,
        options: {
          zoomLevel: 1,
          maxZoom: 400,
          sidebarOpen: true,
          leftSidebarWidth: 65,
          rightSidebarWidth: 400,
          lang: "en",
          theme: {
            token: {
              colorPrimary: "#10b981",
              borderRadius: 8,
            },
          },
        },
      });

      designer.onChangeTemplate(() => {
        dirtyRef.current = true;
        // Lets the guide (components/guide) advance when a field is added.
        window.dispatchEvent(new Event("pdf-editor:changed"));
      });

      designerRef.current = designer;

      if (initialTemplate?.name) setFileName(initialTemplate.name);

      // Opened from a tool ("Open in editor"): use that PDF as the base page(s).
      if (initialPdf) {
        initialPdf.arrayBuffer().then((buffer) => {
          if (designerRef.current !== designer) return;
          designer.updateTemplate({ basePdf: new Uint8Array(buffer), schemas: [[]] });
          setFileName(initialPdf.name.replace(/\.pdf$/i, ""));
          dirtyRef.current = true;
        });
      }
    };

    // A template picked in the Templates gallery, otherwise a blank page.
    // A template with barcodes needs the (lazily loaded) barcode engine
    // before the designer draws it; blank documents start right away.
    const startTemplate = initialTemplate?.template ?? createBlankTemplate();

    preparePluginsFor(startTemplate)
      .catch((error) => console.error("Barcode engine failed to load:", error))
      .then(() => {
        if (!cancelled && containerRef.current) createDesigner(startTemplate);
      });

    return () => {
      cancelled = true;
      designerRef.current?.destroy();
      designerRef.current = null;
    };
  }, []);

  // Extra fields visible (e.g. a template with a table): fetch the barcode
  // engine in the background so a dragged-in QR code renders.
  useEffect(() => {
    if (showAllFields) loadBarcodeEngine().catch(() => {});
  }, [showAllFields]);

  // The "More fields" button: show / hide the extra field types. Showing
  // them first loads the barcode engine (QR, Code128, EAN13).
  const toggleAllFields = useCallback(async () => {
    if (showAllFields) {
      setShowAllFields(false);
      return;
    }

    setLoadingFields(true);
    try {
      await loadBarcodeEngine();
      setShowAllFields(true);
      window.dispatchEvent(new Event("pdf-editor:fields-expanded"));
    } catch (error) {
      console.error(error);
      setMessage("Could not load the extra field types. Check your connection and try again.");
    } finally {
      setLoadingFields(false);
    }
  }, [showAllFields]);

  // --------------------------------------------------
  // Helpers
  // --------------------------------------------------

  const downloadBlob = useCallback((blob, name) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = name;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const getTemplate = () => {
    return designerRef.current?.getTemplate();
  };

  // --------------------------------------------------
  // Open PDF
  // --------------------------------------------------

  const openPdf = useCallback(() => {
    pdfInputRef.current?.click();
  }, []);

  const handlePdfFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !designerRef.current) return;

    try {
      if (file.type !== "application/pdf") {
        throw new Error("Please select a PDF file.");
      }

      const pdfBytes = new Uint8Array(await file.arrayBuffer());

      const template = {
        basePdf: pdfBytes,
        schemas: [[]],
      };

      designerRef.current.updateTemplate(template);
      dirtyRef.current = true;

      setFileName(file.name.replace(/\.pdf$/i, ""));
      setMessage("PDF opened successfully.");
    } catch (error) {
      console.error(error);
      setMessage(error.message || "Could not open PDF.");
    }
  };

  // --------------------------------------------------
  // Save editable template
  // --------------------------------------------------

  const saveTemplate = useCallback(() => {
    try {
      const template = getTemplate();

      if (!template) return;

      downloadBlob(
        new Blob([JSON.stringify(template, null, 2)], {
          type: "application/json",
        }),
        `${fileName || "document"}.json`
      );

      dirtyRef.current = false;
      setMessage("Template saved successfully.");
    } catch (error) {
      console.error(error);
      setMessage("Could not save template.");
    }
  }, [fileName, downloadBlob]);

  // --------------------------------------------------
  // Open editable template
  // --------------------------------------------------

  const openTemplate = useCallback(() => {
    templateInputRef.current?.click();
  }, []);

  const handleTemplateFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || !designerRef.current) return;

    try {
      const template = JSON.parse(await file.text());

      if (
        !template ||
        !Array.isArray(template.schemas) ||
        !template.basePdf
      ) {
        throw new Error("Invalid template.");
      }

      await preparePluginsFor(template);
      if (usesExtraFields(template)) setShowAllFields(true);

      designerRef.current.updateTemplate(template);
      dirtyRef.current = false;

      setFileName(file.name.replace(/\.json$/i, ""));
      setMessage("Template opened successfully.");
    } catch (error) {
      console.error(error);
      setMessage("Could not open this template.");
    }
  };

  // --------------------------------------------------
  // Export PDF
  // --------------------------------------------------

  // Render the current design to a PDF File (also used by Tools and
  // "Send for signature" via getCurrentFile in App.jsx).
  const buildPdfFile = useCallback(async () => {
    const template = designerRef.current?.getTemplate();
    if (!template) throw new Error("The editor is not ready yet.");

    const inputs = template.schemas.map((page) =>
      Object.fromEntries(page.map((schema) => [schema.name, schema.content ?? ""]))
    );

    const [generate] = await Promise.all([loadGenerate(), preparePluginsFor(template)]);
    const pdf = await generate({ template, inputs, plugins });
    return new File([pdf], `${fileName || "document"}.pdf`, { type: "application/pdf" });
  }, [fileName]);

  useEffect(() => registerCurrentFileGetter(buildPdfFile), [registerCurrentFileGetter, buildPdfFile]);

  const exportPdf = useCallback(async () => {
    if (!designerRef.current || busy) return;

    setBusy(true);

    try {
      downloadBlob(await buildPdfFile(), `${fileName || "document"}.pdf`);

      dirtyRef.current = false;
      setMessage("PDF exported successfully.");
    } catch (error) {
      console.error(error);
      setMessage("PDF export failed.");
    } finally {
      setBusy(false);
    }
  }, [busy, fileName, downloadBlob, buildPdfFile]);

  // --------------------------------------------------
  // Toolbar event listeners
  // --------------------------------------------------

  useEffect(() => {
    const events = {
      "pdf-editor:open-pdf": openPdf,
      "pdf-editor:open-template": openTemplate,
      "pdf-editor:save-template": saveTemplate,
      "pdf-editor:export": exportPdf,
    };

    Object.entries(events).forEach(([name, handler]) => {
      window.addEventListener(name, handler);
    });

    return () => {
      Object.entries(events).forEach(([name, handler]) => {
        window.removeEventListener(name, handler);
      });
    };
  }, [
    openPdf,
    openTemplate,
    saveTemplate,
    exportPdf,
  ]);

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  return (
    <div
      className={`pdf-editor ${showAllFields ? "" : "pdf-editor--compact"}`}
      style={style}
    >
      <style>{COMPACT_SIDEBAR_CSS}</style>

      <input
        ref={templateInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={handleTemplateFile}
      />

      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        onChange={handlePdfFile}
      />

      {message && (
        <div className="pdf-message-overlay">
          <div className="pdf-message-popup" role="alert">
            <div className="pdf-message-popup__icon">
              <FaInfoCircle />
            </div>

            {/* Messages are English keys (or error texts); translate known ones. */}
            <p>{t(message)}</p>

            <button
              className="pdf-message-popup__button"
              onClick={() => setMessage("")}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {busy && (
        <div className="pdf-editor__loading">
          Generating PDF...
        </div>
      )}

      <div className="pdf-editor__body">
        <div
          ref={containerRef}
          className="pdf-editor__designer"
        />

        {/* Sits at the bottom of pdfme's left sidebar (65px wide). */}
        <button
          type="button"
          data-guide="more-fields"
          className={`pdf-editor__more-fields ${showAllFields ? "is-open" : ""}`}
          onClick={toggleAllFields}
          disabled={loadingFields}
          aria-expanded={showAllFields}
          title={showAllFields ? t("Show only the most used fields") : t("Show all field types")}
        >
          <span className="pdf-editor__more-fields-icon" aria-hidden="true">
            {loadingFields ? "…" : showAllFields ? "−" : "+"}
          </span>
          <span className="pdf-editor__more-fields-label">
            {showAllFields ? t("Fewer") : t("More")}
          </span>
        </button>
      </div>
    </div>
  );
}