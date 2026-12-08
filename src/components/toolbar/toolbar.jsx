import { Fragment, useState, useContext, useRef, useEffect, lazy, Suspense } from "react";
import "./toolbar.css";
import OpenFile from "./fileDropDown/openFile";
import Wordmark from "../Wordmark";
import { DocFileContext, DocActionsContext, AuthContext, NavigationContext } from "@/contexts";
import {
  FolderOpen,
  Download,
  Printer,
  FilePlus,
  Save,
  PanelLeft,
  ZoomIn,
  ZoomOut,
  MoveHorizontal,
  Shrink,
  Hand,
  MousePointer2,
  Search,
  MessageSquare,
  SlidersHorizontal,
  LayoutTemplate,
  Check,
  MoreHorizontal,
} from "lucide-react";
import useToolbarOverflow from "./useToolbarOverflow";
import MakeSignature from './signatureDropDown/makeSignature'
import GuideButton from "../guide/GuideTour";
import { TOOLS, TOOL_GROUPS } from "./tools/toolDefinitions";
import { preloadEditor } from "@/components/document/pdf_editors/loaders";

// Dialogs load on first use.
const ToolDialog = lazy(() => import("./tools/ToolDialog"));
const TemplateGallery = lazy(() => import("./templates/TemplateGallery"));
import { useI18n } from "@/i18n";


