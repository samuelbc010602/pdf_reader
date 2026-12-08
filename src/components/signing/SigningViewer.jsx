// Simplified PDF viewer for the signing page. EmbedPDF's own toolbars are
// hidden; one plain row of tools drives it instead:
//   Add signature  EmbedPDF's signature dialog (draw / type / upload a
//                  picture). A new signature is placed with one click.
//   Draw, Text, Image, Undo, zoom.
import { useCallback, useEffect, useRef, useState } from "react";
import { PDFViewer } from "@embedpdf/react-pdf-viewer";
import { Signature, PenLine, Type, ImagePlus, Undo2, Minus, Plus, MoveHorizontal } from "lucide-react";
import { pdfiumWasmUrl } from "@/components/document/pdf_editors/loaders";
import { PDF_VIEWER_THEME } from "@/config/theme";
import { useI18n } from "@/i18n";

// Our buttons -> EmbedPDF commands (their "active" state drives the buttons).
const TOOL_COMMANDS = {
  draw: "annotation:add-ink",
  text: "annotation:add-text",
  image: "insert:add-image",
};

// Languages EmbedPDF ships translations for (of the ones this site uses).
const EMBEDPDF_LOCALES = ["en", "sv"];

const HINTS = {
  placing: "Click on the document where your signature should go. Press Esc to cancel.",
  draw: "Draw with your mouse or finger. Click “Draw” again when you are done.",
  text: "Click on the document to add text, e.g. your name and today's date.",
  image: "Click on the document where the image should go, then choose the file.",
};

