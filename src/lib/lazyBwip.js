// Lazy stand-in for "bwip-js", the barcode engine behind pdfme's QR / Code128 /
// EAN13 fields. The real library is ~2 MB, so vite.config.js points pdfme's
// `import bwipjs from "bwip-js"` here instead, and the engine is only
// downloaded by loadBarcodeEngine() — when the user shows the extra field
// types, or a template/PDF export actually contains a barcode.
//
// The loaded engine lives on globalThis: in dev, Vite pre-bundles @pdfme with
// its own copy of this module, and both copies must see the same engine.
const KEY = "__lazyBwipEngine";

let loading = null;

export function loadBarcodeEngine() {
  if (globalThis[KEY]) return Promise.resolve(globalThis[KEY]);

  loading ??= import("bwip-js/browser")
    .then((module) => {
      globalThis[KEY] = module.default ?? module;
      return globalThis[KEY];
    })
    .catch((error) => {
      loading = null; // allow a retry (e.g. after a network hiccup)
      throw error;
    });

  return loading;
}

// pdfme reads properties (toCanvas, toSVG, ...) at render time; until the
// engine is loaded they are undefined and pdfme reports a barcode error.
export default new Proxy(
  {},
  {
    get: (_, key) => globalThis[KEY]?.[key],
    has: (_, key) => Boolean(globalThis[KEY]) && key in globalThis[KEY],
  }
);
