// Dashboard folders: the sidebar (All / Unfiled / user folders, with drag &
// drop) and the per-contract "Move to folder" menu.
import { useEffect, useRef, useState } from "react";
import {
  FaCheck,
  FaFolder,
  FaFolderOpen,
  FaFolderPlus,
  FaInbox,
  FaLayerGroup,
  FaPen,
  FaTrash,
} from "react-icons/fa";
import { useI18n } from "@/i18n";

// Drag data type for contract rows (see the draggable contract header).
export const CONTRACT_DRAG_TYPE = "application/x-contract-id";

export const ALL_FOLDERS = "all";
export const UNFILED = "unfiled";

// --------------------------------------------------
// Inline name input (new folder / rename)
// --------------------------------------------------

function FolderNameInput({ initial = "", placeholder, onSubmit, onCancel, busy }) {
  const { t } = useI18n();
  const [value, setValue] = useState(initial);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <form
      className="folder-name-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <input
        ref={inputRef}
        value={value}
        maxLength={80}
        disabled={busy}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
        onBlur={(event) => {
          // Leaving the field without a name (or unchanged) cancels.
          if (event.relatedTarget?.closest?.(".folder-name-form") === event.currentTarget.form) return;
          if (!value.trim() || value.trim() === initial) onCancel();
        }}
      />
      <button type="submit" disabled={busy || !value.trim()} title={t("Save")} aria-label={t("Save")}>
        <FaCheck />
      </button>
    </form>
  );
}

// --------------------------------------------------
// Sidebar
// --------------------------------------------------

/**
 * folders: [{ folder_id, name }]
 * counts:  { all, unfiled, [folder_id]: n }
 * selected: ALL_FOLDERS | UNFILED | folder_id
 */
export function FolderSidebar({
  folders,
  counts,
  waitingCounts,
  selected,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onDropContract,
}) {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(null); // folder_id
  const [busy, setBusy] = useState(false);
  const [dropTarget, setDropTarget] = useState(null);

  const run = async (action) => {
    setBusy(true);
    try {
      return await action();
    } finally {
      setBusy(false);
    }
  };

  const dropHandlers = (target) => ({
    onDragOver: (event) => {
      if (!event.dataTransfer.types.includes(CONTRACT_DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropTarget(target);
    },
    onDragLeave: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null);
    },
    onDrop: (event) => {
      event.preventDefault();
      setDropTarget(null);
      const id = Number(event.dataTransfer.getData(CONTRACT_DRAG_TYPE));
      if (id) onDropContract(id, target === UNFILED ? null : target);
    },
  });

  const item = ({ key, icon, label, count, waiting, droppable, actions }) => (
    <li
      key={key}
      className={[
        "folder-item",
        selected === key ? "is-selected" : "",
        dropTarget === key ? "is-drop-target" : "",
      ].join(" ")}
      {...(droppable ? dropHandlers(key) : {})}
    >
      <button
        type="button"
        className="folder-item__button"
        onClick={() => onSelect(key)}
        aria-current={selected === key ? "true" : undefined}
      >
        <span className="folder-item__icon" aria-hidden="true">{icon}</span>
        <span className="folder-item__label">{label}</span>
        {waiting > 0 && (
          <span
            className="folder-item__waiting"
            title={t("{n} awaiting signatures", { n: waiting })}
          >
            {waiting}
          </span>
        )}
        <span className="folder-item__count">{count}</span>
      </button>
      {actions}
    </li>
  );

  return (
    <aside className="folder-sidebar" aria-label={t("Folders")}>
      <div className="folder-sidebar__heading">
        <span>{t("Folders")}</span>
        <button
          type="button"
          className="folder-sidebar__add"
          onClick={() => setCreating(true)}
          title={t("New folder")}
          aria-label={t("New folder")}
        >
          <FaFolderPlus />
        </button>
      </div>

      <ul className="folder-list">
        {item({
          key: ALL_FOLDERS,
          icon: <FaLayerGroup />,
          label: t("All contracts"),
          count: counts.all,
          waiting: waitingCounts.all,
        })}
        {item({
          key: UNFILED,
          icon: <FaInbox />,
          label: t("Unfiled"),
          count: counts.unfiled,
          waiting: waitingCounts.unfiled,
          droppable: true,
        })}
      </ul>

      <ul className="folder-list folder-list--user">
        {folders.map((folder) =>
          renaming === folder.folder_id ? (
            <li key={folder.folder_id} className="folder-item is-editing">
              <FolderNameInput
                initial={folder.name}
                placeholder={t("Folder name")}
                busy={busy}
                onCancel={() => setRenaming(null)}
                onSubmit={async (name) => {
                  const ok = await run(() => onRename(folder, name));
                  if (ok) setRenaming(null);
                }}
              />
            </li>
          ) : (
            item({
              key: folder.folder_id,
              icon: selected === folder.folder_id ? <FaFolderOpen /> : <FaFolder />,
              label: folder.name,
              count: counts[folder.folder_id] ?? 0,
              waiting: waitingCounts[folder.folder_id] ?? 0,
              droppable: true,
              actions: (
                <span className="folder-item__actions">
                  <button
                    type="button"
                    title={t("Rename folder")}
                    aria-label={t("Rename folder {name}", { name: folder.name })}
                    onClick={() => setRenaming(folder.folder_id)}
                  >
                    <FaPen />
                  </button>
                  <button
                    type="button"
                    title={t("Delete folder")}
                    aria-label={t("Delete folder {name}", { name: folder.name })}
                    onClick={() => onDelete(folder)}
                  >
                    <FaTrash />
                  </button>
                </span>
              ),
            })
          )
        )}

        {creating && (
          <li className="folder-item is-editing">
            <FolderNameInput
              placeholder={t("Folder name")}
              busy={busy}
              onCancel={() => setCreating(false)}
              onSubmit={async (name) => {
                const folder = await run(() => onCreate(name));
                if (folder) {
                  setCreating(false);
                  onSelect(folder.folder_id);
                }
              }}
            />
          </li>
        )}
      </ul>

      {!creating && (
        <button
          type="button"
          className="folder-sidebar__new"
          onClick={() => setCreating(true)}
        >
          <FaFolderPlus /> {t("New folder")}
        </button>
      )}

      <p className="folder-sidebar__hint">
        {folders.length
          ? t("Drag a contract onto a folder to move it.")
          : t("Create folders to group contracts, e.g. by client or project.")}
      </p>
    </aside>
  );
}