export default function Toolbar() {
  const { uploadedFile, newPdf } = useContext(DocFileContext);
  // Commands are bumped with functional updates, so the toolbar never has to
  // read (and re-render for) the counters themselves.
  const {
    setUploadedFile,
    setFileName,
    setFileType,
    setNewPdf,
    setToExport,
    setToPrint,
    setToFullscreen,
    setToProtect,
    setToCapture,
  } = useContext(DocActionsContext);

  const triggerPdfEditor = (action) => {
    window.dispatchEvent(
      new Event(`pdf-editor:${action}`)
    );
  };

  const {user,setUser} = useContext(AuthContext);
  const { t } = useI18n();
  const {
    activePage,
    navigateTo,
    showLogin
  } = useContext(NavigationContext);

  const [active, setActive] = useState(null);
  const [activeTool, setActiveTool] = useState(null);
  const [showTemplates, setShowTemplates] = useState(false);

  // State reported by the EmbedPDF viewer (pdfViewer.jsx).
  // null = viewer not mounted, otherwise { [commandId]: isActive }.
  const [viewerState, setViewerState] = useState(null);

  useEffect(() => {
    const onState = (event) => setViewerState(event.detail);
    window.addEventListener("pdf-viewer:state", onState);
    return () => window.removeEventListener("pdf-viewer:state", onState);
  }, []);

  const runViewerCommand = (commandId) => {
    window.dispatchEvent(
      new CustomEvent("pdf-viewer:command", { detail: commandId })
    );
  };

  const viewerOpen = viewerState !== null && !newPdf;
  const [showSignaturePopup, setShowSignaturePopup] = useState(false);
  const dropdownRef = useRef(null);
  
  // Close the open dropdown on any click outside it (including the rest of
  // the toolbar and the PDF viewer), when the window loses focus (clicks
  // inside an iframe) and on Escape.
  useEffect(() => {
    if (!active) return undefined;

    const close = () => setActive(null);

    const handlePointerDown = (event) => {
      if (showLogin) return;

      const target = event.target;
      // The guide tour points at the open menu; let its popup be clicked.
      if (target.closest?.(".guide-popup")) return;

      const item = target.closest?.(".toolbar_item");
      const insideOpenDropdown = item && item.querySelector(".dropdown-menu");

      if (!insideOpenDropdown) close();
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") close();
    };

    // Capture phase: viewers/editors that stop propagation still close it.
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", close);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", close);
    };
  }, [active, showLogin]);

  // Picking an item also closes the menu.
  function DropdownItem({ icon: Icon, children, onClick, onIntent }) {
    return (
      <button
        className="dropdown-item"
        onPointerEnter={onIntent}
        onFocus={onIntent}
        onClick={(event) => {
          setActive(null);
          onClick?.(event);
        }}
      >
        <Icon size={17} strokeWidth={1.8} />
        <span>{children}</span>
      </button>
    );
  }
  
  function getDropdown(tab) {
    switch (tab) {
      case "files":
        return (
          <div className="dropdown-menu">

            {!newPdf && (
              <DropdownItem
                icon={FilePlus}
                onIntent={preloadEditor}
                onClick={() => window.dispatchEvent(new Event("document:request-new"))}
              >
                {t("New")}
              </DropdownItem>
            )}

            {newPdf && (
              <>
                <DropdownItem
                  icon={FilePlus}
                  onIntent={preloadEditor}
                  onClick={() => window.dispatchEvent(new Event("document:request-new"))}
                >
                  {t("New")}
                </DropdownItem>

                <DropdownItem
                  icon={FolderOpen}
                  onClick={() => triggerPdfEditor("open-template")}
                >
                  {t("Open template")}
                </DropdownItem>

                <DropdownItem
                  icon={Save}
                  onClick={() => triggerPdfEditor("save-template")}
                >
                  {t("Save template")}
                </DropdownItem>

                <DropdownItem
                  icon={Download}
                  onClick={() => triggerPdfEditor("export")}
                >
                  {t("Download PDF")}
                </DropdownItem>
              </>
            )}

            <DropdownItem
              icon={FolderOpen}
              onClick={() =>
                OpenFile({
                  setUploadedFile,
                  setFileName,
                  setFileType,
                  setNewPdf
                })
              }
            >
              {t("Open")}
            </DropdownItem>

            {!newPdf && uploadedFile && (
              <>
                <DropdownItem
                  icon={Download}
                  onClick={() => setToExport((n) => n + 1)}
                >
                  {t("Download")}
                </DropdownItem>

                <DropdownItem
                  icon={Printer}
                  onClick={() => setToPrint((n) => n + 1)}
                >
                  {t("Print")}
                </DropdownItem>
              </>
            )}

          </div>
        );

  
      case "tools":
        return (
          <div className="dropdown-menu">
            {TOOL_GROUPS.map((group) => (
              <div key={group}>
                <div className="dropdown-group-label">{t(group)}</div>
                {TOOLS.filter((tool) => tool.group === group).map((tool) => (
                  <DropdownItem
                    key={tool.id}
                    icon={tool.icon}
                    onClick={() => {
                      setActive(null);
                      setActiveTool(tool);
                    }}
                  >
                    {tool.label}
                  </DropdownItem>
                ))}
              </div>
            ))}
          </div>
        );
      default:
        return null;
    }
  }
  
  // --------------------------------------------------
  // Buttons that move into "More" when the toolbar is too narrow
  // (small windows, longer translations). Higher priority = hidden last.
  // --------------------------------------------------

  const documentActions = uploadedFile && !newPdf;

  const collapsibleItems = [
    {
      key: "templates",
      priority: 50,
      guide: "templates",
      icon: LayoutTemplate,
      label: t("Templates"),
      isActive: showTemplates,
      onClick: () => {
        setActive(null);
        setShowTemplates(true);
      },
    },
    ...(documentActions
      ? [
          { key: "protect", priority: 30, label: t("Protect"), onClick: () => setToProtect((n) => n + 1) },
          { key: "capture", priority: 20, label: t("Capture"), onClick: () => setToCapture((n) => n + 1) },
          { key: "fullscreen", priority: 10, label: t("Fullscreen"), onClick: () => setToFullscreen((n) => n + 1) },
        ]
      : []),
    {
      key: "dashboard",
      priority: 90,
      guide: "dashboard",
      label: t("Dashboard"),
      isActive: activePage === "dashboard",
      onClick: () => navigateTo("dashboard", { requiresAuth: true }),
    },
    // Viewer modes: View stays longest, Redact goes first.
    ...(viewerOpen
      ? VIEWER_MODES.map(({ id, label }, index) => ({
          key: id,
          priority: 80 - index * 5,
          guide: id,
          label: t(label),
          isActive: Boolean(viewerState?.[id]),
          onClick: () => runViewerCommand(id),
        }))
      : []),
  ];

  const toolbarRef = useRef(null);
  const measureRef = useRef(null);
  const { hidden: hiddenKeys, compact } = useToolbarOverflow(toolbarRef, measureRef, collapsibleItems);
  const hiddenItems = collapsibleItems.filter((item) => hiddenKeys.has(item.key));
  const itemByKey = Object.fromEntries(collapsibleItems.map((item) => [item.key, item]));

  const setBoxRef = (element) => {
    dropdownRef.current = element;
    toolbarRef.current = element;
  };

  const itemButton = (item, extra = {}) => (
    <button
      data-guide={item.guide}
      className={`toolbar_button ${item.icon ? "toolbar_button--icon" : ""} ${item.isActive ? "active" : ""}`}
      onClick={item.onClick}
      {...extra}
    >
      {item.icon && <item.icon size={16} strokeWidth={1.9} />}
      {item.label}
    </button>
  );

  // A collapsible button in its normal place (nothing when it is in "More").
  const renderItem = (key) => {
    const item = itemByKey[key];
    if (!item || hiddenKeys.has(key)) return null;
    return (
      <div className="toolbar_item" data-collapse-key={key}>
        {itemButton(item)}
      </div>
    );
  };

  return (
    <>
      <div className={`toolbar_box ${compact ? "toolbar_box--compact" : ""}`} ref={setBoxRef}>
        <button
          type="button"
          className="logo"
          onClick={() => window.dispatchEvent(new Event("document:request-landing"))}
          title={t("Back to the front page")}
        >
          <Wordmark />
        </button>
  
        <div className="toolbar_item">
          <button
            data-guide="files"
            className={`toolbar_button ${active === "files" ? "active" : ""}`}
            onClick={() => setActive(active === "files" ? null : "files")}
          >
            {t("Files")}
          </button>
          {active === "files" && getDropdown("files")}
        </div>
  
        {(uploadedFile || newPdf) && (
          <div className="toolbar_item" data-guide="sign">
             <MakeSignature
            setUploadedFile={setUploadedFile}
            setFileName={setFileName}
            setFileType={setFileType}
            uploadedFile={uploadedFile}
            />
          </div>
        )}
  
        <div className="toolbar_item">
          <button
            data-guide="tools"
            className={`toolbar_button ${active === "tools" ? "active" : ""}`}
            onClick={() => setActive(active === "tools" ? null : "tools")}
          >
            {t("Tools")}
          </button>
          {active === "tools" && getDropdown("tools")}
        </div>

        {renderItem("templates")}
        {renderItem("protect")}
        {renderItem("capture")}
        {renderItem("fullscreen")}
        {renderItem("dashboard")}

      {viewerOpen && (
        <>
          <div className="toolbar_divider" />

          {VIEWER_MODES.map(({ id }) => (
            <Fragment key={id}>{renderItem(id)}</Fragment>
          ))}

          {/* No second divider when every mode tab is in "More" */}
          {VIEWER_MODES.some(({ id }) => !hiddenKeys.has(id)) && (
            <div className="toolbar_divider" />
          )}

          {/* Zoom, navigation and panels in one dropdown */}
          <div className="toolbar_item">
            <button
              data-guide="viewer-controls"
              title={t("Zoom & panels")}
              className={`toolbar_button toolbar_button--icon ${active === "viewer" ? "active" : ""}`}
              aria-haspopup="menu"
              aria-expanded={active === "viewer"}
              onClick={() => setActive(active === "viewer" ? null : "viewer")}
            >
              <SlidersHorizontal size={16} strokeWidth={1.9} />
              <span className="toolbar_label" data-compact-label="zoom">{t("Zoom & panels")}</span>
            </button>

            {active === "viewer" && (
              // Stays open while zooming so the buttons can be clicked
              // repeatedly; closes on a click outside / Escape.
              <div className="dropdown-menu dropdown-menu--right" role="menu">
                {VIEWER_CONTROL_GROUPS.map(({ group, items }) => (
                  <div key={group}>
                    <div className="dropdown-group-label">{t(group)}</div>
                    {items.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        role="menuitem"
                        className={`dropdown-item ${viewerState?.[id] ? "dropdown-item--active" : ""}`}
                        onClick={() => runViewerCommand(id)}
                      >
                        <Icon size={17} strokeWidth={1.8} />
                        <span>{t(label)}</span>
                        {viewerState?.[id] && <Check size={15} className="dropdown-item__check" />}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Buttons that did not fit (see useToolbarOverflow) */}
      {hiddenItems.length > 0 && (
        <div
          className="toolbar_item"
          data-overflow-more=""
          // The guide falls back to this button for steps whose button is in here.
          data-guide-more={hiddenItems.map((item) => item.guide).filter(Boolean).join(" ")}
        >
          <button
            className={`toolbar_button toolbar_button--icon ${active === "more" ? "active" : ""} ${hiddenItems.some((item) => item.isActive) ? "toolbar_button--has-active" : ""}`}
            aria-haspopup="menu"
            aria-expanded={active === "more"}
            title={t("More")}
            onClick={() => setActive(active === "more" ? null : "more")}
          >
            <MoreHorizontal size={17} strokeWidth={1.9} />
            <span className="toolbar_label">{t("More")}</span>
          </button>

          {active === "more" && (
            <div className="dropdown-menu dropdown-menu--right" role="menu">
              {hiddenItems.map((item) => (
                <button
                  key={item.key}
                  role="menuitem"
                  data-guide={item.guide}
                  className={`dropdown-item ${item.isActive ? "dropdown-item--active" : ""}`}
                  onClick={() => {
                    setActive(null);
                    item.onClick();
                  }}
                >
                  {item.icon && <item.icon size={17} strokeWidth={1.8} />}
                  <span>{item.label}</span>
                  {item.isActive && <Check size={15} className="dropdown-item__check" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Hidden copies of the collapsible buttons, only for measuring. */}
      <div className="toolbar_measure" ref={measureRef} aria-hidden="true" inert>
        {collapsibleItems.map((item) => (
          <span key={item.key} data-measure-key={item.key} className="toolbar_item">
            {itemButton(item, { tabIndex: -1, "data-guide": undefined, onClick: undefined })}
          </span>
        ))}
        <span data-measure-key="__more" className="toolbar_item">
          <button className="toolbar_button toolbar_button--icon" tabIndex={-1}>
            <MoreHorizontal size={17} strokeWidth={1.9} />
            {t("More")}
          </button>
        </span>
        {/* Labels that compact mode hides (full width, for the decision) */}
        {[
          ["zoom", t("Zoom & panels")],
          ["more", t("More")],
          ["profile", t("Profile")],
        ].map(([key, text]) => (
          <span key={key} data-measure-label={key} className="toolbar_button toolbar_measure_label">
            {text}
          </span>
        ))}
      </div>

      {/* Guide + profile: always together at the right end */}
      <div className="toolbar_right">
      <GuideButton
        mode={viewerOpen ? "viewer" : newPdf ? "editor" : "start"}
      />

      <div className="toolbar_item toolbar_profile">
        {user ? (
          <button
            data-guide="profile"
            className={`toolbar_button ${activePage === "profile" ? "active" : ""}`}
            onClick={() => navigateTo("profile", { requiresAuth: true })}
            title={t("Profile and settings")}
          >
            <span className="toolbar_avatar">
              {(user.name || user.mail || "?")
                .split(" ")
                .filter(Boolean)
                .map((part) => part[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <span className="toolbar_label" data-compact-label="profile">{t("Profile")}</span>
          </button>
        ) : (
          <button
            className="toolbar_button"
            onClick={() => window.dispatchEvent(new CustomEvent("open-login"))}
          >
            {t("Log in")}
          </button>
        )}
      </div>
      </div>

      </div>

      <Suspense fallback={null}>
        {showTemplates && (
          <TemplateGallery onClose={() => setShowTemplates(false)} />
        )}

        {activeTool && (
          <ToolDialog
            key={activeTool.id}
            tool={activeTool}
            onClose={() => setActiveTool(null)}
          />
        )}
      </Suspense>
    </>
  );

}

// EmbedPDF modes shown as tabs while the viewer is open.
const VIEWER_MODES = [
  { id: "mode:view", label: "View" },
  { id: "mode:annotate", label: "Annotate" },
  { id: "mode:shapes", label: "Shapes" },
  { id: "mode:insert", label: "Insert" },
  { id: "mode:form", label: "Form" },
  { id: "mode:redact", label: "Redact" },
];

// Other controls from EmbedPDF's (now hidden) top toolbar, grouped in the
// "Zoom & panels" dropdown.
const VIEWER_CONTROL_GROUPS = [
  {
    group: "Zoom",
    items: [
      { id: "zoom:in", label: "Zoom in", icon: ZoomIn },
      { id: "zoom:out", label: "Zoom out", icon: ZoomOut },
      { id: "zoom:fit-width", label: "Fit width", icon: MoveHorizontal },
      { id: "zoom:fit-page", label: "Fit page", icon: Shrink },
    ],
  },
  {
    group: "Navigate",
    items: [
      { id: "pointer:toggle", label: "Select", icon: MousePointer2 },
      { id: "pan:toggle", label: "Pan", icon: Hand },
    ],
  },
  {
    group: "Panels",
    items: [
      { id: "panel:toggle-sidebar", label: "Thumbnails / sidebar", icon: PanelLeft },
      { id: "panel:toggle-search", label: "Search", icon: Search },
      { id: "panel:toggle-comment", label: "Comments", icon: MessageSquare },
    ],
  },
];
