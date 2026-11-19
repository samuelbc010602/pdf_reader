import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Info, Trash2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { subscribe, getCurrentDialog, closeDialog } from "./dialog";
import "./dialog.css";

const ICONS = {
  default: Info,
  warning: AlertTriangle,
  danger: Trash2,
};

// Renders the dialog opened with confirmDialog() / alertDialog().
export default function DialogHost() {
  const dialog = useSyncExternalStore(subscribe, getCurrentDialog);
  if (!dialog) return null;
  return createPortal(<Dialog key={dialog.id} dialog={dialog} />, document.body);
}

function Dialog({ dialog }) {
  const { t } = useI18n();
  const { id, kind, options } = dialog;
  const {
    title,
    message,
    rows,
    list,
    note,
    details,
    confirmLabel,
    cancelLabel,
    tone = "default",
  } = options;

  const isConfirm = kind === "confirm";
  const primaryRef = useRef(null);
  const Icon = ICONS[tone] ?? Info;

  const finish = (result) => closeDialog(id, result);

  // Focus the main button; give focus back to where it was afterwards.
  useEffect(() => {
    const previous = document.activeElement;
    primaryRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        finish(false);
      }
    };
    // Capture: runs before other Escape handlers (e.g. the modal underneath).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <div
      className="site-dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) finish(false);
      }}
    >
      <div
        className={`site-dialog site-dialog--${tone}`}
        role={isConfirm ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={`site-dialog-title-${id}`}
        aria-describedby={message ? `site-dialog-message-${id}` : undefined}
      >
        <div className="site-dialog__head">
          <span className="site-dialog__icon" aria-hidden="true">
            <Icon size={17} strokeWidth={2} />
          </span>
          <div className="site-dialog__heading">
            <h2 id={`site-dialog-title-${id}`}>{title}</h2>
            {message && (
              <p id={`site-dialog-message-${id}`} className="site-dialog__message">
                {message}
              </p>
            )}
          </div>
        </div>

        {rows?.length > 0 && (
          <dl className="site-dialog__rows">
            {rows.map(([label, value]) => (
              <div key={label} className="site-dialog__row">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {list?.items?.length > 0 && (
          <div className="site-dialog__list">
            <span className="site-dialog__list-label">{list.label}</span>
            <ol>
              {list.items.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ol>
          </div>
        )}

        {details?.text && (
          <details className="site-dialog__details">
            <summary>{details.label}</summary>
            <p>{details.text}</p>
          </details>
        )}

        {note && <p className="site-dialog__note">{note}</p>}

        <div className="site-dialog__actions">
          {isConfirm && (
            <button
              type="button"
              className="site-dialog__button site-dialog__button--secondary"
              onClick={() => finish(false)}
            >
              {cancelLabel || t("Cancel")}
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            className="site-dialog__button site-dialog__button--primary"
            onClick={() => finish(true)}
          >
            {confirmLabel || t(isConfirm ? "Confirm" : "OK")}
          </button>
        </div>
      </div>
    </div>
  );
}
