// Site-native replacements for window.confirm / window.alert.
//
//   if (await confirmDialog({ title, message })) { ... }
//   await alertDialog({ title, message });
//
// Options:
//   title, message      short texts (already translated)
//   rows                [[label, value], ...] compact summary grid
//   list                { label, items: [string] }  e.g. the signers
//   note                small text under the summary
//   details             { label, text } long text, collapsed by default
//   confirmLabel, cancelLabel
//   tone                "default" | "danger" | "warning"
//
// Rendered by <DialogHost /> (mounted once in main.jsx). Dialogs opened
// while one is showing wait their turn.

let queue = [];
let nextId = 1;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());

export const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getCurrentDialog = () => queue[0] ?? null;

function open(kind, options) {
  return new Promise((resolve) => {
    queue = [...queue, { id: nextId++, kind, options, resolve }];
    emit();
  });
}

export function closeDialog(id, result) {
  const dialog = queue.find((item) => item.id === id);
  if (!dialog) return;
  queue = queue.filter((item) => item.id !== id);
  emit();
  dialog.resolve(result);
}

/** Resolves true (confirmed) or false (cancelled / Escape / backdrop). */
export const confirmDialog = (options) => open("confirm", options);

/** Resolves when dismissed. */
export const alertDialog = (options) => open("alert", options).then(() => undefined);
