// Field types available in the pdfme editor (same set as the pdfme.com
// playground). Keys are the labels shown on hover in the left sidebar.
// Shared by the editor, PDF export and the Templates gallery previews.
import {
  text,
  multiVariableText,
  list,
  table,
  image,
  svg,
  signature,
  barcodes,
  line,
  rectangle,
  ellipse,
  dateTime,
  date,
  time,
  select,
  checkbox,
  radioGroup,
} from "@pdfme/schemas";
import { loadBarcodeEngine } from "@/lib/lazyBwip";

// Shown in the left sidebar from the start: what most documents and
// contracts need.
export const corePlugins = {
  Text: text,
  Image: image,
  Signature: signature,
  Date: date,
  Checkbox: checkbox,
  Line: line,
  Rectangle: rectangle,
};

// Shown after "More fields" in the sidebar.
export const extraPlugins = {
  "Multi-Variable Text": multiVariableText,
  List: list,
  Table: table,
  Ellipse: ellipse,
  SVG: svg,
  QR: barcodes.qrcode,
  Code128: barcodes.code128,
  EAN13: barcodes.ean13,
  DateTime: dateTime,
  Time: time,
  Select: select,
  RadioGroup: radioGroup,
};

// Everything is always registered (so any template opens and exports); the
// editor only hides the extra ones in its sidebar.
export const plugins = { ...corePlugins, ...extraPlugins };

const schemaType = (plugin) => plugin.propPanel.defaultSchema.type;

// Schema types of the extra fields (pdfme names their sidebar buttons
// "pdfme-designer-plugin-<type>").
export const EXTRA_FIELD_TYPES = Object.values(extraPlugins).map(schemaType);

const BARCODE_TYPES = new Set(Object.values(barcodes).map(schemaType));

const templateTypes = (template) =>
  (template?.schemas ?? []).flatMap((page) =>
    (Array.isArray(page) ? page : Object.values(page ?? {})).map((schema) => schema?.type)
  );

export const usesExtraFields = (template) =>
  templateTypes(template).some((type) => EXTRA_FIELD_TYPES.includes(type));

export const usesBarcodes = (template) =>
  templateTypes(template).some((type) => BARCODE_TYPES.has(type));

// Call before showing or generating a template: loads the barcode engine
// only when the template needs it.
export const preparePluginsFor = (template) =>
  usesBarcodes(template) ? loadBarcodeEngine() : Promise.resolve();

export { loadBarcodeEngine };
