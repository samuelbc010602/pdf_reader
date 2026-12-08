
import { PDFViewer } from "@embedpdf/react-pdf-viewer";
import { DocCommandsContext, DocActionsContext } from "@/contexts";
import { pdfiumWasmUrl } from "./loaders";
import { PDF_VIEWER_THEME } from "@/config/theme";
import { useRef, useEffect, useState, useContext, useCallback } from "react";
import { Minus, Plus, MoveHorizontal, MoveVertical } from "lucide-react";
import { useI18n } from "@/i18n";
import "./pdfViewer.css";
import { downloadFile } from "@/components/toolbar/tools/fileHelpers";

// Commands Toolbar.jsx can trigger; their "active" state is reported back.
const VIEWER_COMMAND_IDS = [
  "mode:view",
  "mode:annotate",
  "mode:shapes",
  "mode:insert",
  "mode:form",
  "mode:redact",
  "panel:toggle-sidebar",
  "panel:toggle-search",
  "panel:toggle-comment",
  "pan:toggle",
  "pointer:toggle",
  "zoom:fit-width",
  "zoom:fit-page",
];

export default function PdfViewer({
  config,
  style,
  registerDirtyCheck
}) {
  const { t } = useI18n();
  const viewerRef = useRef(null);

  // Floating zoom bar (like the editor's): current zoom in percent, and a
  // way to run zoom commands once the viewer is ready.
  const [zoomPercent, setZoomPercent] = useState(null);
  const runCommandRef = useRef(null);
  const runCommand = (id) => runCommandRef.current?.(id);
  const { toClose,
          toPrint,
          toExport,
          toFullscreen,
          toProtect,
          toCapture } = useContext(DocCommandsContext);
  const { registerCurrentFileGetter } = useContext(DocActionsContext);
  
  const getModifiedPDF = useCallback(async () => {

    const registry = await viewerRef.current?.registry;

    if (!registry) {
        throw new Error("PDF viewer not initialized");
    }

    const exportPlugin = registry
        .getPlugin("export")
        ?.provides();

    if (!exportPlugin) {
        throw new Error("Export plugin not available");
    }

    const pdfBytes = await exportPlugin
        .saveAsCopy()
        .toPromise();

    return new File(
        [pdfBytes],
        config.fileName || "document.pdf",
        { type: "application/pdf" }
    );

  }, [config.fileName]);

  useEffect(() => {
      return registerCurrentFileGetter(getModifiedPDF);
  }, [registerCurrentFileGetter, getModifiedPDF]);


  // ------------------------------------------------------------------
  // Toolbar.jsx integration: EmbedPDF's own top toolbar is hidden and
  // Toolbar.jsx sends commands here via window events.
  //   window event "pdf-viewer:command"  detail = EmbedPDF command id
  //   window event "pdf-viewer:state"    detail = { [commandId]: active }
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const cleanups = [];

    const setup = async () => {
      const registry = await viewerRef.current?.registry;
      if (!registry || cancelled) return;

      const ui = registry.getPlugin("ui")?.provides();
      const commands = registry.getPlugin("commands")?.provides();
      const docs = registry.getPlugin("document-manager")?.provides();

      const activeDoc = () => docs?.getActiveDocumentId() ?? undefined;

      // Unsaved changes = anything in the undo history (annotations, etc.).
      const history = registry.getPlugin("history")?.provides();
      if (registerDirtyCheck) {
        cleanups.push(
          registerDirtyCheck(() => {
            try {
              return Boolean(history?.canUndo());
            } catch {
              return false;
            }
          })
        );
      }

      // Hide EmbedPDF's main toolbar. It is "permanent" and gets reopened
      // when a document is initialised, so close it again whenever needed.
      const hideMainToolbar = (documentId) => {
        if (!documentId) return;
        try {
          ui?.forDocument(documentId).closeToolbarSlot("top", "main");
        } catch {
          // UI state for this document is not ready yet.
        }
      };

      const publishState = () => {
        if (!commands) return;
        const state = {};
        for (const id of VIEWER_COMMAND_IDS) {
          try {
            state[id] = commands.resolve(id, activeDoc()).active;
          } catch {
            state[id] = false;
          }
        }
        window.dispatchEvent(
          new CustomEvent("pdf-viewer:state", { detail: state })
        );
      };

      docs?.getOpenDocuments().forEach((doc) => hideMainToolbar(doc.id));
      hideMainToolbar(activeDoc());
      publishState();

      if (docs?.onDocumentOpened) {
        cleanups.push(
          docs.onDocumentOpened((doc) => {
            setTimeout(() => {
              hideMainToolbar(doc.id);
              publishState();
            }, 0);
          })
        );
      }

      if (ui?.onToolbarChanged) {
        cleanups.push(
          ui.onToolbarChanged((event) => {
            if (event?.placement === "top" && event?.slot === "main" && event?.toolbarId) {
              hideMainToolbar(event.documentId ?? activeDoc());
            }
          })
        );
      }

      if (commands?.onCommandStateChanged) {
        cleanups.push(commands.onCommandStateChanged(publishState));
      }

      // Keep the zoom bar's percentage in sync.
      const zoom = registry.getPlugin("zoom")?.provides();
      const showZoom = (level) => {
        if (typeof level === "number") setZoomPercent(Math.round(level * 100));
      };
      try {
        const documentId = activeDoc();
        if (documentId) showZoom(zoom?.forDocument(documentId).getState().currentZoomLevel);
      } catch {
        // No document yet; onStateChange reports it once one is open.
      }
      if (zoom?.onStateChange) {
        cleanups.push(
          zoom.onStateChange((event) => {
            if (!event?.documentId || event.documentId === activeDoc()) {
              showZoom(event?.state?.currentZoomLevel);
            }
          })
        );
      }

      runCommandRef.current = (id) => {
        try {
          commands?.execute(id, activeDoc(), "ui");
        } catch (error) {
          console.error("PDF viewer command failed:", id, error);
        }
        publishState();
      };
      cleanups.push(() => {
        runCommandRef.current = null;
      });

      const onCommand = (event) => {
        try {
          commands?.execute(event.detail, activeDoc(), "ui");
        } catch (error) {
          console.error("PDF viewer command failed:", event.detail, error);
        }
        publishState();
      };
      window.addEventListener("pdf-viewer:command", onCommand);
      cleanups.push(() => window.removeEventListener("pdf-viewer:command", onCommand));
    };

    setup();

    return () => {
      cancelled = true;
      cleanups.forEach((fn) => typeof fn === "function" && fn());
      // Tell the toolbar the viewer is gone.
      window.dispatchEvent(new CustomEvent("pdf-viewer:state", { detail: null }));
    };
  }, [registerDirtyCheck]);

  const previousValues = useRef({ toClose,toPrint,toExport,toFullscreen,toProtect,toCapture });

  useEffect(() => {
    const currentValues = { toClose, toPrint, toExport, toFullscreen, toProtect, toCapture };
  
    const commandsMap = {
      toClose: "document:close",
      toPrint: "document:print",
      toExport: "document:export",
      toFullscreen: "document:fullscreen",
      toProtect: "document:protect",
      toCapture: "document:capture"
    };
  
    const changedCommands = Object.keys(commandsMap).filter(
      (key) => currentValues[key] !== previousValues.current[key]
    );
  
    previousValues.current = currentValues;
  
    if (changedCommands.length === 0) return;
  
    const executeCommands = async () => {
      const registry = await viewerRef.current?.registry;
      if (!registry) return;
  
      const commands = registry.getPlugin("commands").provides();
      const allCommands = commands.getAllCommands();
  
      changedCommands.forEach((key) => {
        if (key === "toExport") {
          getModifiedPDF()
            .then(downloadFile)
            .catch((error) => console.error("PDF download failed:", error));
          return;
        }
        const command = allCommands.find(
          (item) => item.id === commandsMap[key]
        );
  
        command?.execute();
      });
    };
  
    executeCommands();
  }, [
    toClose,
    toPrint,
    toExport,
    toFullscreen,
    toProtect,
    toCapture,
    getModifiedPDF,
  ]);

  return (
    // textAlign: "left" stops the inherited `text-align: center` on #root
    // (index.css) from leaking into EmbedPDF's shadow DOM, which pushed the
    // page off-centre to the right.
    <div style={{ position: "relative", width: "100%", height: "100%", textAlign: "left" }}>
      <PDFViewer
        ref={viewerRef}
        config={{
          src: config.src,
          wasmUrl: pdfiumWasmUrl,
          theme: PDF_VIEWER_THEME,
          disabledCategories: [
            "document-open",
            "document-export",
            "document-close",
            "document-capture",
            "document-fullscreen",
            "document-print"
          ],
        }}
        style={style}
      />

      {zoomPercent !== null && (
        <div className="pdf-viewer-zoombar" role="toolbar" aria-label={t("Zoom")}>
          <button type="button" onClick={() => runCommand("zoom:out")} title={t("Zoom out")} aria-label={t("Zoom out")}>
            <Minus size={16} />
          </button>
          <span className="pdf-viewer-zoombar__level" aria-live="polite">{zoomPercent}%</span>
          <button type="button" onClick={() => runCommand("zoom:in")} title={t("Zoom in")} aria-label={t("Zoom in")}>
            <Plus size={16} />
          </button>
          <span className="pdf-viewer-zoombar__divider" aria-hidden="true" />
          <button type="button" onClick={() => runCommand("zoom:fit-width")} title={t("Fit width")} aria-label={t("Fit width")}>
            <MoveHorizontal size={16} />
          </button>
          <button type="button" onClick={() => runCommand("zoom:fit-page")} title={t("Fit page")} aria-label={t("Fit page")}>
            <MoveVertical size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
