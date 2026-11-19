// Guided tours shown by the "?" button in the toolbar.
//
// Each step points at one element (`target`, a CSS selector) and shows a
// small popup next to it.
//   advance: { type: "click" }            -> the user clicks the target
//            { type: "event", name: "x" } -> a window event named x fires
//            undefined                    -> informational, shows "Next"
//   placement: "bottom" (default) | "top" | "right" | "left" | "inside"
//
// Toolbar elements are tagged with data-guide="..." in toolbar.jsx.
// Editor targets use pdfme's own stable class names (pdfme-designer-*),
// plus data-guide="more-fields" on the editor's More / Fewer button.

const g = (id) => `[data-guide="${id}"]`;

export const GUIDES = {
  // No document open (start screen).
  start: [
    {
      target: g("files"),
      title: "Open or create a document",
      text: "Click Files to get started.",
      advance: { type: "click" },
    },
    {
      target: ".toolbar_box .dropdown-menu",
      placement: "right",
      title: "New or Open",
      text: "New designs a PDF from scratch in the editor. Open lets you view, annotate and sign an existing PDF.",
    },
    {
      target: g("tools"),
      title: "Tools",
      text: "Click Tools to see what you can do with files without opening them.",
      advance: { type: "click" },
    },
    {
      target: ".toolbar_box .dropdown-menu",
      placement: "right",
      title: "Work with files",
      text: "Merge, convert, OCR and number pages. Results can be opened straight in the viewer or editor.",
    },
    {
      target: g("templates"),
      title: "Start from a template",
      text: "Templates has ready-made invoices, quotations, labels and more. Pick one and it opens in the editor, ready to fill in.",
    },
    {
      target: g("dashboard"),
      title: "Track contracts",
      text: "The Dashboard shows every contract you've sent for signature and where each signer is.",
    },
    {
      target: g("guide"),
      placement: "left",
      title: "More guides",
      text: "Open or create a document and press ? again for a tour of the viewer or the editor.",
    },
  ],

  // EmbedPDF viewer (an existing PDF is open).
  viewer: [
    {
      target: g("mode:annotate"),
      title: "Start annotating the document",
      text: "Click Annotate to highlight, underline or strike out text, or draw freehand.",
      advance: { type: "click" },
    },
    {
      target: g("mode:shapes"),
      title: "Draw shapes",
      text: "Shapes adds rectangles, circles, lines and arrows. Click Shapes.",
      advance: { type: "click" },
    },
    {
      target: g("mode:insert"),
      title: "Insert content",
      text: "Insert adds text boxes, images and stamps. Click Insert.",
      advance: { type: "click" },
    },
    {
      target: g("mode:form"),
      title: "Fill in forms",
      text: "Form lets you fill in the document's form fields. Click Form.",
      advance: { type: "click" },
    },
    {
      target: g("mode:redact"),
      title: "Redact",
      text: "Redact permanently blacks out sensitive text or areas. Click Redact.",
      advance: { type: "click" },
    },
    {
      target: g("mode:view"),
      title: "Back to reading",
      text: "View turns the tools off so you can read and select text. Click View.",
      advance: { type: "click" },
    },
    {
      target: g("viewer-controls"),
      title: "Zoom & panels",
      text: "Zoom, page thumbnails, search, comments and pan / select are collected in one menu. Click Zoom & panels.",
      advance: { type: "click" },
    },
    {
      target: ".toolbar_box .dropdown-menu",
      placement: "left",
      title: "Viewer controls",
      text: "Zoom in and out or fit the page, switch between selecting text and panning, and open the thumbnails, search or comments panel. The menu stays open so you can zoom several times; click anywhere else to close it.",
    },
    {
      target: g("sign"),
      title: "Send for signature",
      text: "When the document is ready, send it to one or more signers by email.",
    },
    {
      target: g("files"),
      title: "Download or print",
      text: "Files has Download and Print for the annotated PDF.",
    },
    {
      target: g("dashboard"),
      title: "Track contracts",
      text: "The Dashboard shows the status of every contract you've sent.",
    },
  ],

  // pdfme designer (New PDF / Open in editor).
  editor: [
    {
      target: ".pdfme-designer-plugin-text",
      placement: "right",
      title: "Add a text field",
      text: "Drag the Text field onto the page to start building your document.",
      advance: { type: "event", name: "pdf-editor:changed" },
    },
    {
      target: ".pdfme-designer-left-sidebar",
      placement: "right",
      title: "Common fields",
      text: "The sidebar starts with the most used fields: text, image, signature, date, checkbox, line and rectangle. Hover an icon to see its name.",
    },
    {
      target: g("more-fields"),
      placement: "right",
      title: "More field types",
      text: "More (at the bottom of the sidebar) adds tables, lists, QR codes, barcodes, dropdowns, radio buttons and more. Fewer hides them again.",
    },
    {
      target: ".pdfme-designer-canvas",
      placement: "inside",
      title: "Edit on the page",
      text: "Click a field to select it, drag to move it and pull its corners to resize. Double-click text to type.",
    },
    {
      target: ".pdfme-designer-right-sidebar",
      placement: "left",
      title: "Field properties",
      text: "With a field selected, set its name, font, size, colour and alignment here.",
    },
    {
      target: ".pdfme-ui-zoom-in",
      placement: "top",
      title: "Zoom and pages",
      text: "Click to zoom in. This bar also zooms out, fits the page and moves between pages.",
      advance: { type: "click" },
    },
    {
      target: g("files"),
      title: "Save your work",
      text: "Files → Save template keeps the design editable. Download PDF exports the finished file.",
    },
    {
      target: g("sign"),
      title: "Send for signature",
      text: "Send the finished PDF to one or more signers by email.",
    },
  ],
};