// --------------------------------------------------
// "Move to folder" menu on a contract
// --------------------------------------------------

export function MoveToFolderMenu({ contract, folders, open, onOpenChange, onMove, onCreate }) {
  const { t } = useI18n();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  const current = folders.find((folder) => folder.folder_id === contract.folder_id);

  const close = () => {
    setCreating(false);
    onOpenChange(false);
  };

  // Close when clicking outside.
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (!rootRef.current?.contains(event.target)) close();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  });

  const choose = (folderId) => {
    close();
    if (folderId !== (contract.folder_id ?? null)) onMove(contract.contract_id, folderId);
  };

  return (
    <div className="folder-menu" ref={rootRef}>
      <button
        type="button"
        className={`btn-icon-text folder-menu__toggle ${current ? "has-folder" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={current ? t("In folder {name}. Click to move.", { name: current.name }) : t("Move to folder")}
        onClick={() => (open ? close() : onOpenChange(true))}
      >
        <FaFolder />
        <span className="folder-menu__current">{current ? current.name : t("Move to folder")}</span>
      </button>

      {open && (
        <div className="folder-menu__list" role="menu">
          <div className="folder-menu__title">{t("Move to folder")}</div>

          {folders.map((folder) => (
            <button
              key={folder.folder_id}
              type="button"
              role="menuitemradio"
              aria-checked={folder.folder_id === contract.folder_id}
              onClick={() => choose(folder.folder_id)}
            >
              <FaFolder /> <span>{folder.name}</span>
              {folder.folder_id === contract.folder_id && <FaCheck className="folder-menu__check" />}
            </button>
          ))}

          <button
            type="button"
            role="menuitemradio"
            aria-checked={contract.folder_id == null}
            onClick={() => choose(null)}
          >
            <FaInbox /> <span>{t("Unfiled")}</span>
            {contract.folder_id == null && <FaCheck className="folder-menu__check" />}
          </button>

          <div className="folder-menu__divider" />

          {creating ? (
            <FolderNameInput
              placeholder={t("New folder name")}
              busy={busy}
              onCancel={() => setCreating(false)}
              onSubmit={async (name) => {
                setBusy(true);
                try {
                  const folder = await onCreate(name);
                  if (folder) choose(folder.folder_id);
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : (
            <button type="button" role="menuitem" onClick={() => setCreating(true)}>
              <FaFolderPlus /> <span>{t("New folder…")}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
