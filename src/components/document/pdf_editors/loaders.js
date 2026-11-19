// Code-split entry points for the two heavy document UIs. Calling a loader
// early (on hover, or while the file picker is open) starts the download so
// the viewer/editor is ready when it is needed. Repeated calls are free:
// the browser caches the module.
// The viewer's PDF engine (pdfium, WebAssembly). Self-hosted instead of
// EmbedPDF's default CDN: same origin (no third-party connection, data stays
// with us) and it can be fetched early. This import is only a URL string.
import wasmPath from "@embedpdf/pdfium/pdfium.wasm?url";

// Absolute URL: the viewer fetches it from a web worker started from a blob:
// URL, where a relative path like "/assets/..." cannot be resolved.
export const pdfiumWasmUrl = new URL(wasmPath, window.location.href).href;

export const loadViewer = () => import("./pdfViewer");
export const loadEditor = () => import("./pdfEditor");

let wasmPrefetched = false;

export const preloadViewer = () => {
  loadViewer().catch(() => {});

  // Warm the HTTP cache for the engine (the viewer's worker fetches it).
  if (!wasmPrefetched) {
    wasmPrefetched = true;
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = pdfiumWasmUrl;
    link.as = "fetch";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
};

export const preloadEditor = () => {
  loadEditor().catch(() => {});
};
