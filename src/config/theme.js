// Colors shared by the third-party PDF components (EmbedPDF viewer and the
// pdfme editor), which take colors as JS values instead of CSS variables.
// Keep in sync with the palette in index.css.

// Background behind the PDF pages, the same in the viewer and the editor.
// Clearly darker than the toolbar (--bg in index.css), so the work area
// reads as its own surface and the white pages stand out.
export const PDF_CANVAS_BG = "#d9d9d1";

// Side panels next to the pages (editor field list / properties, viewer
// thumbnails): between the toolbar and the canvas, so they stand apart
// from both.
export const PDF_PANEL_BG = "#e7e7e0";

export const BRAND = {
  primary: "#246d42",
  primaryHover: "#1f5f39",
  primaryActive: "#1a5131",
  primaryLight: "#e3eee6",
};

// EmbedPDF viewer theme (light only; the app has no dark mode).
export const PDF_VIEWER_THEME = {
  preference: "light",
  light: {
    background: {
      app: PDF_CANVAS_BG,
      surface: PDF_PANEL_BG,
      surfaceAlt: "#e1e1d9",
      elevated: "#f9f9f6",
      input: "#fbfbf8",
    },
    foreground: {
      primary: "#1f2421",
      secondary: "#4a4a44",
      muted: "#6b6b66",
    },
    border: {
      default: "#d6d6ce",
      subtle: "#e4e4dd",
      strong: "#b4b4ac",
    },
    accent: {
      ...BRAND,
      primaryForeground: "#ffffff",
    },
    interactive: {
      hover: "#ebebe4",
      active: "#e3e3db",
      selected: BRAND.primaryLight,
      focus: "#3e9e66",
      focusRing: "rgba(62, 158, 102, 0.35)",
    },
  },
};