export default function SigningViewer({ src, fileName, onReady }) {
  const { t, language } = useI18n();
  const viewerRef = useRef(null);
  const controls = useRef(null);
  const [active, setActive] = useState(null); // "placing" | "draw" | "text" | "image" | null
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const cleanups = [];

    (async () => {
      const registry = await viewerRef.current?.registry;
      if (!registry || cancelled) return;

      const ui = registry.getPlugin("ui")?.provides();
      const commands = registry.getPlugin("commands")?.provides();
      const docs = registry.getPlugin("document-manager")?.provides();
      const history = registry.getPlugin("history")?.provides();
      const signatures = registry.getPlugin("signature")?.provides();
      const activeDoc = () => docs?.getActiveDocumentId() ?? undefined;

      // EmbedPDF reopens its main toolbar when a document loads: keep it closed.
      const hideMainToolbar = (documentId) => {
        if (!documentId) return;
        try {
          ui?.forDocument(documentId).closeToolbarSlot("top", "main");
        } catch {
          // UI state for this document is not ready yet.
        }
      };
      docs?.getOpenDocuments().forEach((doc) => hideMainToolbar(doc.id));
      hideMainToolbar(activeDoc());
      if (docs?.onDocumentOpened) {
        cleanups.push(docs.onDocumentOpened((doc) => setTimeout(() => hideMainToolbar(doc.id), 0)));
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

      const run = (id) => {
        try {
          commands?.execute(id, activeDoc(), "ui");
        } catch (error) {
          console.error("Viewer command failed:", id, error);
        }
      };

      const placementActive = () => {
        try {
          return Boolean(signatures?.forDocument(activeDoc()).getActivePlacement());
        } catch {
          return false;
        }
      };

      const refreshActive = () => {
        if (placementActive()) return setActive("placing");
        for (const [tool, id] of Object.entries(TOOL_COMMANDS)) {
          try {
            if (commands?.resolve(id, activeDoc()).active) return setActive(tool);
          } catch {
            // Command not available for this document yet.
          }
        }
        setActive(null);
      };

      const latestEntry = () => {
        const entries = signatures?.getEntries() ?? [];
        return entries.reduce((a, b) => (!a || b.createdAt > a.createdAt ? b : a), null);
      };

      const place = (entryId) => {
        try {
          signatures?.forDocument(activeDoc()).activateSignaturePlacement(entryId);
        } catch (error) {
          console.error("Could not place signature:", error);
        }
      };

      if (commands?.onCommandStateChanged) cleanups.push(commands.onCommandStateChanged(refreshActive));
      if (signatures?.onActivePlacementChange) cleanups.push(signatures.onActivePlacementChange(refreshActive));

      // A signature just created in the dialog: go straight to placing it.
      if (signatures?.onEntriesChange) {
        let known = new Set((signatures.getEntries() ?? []).map((entry) => entry.id));
        setHasSignature(known.size > 0);
        cleanups.push(
          signatures.onEntriesChange((entries) => {
            const added = entries.find((entry) => !known.has(entry.id));
            known = new Set(entries.map((entry) => entry.id));
            setHasSignature(entries.length > 0);
            if (added) place(added.id);
          })
        );
      }

      controls.current = {
        run,
        addSignature: () => {
          const entry = latestEntry();
          if (entry) place(entry.id);
          else run("signature:create");
        },
        newSignature: () => run("signature:create"),
        toggleTool: (tool) => {
          if (placementActive()) signatures?.forDocument(activeDoc()).deactivatePlacement();
          run(TOOL_COMMANDS[tool]);
        },
      };

      onReady?.({
        // The document including everything the signer added.
        getFile: async () => {
          const exporter = registry.getPlugin("export")?.provides();
          if (!exporter) throw new Error("Export plugin not available");
          const bytes = await exporter.saveAsCopy().toPromise();
          return new File([bytes], fileName || "document.pdf", { type: "application/pdf" });
        },
        hasChanges: () => {
          try {
            return Boolean(history?.canUndo());
          } catch {
            return false;
          }
        },
      });
    })();

    return () => {
      cancelled = true;
      controls.current = null;
      cleanups.forEach((fn) => typeof fn === "function" && fn());
    };
  }, [src, fileName, onReady]);

  const run = useCallback((id) => controls.current?.run(id), []);
  const toolButton = (tool, Icon, label) => (
    <button
      type="button"
      className={active === tool ? "is-active" : ""}
      aria-pressed={active === tool}
      onClick={() => controls.current?.toggleTool(tool)}
      aria-label={label}
      title={label}
    >
      <Icon size={16} aria-hidden="true" /> <span className="signing-viewer__label">{label}</span>
    </button>
  );

  return (
    <div className="signing-viewer">
      <div className="signing-viewer__bar" role="toolbar" aria-label={t("Document tools")}>
        <div className="signing-viewer__tools">
          <button
            type="button"
            className={`signing-viewer__signature ${active === "placing" ? "is-active" : ""}`}
            aria-pressed={active === "placing"}
            onClick={() => controls.current?.addSignature()}
          >
            <Signature size={17} /> {t("Add signature")}
          </button>
          {hasSignature && (
            <button
              type="button"
              className="signing-viewer__new"
              onClick={() => controls.current?.newSignature()}
              title={t("Create a different signature")}
            >
              {t("New signature")}
            </button>
          )}
          <span className="signing-viewer__divider" aria-hidden="true" />
          {toolButton("draw", PenLine, t("Draw"))}
          {toolButton("text", Type, t("Text"))}
          {toolButton("image", ImagePlus, t("Image"))}
          <button type="button" onClick={() => run("history:undo")} title={t("Undo")} aria-label={t("Undo")}>
            <Undo2 size={16} />
          </button>
        </div>

        <div className="signing-viewer__zoom">
          <button type="button" onClick={() => run("zoom:out")} aria-label={t("Zoom out")} title={t("Zoom out")}>
            <Minus size={16} />
          </button>
          <button type="button" onClick={() => run("zoom:in")} aria-label={t("Zoom in")} title={t("Zoom in")}>
            <Plus size={16} />
          </button>
          <button type="button" onClick={() => run("zoom:fit-width")} aria-label={t("Fit width")} title={t("Fit width")}>
            <MoveHorizontal size={16} />
          </button>
        </div>
      </div>

      <p className="signing-viewer__hint" aria-live="polite">
        {active
          ? t(HINTS[active])
          : t("Click “Add signature” to draw, type or upload a picture of your signature.")}
      </p>

      {/* textAlign: EmbedPDF's shadow DOM inherits #root's centring otherwise. */}
      <div className="signing-viewer__canvas" style={{ textAlign: "left" }}>
        <PDFViewer
          ref={viewerRef}
          config={{
            src,
            wasmUrl: pdfiumWasmUrl,
            theme: PDF_VIEWER_THEME,
            // EmbedPDF's own texts (the signature dialog) exist in Swedish but
            // not Danish/Norwegian; those fall back to English.
            i18n: { defaultLocale: EMBEDPDF_LOCALES.includes(language) ? language : "en" },
            // One signature, no separate initials: less for the signer to fill in.
            signature: { mode: "signature-only" },
            annotation: {
              tools: [
                {
                  id: "freeText",
                  defaults: { fontColor: "#111111", fontSize: 12 },
                  clickBehavior: { defaultSize: { width: 260, height: 22 } },
                },
                { id: "ink", defaults: { color: "#1f2a63", strokeColor: "#1f2a63", strokeWidth: 2 } },
              ],
            },
            disabledCategories: [
              "document-open",
              "document-export",
              "document-close",
              "document-capture",
              "document-fullscreen",
              "document-print",
            ],
          }}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}
