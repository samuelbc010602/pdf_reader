// Whether the open document has unsaved changes, for code outside
// document.jsx (e.g. MyTemplates refusing to save an unchanged template copy).
// document.jsx owns the check that the active viewer/editor registers.
let check = () => false;

export function setDirtyCheck(fn) {
  check = fn;
}

export function hasUnsavedChanges() {
  try {
    return Boolean(check());
  } catch {
    return false;
  }
}
