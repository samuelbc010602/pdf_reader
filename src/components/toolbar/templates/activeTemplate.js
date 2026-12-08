// Which saved template the open document came from, so the send dialog
// (makeSignature.jsx) can fill in the template's signing setup.
//
// Keyed by the File object: opening a template dispatches
// "document:request-open" with that File, and document.jsx puts the same
// object into DocFileContext.uploadedFile. Opening any other document
// changes uploadedFile, so the link is dropped automatically.
let active = null; // { file, template }

export function setActiveTemplate(file, template) {
  active = { file, template };
}

export function getActiveTemplate(file) {
  return active && file && active.file === file ? active.template : null;
}

// After the setup was saved again from the send dialog.
export function updateActiveTemplate(template) {
  if (active && active.template.id === template.id) {
    active = { ...active, template };
  }
}

// After "Save as template" in the send dialog: the open document now
// belongs to the new template.
export function linkActiveTemplate(file, template) {
  if (file) active = { file, template };
}
