
import {
  AuthContext,
  NavigationContext,
} from "@/contexts";

import { apiFetch } from "@/api";
import { confirmDialog } from "@/components/dialog/dialog";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  FaTimes,
  FaFileAlt,
  FaClock,
  FaCheckCircle,
  FaFilter,
  FaChevronDown,
  FaChevronUp,
  FaEye,
  FaDownload,
  FaSearch,
  FaExclamationCircle,
  FaEnvelope,
  FaRedo,
  FaCheck,
  FaHourglassHalf,
} from "react-icons/fa";

import {
  FolderSidebar,
  MoveToFolderMenu,
  CONTRACT_DRAG_TYPE,
  ALL_FOLDERS,
  UNFILED,
} from "./folders";
import "./dashboard.css";
import { t as translateNow, getLocale, useI18n } from "@/i18n";

// --------------------------------------------------
// Helpers
// --------------------------------------------------

const getSafeFilename = (value) => {
  return String(value || "contract")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .replace(/\s+/g, "_");
};

const parseSignitsIds = (pastContracts, currentSignitsId) => {
  let values = [];

  if (Array.isArray(pastContracts)) {
    values = pastContracts;
  } else if (
    typeof pastContracts === "string" &&
    pastContracts.trim() !== ""
  ) {
    const raw = pastContracts.trim();

    if (raw.startsWith("{") && raw.endsWith("}")) {
      const contents = raw.slice(1, -1).trim();
      values = contents ? contents.split(",") : [];
    } else {
      try {
        const parsed = JSON.parse(raw);
        values = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        values = raw.split(",");
      }
    }
  } else if (pastContracts != null) {
    values = [pastContracts];
  }

  const ids = values
    .map((value) => {
      const id =
        typeof value === "object" && value !== null
          ? value.signits_contract_id ?? value.id
          : value;

      if (id == null || String(id).trim() === "") {
        return null;
      }

      const parsed = Number(String(id).trim());

      return Number.isInteger(parsed) ? parsed : null;
    })
    .filter((id) => id !== null);

  if (
    currentSignitsId != null &&
    String(currentSignitsId).trim() !== ""
  ) {
    const currentId = Number(currentSignitsId);

    if (Number.isInteger(currentId)) {
      ids.push(currentId);
    }
  }

  return ids;
};

const getOrderedSigners = (contract) => {
  const signers = Array.isArray(contract.signers)
    ? contract.signers
    : [];

  const signitsIds = parseSignitsIds(
    contract.past_contracts,
    contract.signits_contract_id
  );

  return [...signers]
    .sort((a, b) => {
      const positionA = Number(a.position);
      const positionB = Number(b.position);

      if (!Number.isFinite(positionA)) return 1;
      if (!Number.isFinite(positionB)) return -1;

      return positionA - positionB;
    })
    .map((signer, index) => ({
      ...signer,
      version_id: signitsIds[index] ?? null,
    }));
};

// Final PDFs exist once the contract is completed or (per-signer
// contracts) at least one signer has signed.
const hasSignedPdf = (contract, usesSignerHistory) => {
  if (["completed", "signed"].includes(normalizeStatus(contract.status))) {
    return true;
  }
  return (
    usesSignerHistory &&
    (contract.signers ?? []).some((signer) =>
      ["completed", "signed"].includes(normalizeStatus(signer.status))
    )
  );
};

const formatDate = (date) => {
  if (!date) return "—";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) return "—";

  return parsedDate.toLocaleDateString(getLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const formatDateTime = (date) => {
  if (!date) return null;

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) return null;

  return parsedDate.toLocaleString(getLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const normalizeStatus = (status) => {
  const normalized = String(status || "unknown").toLowerCase();

  return normalized === "signed" ? "completed" : normalized;
};

// English labels for statuses / signing methods (translated by t()).
const STATUS_LABELS = {
  queued: "Queued",
  pending: "Pending",
  in_progress: "In progress",
  sending_mail: "Sending email",
  awaiting_email: "Awaiting signature",
  awaiting_user_confirmation: "Awaiting confirmation",
  submitting_eid: "Submitting to MitID",
  awaiting_eid_approval: "Awaiting MitID",
  resending: "Resending",
  completed: "Completed",
  declined: "Declined",
  failed: "Failed",
  cancelled: "Cancelled",
  unknown: "Unknown",
  eid: "eID",
  mail: "Email",
};

const formatStatus = (status) => {
  const normalized = normalizeStatus(status);
  const label =
    STATUS_LABELS[normalized] ??
    normalized.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());

  return translateNow(label);
};

const getStatusClass = (status) => {
  return normalizeStatus(status).replaceAll("_", "-");
};

// How far each status has come in the email -> MitID flow (index of the last
// finished step). Used when a timestamp is missing (older signer rows).
const STATUS_STAGE = {
  queued: -1,
  sending_mail: -1,
  awaiting_email: 0,
  awaiting_user_confirmation: 1,
  submitting_eid: 1,
  awaiting_eid_approval: 2,
  declined: 2,
  completed: 3,
};

// The four signing steps of a signer, each with state
// done | current | pending | failed and a display time.
const getSignerSteps = (signer) => {
  const status = normalizeStatus(signer.status);
  const declined = status === "declined";
  const stage = STATUS_STAGE[status];

  const steps = [
    {
      key: "mail",
      label: translateNow("Link sent"),
      time: signer.mail_sent_at,
      count: signer.mail_sent_count,
    },
    {
      key: "reply",
      label: translateNow("Document signed"),
      time: signer.email_received_at,
    },
    {
      key: "eid",
      label: translateNow("MitID request sent"),
      time: signer.eid_sent_at,
      count: signer.eid_sent_count,
    },
    {
      key: "signed",
      label: translateNow(declined ? "Declined MitID" : "Signed with MitID"),
      time: declined ? signer.declined_at : signer.signed_at,
    },
  ];

  let currentAssigned = ["queued", "resending", "failed"].includes(status);

  return steps.map((step, index) => {
    let state;

    if (declined && index === 3) {
      state = "failed";
    } else if (step.time || (stage !== undefined && index <= stage)) {
      state = "done";
    } else if (!currentAssigned && !declined) {
      state = "current";
      currentAssigned = true;
    } else {
      state = "pending";
    }

    const timeText =
      formatDateTime(step.time) ||
      (state === "done"
        ? translateNow("Done")
        : state === "current"
          ? translateNow("Waiting…")
          : "—");

    return { ...step, state, timeText };
  });
};

// Quick "who has signed?" state of a signer.
const SIGNED_STATES = ["completed"];
const STOPPED_STATES = ["declined", "failed", "cancelled"];

const signerState = (signer) => {
  const status = normalizeStatus(signer.status);
  if (SIGNED_STATES.includes(status)) return "signed";
  if (STOPPED_STATES.includes(status)) return "stopped";
  if (status === "awaiting_user_confirmation") return "action";
  return "waiting";
};

const isContractOpen = (contract) =>
  !["completed", "failed", "declined", "cancelled"].includes(normalizeStatus(contract.status));

// Dashboard refresh interval while a contract is being signed / otherwise.
const DASHBOARD_POLL_ACTIVE_MS = 4000;
const DASHBOARD_POLL_IDLE_MS = 30000;

// Progress bar + one chip per signer, shown on every contract row so the
// user can see at a glance who has (not) signed without opening it.
function SignerSummary({ contract, onOpenHistory }) {
  const signers = getOrderedSigners(contract);
  if (!signers.length) return null;

  const signed = signers.filter((signer) => signerState(signer) === "signed").length;
  const percent = Math.round((signed / signers.length) * 100);

  const icon = {
    signed: <FaCheck />,
    stopped: <FaTimes />,
    action: <FaExclamationCircle />,
    waiting: <FaHourglassHalf />,
  };

  return (
    <div className="signer-summary">
      <div className="signer-summary__progress">
        <span className="signer-summary__count">
          {translateNow("{signed} of {total} signed", { signed, total: signers.length })}
        </span>
        <span
          className="signer-summary__bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={signers.length}
          aria-valuenow={signed}
          aria-label={translateNow("Signatures collected")}
        >
          <span style={{ width: `${percent}%` }} />
        </span>
      </div>

      <ul className="signer-chips">
        {signers.map((signer, index) => {
          const state = signerState(signer);
          const when =
            state === "signed"
              ? formatDateTime(signer.signed_at)
              : state === "stopped"
                ? formatDateTime(signer.declined_at)
                : null;
          const tooltip = [
            `${signer.name || translateNow("Unknown signer")} <${signer.mail || "—"}>`,
            formatStatus(signer.status) + (when ? ` · ${when}` : ""),
          ].join("\n");

          const content = (
            <>
              <span className="signer-chip__icon" aria-hidden="true">{icon[state]}</span>
              <span className="signer-chip__name">{signer.name || signer.mail}</span>
              <span className="sr-only">: {formatStatus(signer.status)}</span>
            </>
          );

          return (
            <li key={signer.signer_id ?? index}>
              {onOpenHistory ? (
                <button
                  type="button"
                  className={`signer-chip signer-chip--${state}`}
                  title={tooltip}
                  onClick={onOpenHistory}
                >
                  {content}
                </button>
              ) : (
                <span className={`signer-chip signer-chip--${state}`} title={tooltip}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Selected folder, remembered per browser (a convenience only).
const FOLDER_KEY = "dashboard-folder-v1";

const loadSelectedFolder = () => {
  try {
    const raw = window.localStorage.getItem(FOLDER_KEY);
    if (!raw || raw === ALL_FOLDERS) return ALL_FOLDERS;
    if (raw === UNFILED) return UNFILED;
    const id = Number(raw);
    return Number.isInteger(id) ? id : ALL_FOLDERS;
  } catch {
    return ALL_FOLDERS;
  }
};

const saveSelectedFolder = (value) => {
  try {
    window.localStorage.setItem(FOLDER_KEY, String(value));
  } catch {
    // Storage unavailable: just don't remember.
  }
};

// --------------------------------------------------
// Dashboard
// --------------------------------------------------

// guestToken: render a single contract for a sender without an account
// (opened from the mailed /contract-access/<token> link). All requests then
// go to /api/contract-access/<token>/... which only exposes that contract.
export default function Dashboard({ onCancel, guestToken = null }) {
  const { t, setLanguage } = useI18n();
  const { user } = useContext(AuthContext) ?? {};
  const { activePage, navigateTo } = useContext(NavigationContext) ?? {};

  const isGuest = Boolean(guestToken);
  const apiBase = isGuest
    ? `/api/contract-access/${encodeURIComponent(guestToken)}`
    : "/api/dashboard";

  const [contracts, setContracts] = useState([]);

  // Folders (logged-in users only).
  const [folders, setFolders] = useState([]);
  const [selectedFolder, setSelectedFolderState] = useState(loadSelectedFolder);
  const [folderMenu, setFolderMenu] = useState(null); // contract_id with open "Move" menu

  const setSelectedFolder = useCallback((value) => {
    setSelectedFolderState(value);
    saveSelectedFolder(value);
  }, []);
  const [confirmationLoading, setConfirmationLoading] = useState(null);

  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    completed: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeFilter, setActiveFilter] = useState("all");

  // Search / filters
  const [searchQuery, setSearchQuery] = useState("");
  const [signerFilter, setSignerFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [expandedContract, setExpandedContract] = useState(null);

  // PDF loading state
  const [pdfLoading, setPdfLoading] = useState(null);

  // Resend state per "<signer_id>-<kind>": "sending" | "sent".
  const [resendState, setResendState] = useState({});

  // Bumped to re-fetch the contracts in the background (after a resend).
  const [reloadTick, setReloadTick] = useState(0);

  // Key of the open PDF menu ("contract-<id>" / "signer-<id>-<id>").
  const [pdfMenu, setPdfMenu] = useState(null);
  // Open the menu upwards when there is not enough room below the button.
  const [pdfMenuUp, setPdfMenuUp] = useState(false);

  // Close the PDF menu when clicking outside it.
  useEffect(() => {
    if (!pdfMenu) return undefined;

    const close = (event) => {
      if (!event.target.closest?.(".pdf-menu")) setPdfMenu(null);
    };

    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [pdfMenu]);

  const handleResend = async (contract, signer, kind) => {
    const key = `${signer.signer_id}-${kind}`;
    const status = normalizeStatus(signer.status);

    if (status === "declined") {
      const name = signer.name || t("The signer");
      const confirmed = await confirmDialog({
        tone: "warning",
        title: t("{name} declined MitID signing", { name }),
        message:
          kind === "mail"
            ? t("Send the signing email again? They will have to sign the PDF and reply before MitID.")
            : t("Create a new MitID request from the PDF they already signed by email?"),
        confirmLabel: kind === "mail" ? t("Restart with email") : t("New MitID request"),
      });

      if (!confirmed) return;
    }

    try {
      setError("");
      setResendState((current) => ({ ...current, [key]: "sending" }));

      await apiFetch(
        `${apiBase}/contracts/${encodeURIComponent(contract.contract_id)}/signers/${encodeURIComponent(signer.signer_id)}/resend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind }),
        }
      );

      setResendState((current) => ({ ...current, [key]: "sent" }));

      // Show "Resending" right away, then pick up the real status.
      setContracts((current) =>
        current.map((item) =>
          item.contract_id !== contract.contract_id
            ? item
            : {
                ...item,
                signers: item.signers.map((s) =>
                  s.signer_id === signer.signer_id
                    ? { ...s, status: "resending", can_resend_mail: false, can_resend_eid: false }
                    : s
                ),
              }
        )
      );
      window.setTimeout(() => setReloadTick((tick) => tick + 1), 4000);
      window.setTimeout(() => setReloadTick((tick) => tick + 1), 15000);
    } catch (err) {
      setResendState((current) => ({ ...current, [key]: null }));
      setError(t(err.message || "Could not resend."));
    }
  };

  // --------------------------------------------------
  // Fetch dashboard data
  // --------------------------------------------------

  useEffect(() => {
    if (!isGuest && (activePage !== "dashboard" || !user)) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchDashboard({ background = false } = {}) {
      try {
        // Background refreshes keep any message the user is reading.
        if (!background) {
          setLoading(true);
          setError("");
        }

        const [data, folderData] = await Promise.all([
          apiFetch(`${apiBase}/contracts`),
          // Folders are optional: the contracts still show if this fails.
          isGuest
            ? Promise.resolve(null)
            : apiFetch("/api/dashboard/folders").catch((err) => {
                console.error("Could not load folders:", err);
                return null;
              }),
        ]);

        if (cancelled) return;

        setContracts(data.contracts || []);
        if (folderData) setFolders(folderData.folders || []);

        // Guests only have one contract: keep it open, and show the page
        // in the contract's language (the one its mails were sent in).
        if (isGuest && data.contracts?.length) {
          setExpandedContract(data.contracts[0].contract_id);
          if (data.contracts[0].language) setLanguage(data.contracts[0].language);
        }
        
        setStats(
          data.stats || {
            total: 0,
            pending: 0,
            completed: 0,
          }
        );
      } catch (err) {
        console.error("Could not load dashboard:", err);

        // A failed background refresh is retried by the next poll.
        if (!cancelled && !background) {
          setError(
            isGuest
              ? t(err.message || "This contract link is invalid or has expired.")
              : t("Could not load your contracts. Please try again.")
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchDashboard({ background: reloadTick > 0 });

    return () => {
      cancelled = true;
    };
  }, [user, activePage, isGuest, apiBase, reloadTick, setLanguage]);

  // Live updates: poll often while a contract is still being signed, slowly
  // otherwise. Paused while the tab is hidden; refreshes right away when the
  // user comes back to the tab.
  const hasOpenContracts = contracts.some(isContractOpen);
  const dashboardVisible = isGuest || (activePage === "dashboard" && !!user);

  useEffect(() => {
    if (!dashboardVisible) return;

    const delay = hasOpenContracts ? DASHBOARD_POLL_ACTIVE_MS : DASHBOARD_POLL_IDLE_MS;
    const reload = () => {
      if (document.visibilityState === "visible") setReloadTick((tick) => tick + 1);
    };

    const interval = setInterval(reload, delay);
    document.addEventListener("visibilitychange", reload);
    window.addEventListener("focus", reload);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("focus", reload);
    };
  }, [dashboardVisible, hasOpenContracts]);

  // --------------------------------------------------
  // Folders
  // --------------------------------------------------

  const sortFolders = (list) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  // Returns the new folder, or null (the error is shown).
  const createFolder = async (name) => {
    try {
      setError("");
      const { folder } = await apiFetch("/api/dashboard/folders", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setFolders((current) => sortFolders([...current, folder]));
      return folder;
    } catch (err) {
      setError(t(err.message || "Could not create the folder."));
      return null;
    }
  };

  const renameFolder = async (folder, name) => {
    try {
      setError("");
      const { folder: updated } = await apiFetch(
        `/api/dashboard/folders/${encodeURIComponent(folder.folder_id)}`,
        { method: "PATCH", body: JSON.stringify({ name }) }
      );
      setFolders((current) =>
        sortFolders(current.map((item) => (item.folder_id === updated.folder_id ? updated : item)))
      );
      return true;
    } catch (err) {
      setError(t(err.message || "Could not rename the folder."));
      return false;
    }
  };

  const deleteFolder = async (folder) => {
    const count = contracts.filter((c) => c.folder_id === folder.folder_id).length;
    const confirmed = await confirmDialog({
      tone: "danger",
      title: t("Delete the folder “{name}”?", { name: folder.name }),
      message: count
        ? t("Its {n} contracts are kept and moved to Unfiled.", { n: count })
        : t("The folder is empty."),
      confirmLabel: t("Delete folder"),
    });
    if (!confirmed) return;

    try {
      setError("");
      await apiFetch(`/api/dashboard/folders/${encodeURIComponent(folder.folder_id)}`, {
        method: "DELETE",
      });
      setFolders((current) => current.filter((item) => item.folder_id !== folder.folder_id));
      setContracts((current) =>
        current.map((c) => (c.folder_id === folder.folder_id ? { ...c, folder_id: null } : c))
      );
      if (selectedFolder === folder.folder_id) setSelectedFolder(ALL_FOLDERS);
    } catch (err) {
      setError(t(err.message || "Could not delete the folder."));
    }
  };

  // Optimistic: the row moves right away and moves back if the request fails.
  const moveContract = async (contractId, folderId) => {
    const previous = contracts.find((c) => c.contract_id === contractId)?.folder_id ?? null;
    if (previous === folderId) return;

    const setFolderOf = (value) =>
      setContracts((current) =>
        current.map((c) => (c.contract_id === contractId ? { ...c, folder_id: value } : c))
      );

    setFolderOf(folderId);
    try {
      setError("");
      await apiFetch("/api/dashboard/contracts/move", {
        method: "POST",
        body: JSON.stringify({ contract_ids: [contractId], folder_id: folderId }),
      });
    } catch (err) {
      setFolderOf(previous);
      setError(t(err.message || "Could not move the contracts."));
    }
  };

  // --------------------------------------------------
  // Fetch and validate PDF
  // --------------------------------------------------

  // --------------------------------------------------
// Proceed with signing
// --------------------------------------------------


const handleConfirmContract = async (contract) => {
  const confirmed = await confirmDialog({
    tone: "warning",
    title: t("Continue signing?"),
    message: t("The LLM check stopped the signing of “{title}”. Approve to continue anyway.", {
      title: contract.title || t("Untitled contract"),
    }),
    confirmLabel: t("Confirm & proceed"),
  });

  if (!confirmed) return;

  const contractId = contract.contract_id;

  try {
    setConfirmationLoading(contractId);
    setError("");

    const response = await apiFetch(
      `${apiBase}/contracts/${encodeURIComponent(contractId)}/confirm`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    // Update the contract locally.
    setContracts((current) =>
      current.map((currentContract) =>
        currentContract.contract_id === contractId
          ? {
              ...currentContract,
              waitForConfirmation: response.waitForConfirmation,
            }
          : currentContract
      )
    );

  } catch (err) {
    console.error("Could not confirm contract:", err);

    setError(
      t(err.message || "Could not confirm contract signing.")
    );
  } finally {
    setConfirmationLoading(null);
  }
};

 
  const fetchPdf = async (url) => {
    const response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
    });

    if (!response.ok) {
      let message = t("Could not retrieve the PDF.");

      try {
        const body = await response.json();

        if (body?.error || body?.message) {
          message = t(body.error || body.message);
        }
      } catch {
        // Response was not JSON.
      }

      throw new Error(message);
    }

    const blob = await response.blob();

    const header = new Uint8Array(
      await blob.slice(0, 5).arrayBuffer()
    );

    const signature = String.fromCharCode(...header);

    if (signature !== "%PDF-") {
      throw new Error(t("The server did not return a valid PDF."));
    }

    return blob;
  };

  // --------------------------------------------------
  // Download PDF
  // --------------------------------------------------

  const downloadBlob = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 60000);
  };

  // --------------------------------------------------
  // PDF actions (contract and individual signer)
  // variant: "document", "proof" or "full" (document + signature proof)
  // --------------------------------------------------

  const contractPdfUrl = (contract, variant) =>
    `${apiBase}/contracts/${encodeURIComponent(
      contract.contract_id
    )}/pdf?variant=${variant}`;

  const signerPdfUrl = (contract, signer, variant) =>
    `${apiBase}/contracts/${encodeURIComponent(
      contract.contract_id
    )}/signers/${encodeURIComponent(signer.signer_id)}/pdf?variant=${variant}`;

  const PDF_VARIANT_SUFFIX = {
    document: "",
    proof: "_signeringsbevis",
    full: "_med_signeringsbevis",
  };

  // target: { url, filename, loadingKey }
  const handlePdfAction = async (action, { url, filename, loadingKey }) => {
    setPdfMenu(null);
    setError("");

    // Open the tab synchronously, otherwise popup blockers stop it.
    const popup = action === "view" ? window.open("", "_blank") : null;

    if (action === "view") {
      if (!popup) {
        setError(t("Please allow popups to view the PDF."));
        return;
      }

      popup.document.write(`
        <!DOCTYPE html>
        <html>
          <head><title>${t("Loading PDF...")}</title></head>
          <body style="margin:0;display:flex;justify-content:center;align-items:center;height:100vh;font-family:Arial,sans-serif;color:#334155;">
            ${t("Loading PDF...")}
          </body>
        </html>
      `);
    }

    try {
      setPdfLoading(loadingKey);

      const blob = await fetchPdf(url);

      if (action === "download") {
        downloadBlob(blob, filename);
        return;
      }

      const objectUrl = window.URL.createObjectURL(blob);

      popup.addEventListener(
        "beforeunload",
        () => window.URL.revokeObjectURL(objectUrl),
        { once: true }
      );

      popup.location.href = objectUrl;
    } catch (err) {
      console.error(`PDF ${action} failed:`, err);

      if (popup && !popup.closed) popup.close();

      setError(err.message || t("Could not retrieve the PDF."));
    } finally {
      setPdfLoading(null);
    }
  };

  const contractPdfTarget = (contract) => (variant) => ({
    url: contractPdfUrl(contract, variant),
    filename: `${getSafeFilename(contract.title)}${PDF_VARIANT_SUFFIX[variant]}.pdf`,
    loadingKey: `contract-${contract.contract_id}`,
  });

  const signerPdfTarget = (contract, signer) => (variant) => ({
    url: signerPdfUrl(contract, signer, variant),
    filename: `${[
      getSafeFilename(contract.title),
      `signer-${signer.position ?? signer.signer_id}`,
    ].join("_")}${PDF_VARIANT_SUFFIX[variant]}.pdf`,
    loadingKey: `signer-${contract.contract_id}-${signer.signer_id}`,
  });

  // One button that opens a menu: each PDF variant can be viewed or downloaded.
  const renderPdfMenu = ({ menuKey, label, loading, targetFor, scope }) => {
    const open = pdfMenu === menuKey;
    const options = [
      {
        variant: "document",
        title: t("Signed document"),
        hint: t("The signed PDF without proof pages"),
      },
      {
        variant: "proof",
        title: t("Signature proof"),
        hint:
          scope === "contract"
            ? t("Signature proof for all signers")
            : t("Signature proof for this signer"),
      },
      {
        variant: "full",
        title: t("Document + signature proof"),
        hint: t("The signed PDF followed by the proof pages"),
      },
    ];

    return (
      <div className="pdf-menu">
        <button
          className="btn-icon-text"
          type="button"
          disabled={loading}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={(event) => {
            if (open) {
              setPdfMenu(null);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            setPdfMenuUp(window.innerHeight - rect.bottom < 260 && rect.top > 260);
            setPdfMenu(menuKey);
          }}
        >
          <FaFileAlt />
          {loading ? t("Loading...") : label}
          <FaChevronDown />
        </button>

        {open && (
          <div
            className={`pdf-menu__list ${pdfMenuUp ? "pdf-menu__list--up" : ""}`}
            role="menu"
          >
            {options.map(({ variant, title, hint }) => (
              <div className="pdf-menu__row" key={variant}>
                <span className="pdf-menu__text">
                  <strong>{title}</strong>
                  <small>{hint}</small>
                </span>

                <span className="pdf-menu__buttons">
                  <button
                    type="button"
                    role="menuitem"
                    title={`${t("View")}: ${title}`}
                    onClick={() => handlePdfAction("view", targetFor(variant))}
                  >
                    <FaEye /> {t("View")}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    title={`${t("Download")}: ${title}`}
                    onClick={() => handlePdfAction("download", targetFor(variant))}
                  >
                    <FaDownload /> {t("Download")}
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // --------------------------------------------------
  // User information
  // --------------------------------------------------

  const name = user?.name || user?.username || t("User");
  const email = user?.mail || user?.email || t("No email available");

  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // --------------------------------------------------
  // Filter contracts
  // --------------------------------------------------

  // Distinct signers / methods for the filter dropdowns.
  const signerOptions = useMemo(() => {
    const byMail = new Map();
    contracts.forEach((contract) =>
      (contract.signers ?? []).forEach((signer) => {
        const mail = (signer.mail || signer.email || "").toLowerCase();
        if (mail && !byMail.has(mail)) byMail.set(mail, signer.name || mail);
      })
    );
    return [...byMail.entries()]
      .map(([mail, name]) => ({ mail, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [contracts]);

  const methodOptions = useMemo(
    () => [...new Set(contracts.map((c) => c.sign_method).filter(Boolean))].sort(),
    [contracts]
  );

  const needsAction = (contract) =>
    contract.waitForConfirmation === true ||
    (contract.signers ?? []).some(
      (signer) => normalizeStatus(signer.status) === "awaiting_user_confirmation"
    );

  const matchesStatus = (contract) => {
    const status = normalizeStatus(contract.status);
    if (activeFilter === "all") return true;
    if (activeFilter === "action") return needsAction(contract);
    if (activeFilter === "pending") {
      return !["completed", "signed", "failed", "declined", "cancelled"].includes(status);
    }
    if (activeFilter === "completed") return ["completed", "signed"].includes(status);
    if (activeFilter === "failed") return ["failed", "declined", "cancelled"].includes(status);
    return status === activeFilter;
  };

  const matchesSearch = (contract) => {
    const terms = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;

    const haystack = [
      contract.title,
      `#${contract.contract_id}`,
      String(contract.contract_id),
      contract.sign_method,
      formatStatus(contract.status),
      ...(contract.signers ?? []).flatMap((signer) => [
        signer.name,
        signer.mail || signer.email,
        formatStatus(signer.status),
      ]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    // Every word must match somewhere (title, signer name, email, ...).
    return terms.every((term) => haystack.includes(term));
  };

  const matchesSigner = (contract) =>
    signerFilter === "all" ||
    (contract.signers ?? []).some(
      (signer) => (signer.mail || signer.email || "").toLowerCase() === signerFilter
    );

  const matchesMethod = (contract) =>
    methodFilter === "all" || contract.sign_method === methodFilter;

  const sorters = {
    newest: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    oldest: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    title: (a, b) => (a.title || "").localeCompare(b.title || ""),
    status: (a, b) => normalizeStatus(a.status).localeCompare(normalizeStatus(b.status)),
  };

  // A remembered folder that no longer exists falls back to "All".
  const activeFolder =
    selectedFolder === ALL_FOLDERS ||
    selectedFolder === UNFILED ||
    folders.some((folder) => folder.folder_id === selectedFolder)
      ? selectedFolder
      : ALL_FOLDERS;

  const matchesFolder = (contract) =>
    isGuest ||
    activeFolder === ALL_FOLDERS ||
    (activeFolder === UNFILED
      ? contract.folder_id == null
      : contract.folder_id === activeFolder);

  const matchesFilters = (contract) =>
    matchesStatus(contract) &&
    matchesSearch(contract) &&
    matchesSigner(contract) &&
    matchesMethod(contract);

  const filteredContracts = contracts
    .filter((contract) => matchesFolder(contract) && matchesFilters(contract))
    .sort(sorters[sortOrder]);

  // Search results that are hidden because they are in another folder.
  const matchesElsewhere =
    activeFolder !== ALL_FOLDERS && searchQuery.trim()
      ? contracts.filter((contract) => !matchesFolder(contract) && matchesFilters(contract)).length
      : 0;

  // Contracts (and those still awaiting signatures) per folder.
  const { folderCounts, waitingCounts } = useMemo(() => {
    const total = { all: contracts.length, unfiled: 0 };
    const waiting = { all: 0, unfiled: 0 };
    contracts.forEach((contract) => {
      const key = contract.folder_id ?? UNFILED;
      total[key] = (total[key] ?? 0) + 1;
      if (isContractOpen(contract)) {
        waiting.all += 1;
        waiting[key] = (waiting[key] ?? 0) + 1;
      }
    });
    return { folderCounts: total, waitingCounts: waiting };
  }, [contracts]);

  const folderName = (id) => folders.find((folder) => folder.folder_id === id)?.name;

  const panelTitle =
    activeFolder === ALL_FOLDERS
      ? t("Your contracts")
      : activeFolder === UNFILED
        ? t("Unfiled")
        : folderName(activeFolder);

  const filtersActive =
    searchQuery.trim() !== "" ||
    signerFilter !== "all" ||
    methodFilter !== "all" ||
    activeFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setSignerFilter("all");
    setMethodFilter("all");
    setActiveFilter("all");
  };

  // --------------------------------------------------
  // Expand contract details
  // --------------------------------------------------

  const toggleExpand = (id) => {
    setExpandedContract((current) =>
      current === id ? null : id
    );
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  if (!user && !isGuest) return null;

  // Guest progress summary (one contract).
  const guestContract = isGuest ? contracts[0] : null;
  const guestSigners = guestContract ? getOrderedSigners(guestContract) : [];
  const guestSigned = guestSigners.filter((signer) =>
    ["completed", "signed"].includes(normalizeStatus(signer.status))
  ).length;
  const guestDone = ["completed", "signed"].includes(
    normalizeStatus(guestContract?.status)
  );
  const guestProgress = guestDone
    ? 100
    : guestSigners.length
      ? Math.round((guestSigned / guestSigners.length) * 100)
      : 0;

  return (
    <div className={`dashboard ${isGuest ? "dashboard--guest" : ""}`}>

      {isGuest ? (
        <header className="dashboard-header">
          <div>
            <h1>{guestContract?.title || t("Your contract")}</h1>
            {guestContract && (
              <p className="dashboard-guest-subtitle">
                {t("Sent {date}", { date: formatDate(guestContract.created_at) })} ·{" "}
                <span className={`status-badge ${getStatusClass(guestContract.status)}`}>
                  {formatStatus(guestContract.status)}
                </span>
              </p>
            )}
          </div>
        </header>
      ) : (
      <>
      {/* Top Bar */}
      <div className="dashboard-top-bar">
        <button
          className="dashboard-cancel"
          onClick={onCancel}
          type="button"
        >
          <FaTimes /> {t("Close")}
        </button>
      </div>

      {/* Compact Header */}
      <header className="dashboard-header">
        <div>
          <h1>{t("Dashboard")}</h1>
        </div>

        <button
          type="button"
          className="dashboard-user"
          onClick={() => navigateTo?.("profile", { requiresAuth: true })}
          title={t("Profile and settings")}
        >
          <div className="dashboard-avatar">{initials}</div>

          <div className="dashboard-user-details">
            <span className="dashboard-user-name">{name}</span>
            <span className="dashboard-user-email">{email}</span>
          </div>
        </button>
      </header>

      </>
      )}

      {/* Guest: how far the signing process is */}
      {isGuest && guestContract && (
        <section className="dashboard-panel guest-progress">
          <div className="guest-progress__top">
            <strong>{t("Signing progress")}</strong>
            <span>
              {guestDone
                ? t("All signatures collected")
                : guestSigners.length
                  ? t("{signed} of {total} signed", { signed: guestSigned, total: guestSigners.length })
                  : formatStatus(guestContract.status)}
            </span>
          </div>
          <div className="guest-progress__bar">
            <div style={{ width: `${guestProgress}%` }} />
          </div>
          {guestSigners.length > 0 && (
            <ol className="guest-progress__steps">
              {guestSigners.map((signer) => {
                const status = normalizeStatus(signer.status);
                const done = ["completed", "signed"].includes(status);
                return (
                  <li key={signer.signer_id} className={done ? "done" : ""}>
                    <span className="guest-progress__dot">{done ? "✓" : signer.position}</span>
                    <span>
                      <strong>
                        {signer.name}
                        {signer.role && <span className="signer-role-tag">{signer.role}</span>}
                      </strong>
                      <small>{formatStatus(signer.status)}</small>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="guest-progress__note">{t("This page refreshes automatically.")}</p>
        </section>
      )}

      {/* Main Content */}
      <div className={`dashboard-content ${isGuest ? "" : "dashboard-content--with-folders"}`}>
        {!isGuest && (
          <div className="dashboard-sidebar">
            {/* Quick overview */}
            <section className="dashboard-overview" aria-label={t("Overview")}>
              <div className="folder-sidebar__heading">{t("Overview")}</div>
              <ul>
                <li>
                  <span className="overview-icon overview-icon--total"><FaFileAlt /></span>
                  <span className="overview-label">{t("Total contracts")}</span>
                  <strong>{loading ? "—" : stats.total}</strong>
                </li>
                <li>
                  <span className="overview-icon overview-icon--pending"><FaClock /></span>
                  <span className="overview-label">{t("Awaiting signatures")}</span>
                  <strong>{loading ? "—" : stats.pending}</strong>
                </li>
                <li>
                  <span className="overview-icon overview-icon--done"><FaCheckCircle /></span>
                  <span className="overview-label">{t("Completed contracts")}</span>
                  <strong>{loading ? "—" : stats.completed}</strong>
                </li>
              </ul>
            </section>

            <FolderSidebar
              folders={folders}
              counts={folderCounts}
              waitingCounts={waitingCounts}
              selected={activeFolder}
              onSelect={setSelectedFolder}
              onCreate={createFolder}
              onRename={renameFolder}
              onDelete={deleteFolder}
              onDropContract={moveContract}
            />
          </div>
        )}

        <section className="dashboard-panel contracts-panel">

          {/* Panel Header */}
          {!isGuest && (
          <div className="panel-header">
            <div>
              <h2>{panelTitle}</h2>
              <p>
                {activeFolder === ALL_FOLDERS
                  ? t("Find a contract and see at a glance who has signed.")
                  : t("{n} contracts in this folder", { n: folderCounts[activeFolder === UNFILED ? "unfiled" : activeFolder] ?? 0 })}
              </p>
            </div>

            {/* Filters */}
            <div className="filter-buttons">

              <button
                className={`filter-btn ${
                  activeFilter === "all" ? "active" : ""
                }`}
                onClick={() => setActiveFilter("all")}
                type="button"
              >
                <FaFilter /> {t("All")}
              </button>

              <button
                className={`filter-btn ${
                  activeFilter === "pending" ? "active" : ""
                }`}
                onClick={() => setActiveFilter("pending")}
                type="button"
              >
                <FaClock /> {t("Pending")}
              </button>

              <button
                className={`filter-btn ${
                  activeFilter === "completed" ? "active" : ""
                }`}
                onClick={() => setActiveFilter("completed")}
                type="button"
              >
                <FaCheckCircle /> {t("Completed")}
              </button>

              <button
                className={`filter-btn ${
                  activeFilter === "action" ? "active" : ""
                }`}
                onClick={() => setActiveFilter("action")}
                type="button"
              >
                <FaExclamationCircle /> {t("Needs action")}
              </button>

              <button
                className={`filter-btn ${
                  activeFilter === "failed" ? "active" : ""
                }`}
                onClick={() => setActiveFilter("failed")}
                type="button"
              >
                <FaTimes /> {t("Failed / declined")}
              </button>

            </div>
          </div>
          )}

          {/* Search & filters */}
          {!isGuest && (
            <div className="contract-search-bar">
              <label className="contract-search">
                <FaSearch />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("Search by title, contract #, signer name or email…")}
                  aria-label={t("Search contracts")}
                />
              </label>

              <select
                className="contract-filter-select"
                value={signerFilter}
                onChange={(e) => setSignerFilter(e.target.value)}
                aria-label={t("Filter by signer")}
              >
                <option value="all">{t("All signers")}</option>
                {signerOptions.map((signer) => (
                  <option key={signer.mail} value={signer.mail}>
                    {signer.name} ({signer.mail})
                  </option>
                ))}
              </select>

              <select
                className="contract-filter-select"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                aria-label={t("Filter by signing method")}
              >
                <option value="all">{t("All methods")}</option>
                {methodOptions.map((method) => (
                  <option key={method} value={method}>
                    {formatStatus(method)}
                  </option>
                ))}
              </select>

              <select
                className="contract-filter-select"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                aria-label={t("Sort contracts")}
              >
                <option value="newest">{t("Newest first")}</option>
                <option value="oldest">{t("Oldest first")}</option>
                <option value="title">{t("Title A–Z")}</option>
                <option value="status">{t("Status")}</option>
              </select>

              <span className="contract-search-count">
                {loading ? "" : t("{shown} of {total}", { shown: filteredContracts.length, total: contracts.length })}
              </span>

              {filtersActive && (
                <button type="button" className="contract-search-clear" onClick={clearFilters}>
                  {t("Clear filters")}
                </button>
              )}
            </div>
          )}

          {/* Contract List */}
          <div className="contracts-list">

            {error && (
              <div className="error-message" role="alert">
                {error}
              </div>
            )}

            {loading && (
              <div className="empty-state">
                {t("Loading contracts...")}
              </div>
            )}

            {!loading && matchesElsewhere > 0 && (
              <div className="folder-search-elsewhere">
                {t("{n} more matching contracts in other folders.", { n: matchesElsewhere })}{" "}
                <button type="button" onClick={() => setSelectedFolder(ALL_FOLDERS)}>
                  {t("Search all folders")}
                </button>
              </div>
            )}

            {!loading && filteredContracts.length === 0 && (
              <div className="empty-state">
                {filtersActive && contracts.length > 0
                  ? t("No contracts match your search or filters.")
                  : activeFolder !== ALL_FOLDERS && contracts.length > 0
                    ? t("This folder is empty. Drag contracts here, or use “Move to folder” on a contract.")
                    : t("No contracts found.")}
              </div>
            )}

            {!loading &&
              filteredContracts.map((contract) => {
                const usesSignerHistory =
                  contract.waitForPdfApproval === true ||
                  contract.waitForConfirmation === true;

                const expanded =
                  expandedContract === contract.contract_id;

                const orderedSigners = usesSignerHistory
                  ? getOrderedSigners(contract)
                  : [];

                const contractLoading =
                  pdfLoading ===
                  `contract-${contract.contract_id}`;

                return (
                  <div
                    className="contract-item"
                    key={contract.contract_id}
                  >

                    {/* Contract Header (drag onto a folder in the sidebar to move) */}
                    <div
                      className="contract-item-header"
                      draggable={!isGuest}
                      onDragStart={(event) => {
                        event.dataTransfer.setData(CONTRACT_DRAG_TYPE, String(contract.contract_id));
                        event.dataTransfer.effectAllowed = "move";
                      }}
                    >

                      <div className="contract-main-info">
                        <div>
                          <strong>
                            {contract.title || t("Untitled contract")}
                          </strong>

                          <span className="contract-meta">
                            {t("Contract #{id}", { id: contract.contract_id })}
                            {" · "}
                            {formatDateTime(contract.created_at) || formatDate(contract.created_at)}
                            {" · "}
                            {t("Signing method")}:{" "}
                            {formatStatus(contract.sign_method)}
                            {!isGuest && activeFolder === ALL_FOLDERS && folderName(contract.folder_id) && (
                              <span className="contract-folder-pill">
                                {folderName(contract.folder_id)}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="contract-actions">

                        <span
                          className={`status-badge ${getStatusClass(
                            contract.status
                          )}`}
                        >
                          {formatStatus(contract.status)}
                        </span>

                        {contract.waitForConfirmation === true && (
                          <button
                            className="btn-icon-text btn-confirm-proceed"
                            type="button"
                            disabled={
                              confirmationLoading === contract.contract_id
                            }
                            onClick={() => handleConfirmContract(contract)}
                            title={t("Approve the LLM's request to continue signing")}
                          >
                            {confirmationLoading === contract.contract_id
                              ? t("Confirming...")
                              : t("Confirm & proceed")}
                          </button>
                        )}

                        {/* Final PDFs: available once someone has signed */}
                        {hasSignedPdf(contract, usesSignerHistory) &&
                          renderPdfMenu({
                            menuKey: `contract-${contract.contract_id}`,
                            label: t("Signed PDF"),
                            loading: contractLoading,
                            targetFor: contractPdfTarget(contract),
                            scope: "contract",
                          })}

                        {!isGuest && (
                          <MoveToFolderMenu
                            contract={contract}
                            folders={folders}
                            open={folderMenu === contract.contract_id}
                            onOpenChange={(open) => setFolderMenu(open ? contract.contract_id : null)}
                            onMove={moveContract}
                            onCreate={createFolder}
                          />
                        )}

                        {/* Individual signing history */}
                        {usesSignerHistory && (
                          <button
                            className="btn-icon-text"
                            onClick={() =>
                              toggleExpand(contract.contract_id)
                            }
                            aria-expanded={expanded}
                            type="button"
                          >
                            <FaEye />

                            {expanded
                              ? t("Hide history")
                              : t("Signing history")}

                            {expanded ? (
                              <FaChevronUp />
                            ) : (
                              <FaChevronDown />
                            )}
                          </button>
                        )}

                      </div>
                    </div>

                    {/* Who has signed, at a glance */}
                    {!isGuest && (
                      <SignerSummary
                        contract={contract}
                        onOpenHistory={
                          usesSignerHistory && !expanded
                            ? () => setExpandedContract(contract.contract_id)
                            : null
                        }
                      />
                    )}

                    {/* Expanded Signing History */}
                    {expanded && usesSignerHistory && (
                      <div className="contract-details">
                        <div className="contract-signing-history">

                          <div className="signing-history-intro">
                            <h3>{t("Signing history")}</h3>

                            <p>
                              {t("Every signer first signs the PDF on their signing page, then confirms with MitID. Times are shown in your local time zone.")}
                            </p>

                            {/* Every setting of the contract, on or off. Progress,
                                date and signing method are shown on the card above. */}
                            <dl className="signing-history-settings">
                              {[
                                [t("Signing order"), contract.orderingMatters ? t("In order") : t("In parallel")],
                                [t("Same PDF for all signers"), contract.signSamePdf ? t("On") : t("Off")],
                                [t("Sanity check"), contract.sanityCheck ? t("On") : t("Off")],
                                [t("LLM check"), contract.llmCheck ? t("On") : t("Off")],
                                [t("Password protected"), contract.passwordProtected ? t("Yes") : t("No")],
                                [
                                  t("Automatic reminders"),
                                  !contract.remindersEnabled
                                    ? t("Off")
                                    : contract.reminderIntervalDays === 1
                                      ? t("Every day")
                                      : t("Every {n} days", { n: contract.reminderIntervalDays }),
                                ],
                                [t("Email me about the outcome"), contract.notifySender ? t("On") : t("Off")],
                              ].map(([label, value]) => (
                                <div key={label}>
                                  <dt>{label}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                          </div>

                          {orderedSigners.length > 0 ? (
                            <ol className="signing-timeline">
                              {orderedSigners.map((signer, index) => {
                                const status = normalizeStatus(signer.status);
                                const steps = getSignerSteps(signer);
                                const signerLoading =
                                  pdfLoading ===
                                  `signer-${contract.contract_id}-${signer.signer_id}`;
                                const mailState = resendState[`${signer.signer_id}-mail`];
                                const eidState = resendState[`${signer.signer_id}-eid`];
                                const declined = status === "declined";

                                return (
                                  <li
                                    className={`history-card history-card--${getStatusClass(signer.status)}`}
                                    key={signer.signer_id ?? `${contract.contract_id}-signer-${index}`}
                                  >
                                    {/* Who + status */}
                                    <div className="history-card__header">
                                      <span className="history-card__number">{index + 1}</span>
                                      <div className="history-card__who">
                                        <strong className="history-card__name">
                                          {signer.name || t("Unknown signer")}
                                          {signer.role && <span className="signer-role-tag">{signer.role}</span>}
                                        </strong>
                                        <span className="history-card__mail">
                                          {signer.mail || signer.email || t("No email")}
                                        </span>
                                        <span className="history-card__status">
                                          <span className={`status-badge ${getStatusClass(signer.status)}`}>
                                            {formatStatus(signer.status)}
                                          </span>
                                          {status === "completed" && signer.signed_at && (
                                            <span className="history-card__signed-at">
                                              {formatDateTime(signer.signed_at)}
                                            </span>
                                          )}
                                          {declined && signer.declined_at && (
                                            <span className="history-card__signed-at history-card__signed-at--declined">
                                              {formatDateTime(signer.declined_at)}
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                    </div>

                                    {/* Steps with timestamps */}
                                    <ol className="signer-steps">
                                      {steps.map((step) => (
                                        <li key={step.key} className={`signer-step signer-step--${step.state}`}>
                                          <span className="signer-step__dot">
                                            {step.state === "done" ? "✓" : step.state === "failed" ? "✕" : ""}
                                          </span>
                                          <span className="signer-step__label">
                                            {step.label}
                                            {step.count > 1 && (
                                              <em> ({step.count}×)</em>
                                            )}
                                          </span>
                                          <span className="signer-step__time">{step.timeText}</span>
                                        </li>
                                      ))}
                                    </ol>

                                    {(signer.next_reminder_at || signer.reminder_count > 0) && (
                                      <p className="history-card__note">
                                        {signer.next_reminder_at
                                          ? t("Next automatic reminder {date} ({sent} of {max} sent).", {
                                              date: formatDateTime(signer.next_reminder_at),
                                              sent: signer.reminder_count,
                                              max: signer.max_reminders,
                                            })
                                          : t("{sent} automatic reminders sent for this step.", {
                                              sent: signer.reminder_count,
                                            })}
                                      </p>
                                    )}

                                    {signer.rejected_replies > 0 && (
                                      <p className="history-card__note">
                                        {signer.rejected_replies === 1
                                          ? t("1 earlier submission was not used (replaced after a resend).")
                                          : t("{n} earlier submissions were not used (replaced after a resend).", { n: signer.rejected_replies })}
                                      </p>
                                    )}

                                    {/* LLM signing check stopped at this signer */}
                                    {status === "awaiting_user_confirmation" && (
                                      <div className="signer-llm-status" role="alert">
                                        <strong>{t("LLM signing check failed for this signer")}</strong>
                                        <p>
                                          {signer.llm_status || t("The LLM did not give an explanation.")}
                                        </p>
                                        <small>
                                          {t("Signing is paused. Use “Confirm & proceed” to continue anyway.")}
                                        </small>
                                        <small>
                                          {t("This result was generated by AI and can be wrong. It is not legal advice.")}
                                        </small>
                                      </div>
                                    )}

                                    {status !== "awaiting_user_confirmation" && signer.llm_status && (
                                      <details className="signer-llm-review">
                                        <summary>{t("LLM review")}</summary>
                                        <p>{signer.llm_status}</p>
                                      </details>
                                    )}

                                    {/* Actions */}
                                    <div className="signer-history-actions">
                                      {status === "completed" &&
                                        renderPdfMenu({
                                          menuKey: `signer-${contract.contract_id}-${signer.signer_id}`,
                                          label: t("Signed version"),
                                          loading: signerLoading,
                                          targetFor: signerPdfTarget(contract, signer),
                                          scope: "signer",
                                        })}

                                      {signer.can_resend_mail && (
                                        <button
                                          className="btn-icon-text btn-resend"
                                          type="button"
                                          disabled={mailState === "sending"}
                                          onClick={() => handleResend(contract, signer, "mail")}
                                          title={
                                            declined
                                              ? t("Start over: mail the PDF again so the signer can sign and reply")
                                              : t("Mail the PDF to this signer again as a reminder")
                                          }
                                        >
                                          <FaEnvelope />
                                          {mailState === "sending"
                                            ? t("Sending...")
                                            : declined
                                              ? t("Restart with email")
                                              : t("Resend email")}
                                        </button>
                                      )}

                                      {signer.can_resend_eid && (
                                        <button
                                          className="btn-icon-text btn-resend"
                                          type="button"
                                          disabled={eidState === "sending"}
                                          onClick={() => handleResend(contract, signer, "eid")}
                                          title={
                                            status === "awaiting_eid_approval"
                                              ? t("Send the MitID signing link to this signer again")
                                              : t("Create a new MitID request from the PDF the signer already signed by email")
                                          }
                                        >
                                          <FaRedo />
                                          {eidState === "sending"
                                            ? t("Sending...")
                                            : status === "awaiting_eid_approval"
                                              ? t("Resend MitID")
                                              : t("New MitID request")}
                                        </button>
                                      )}

                                      {(mailState === "sent" || eidState === "sent") &&
                                        status === "resending" && (
                                          <span className="history-card__sent">{t("Request queued")} ✓</span>
                                        )}

                                      {status !== "completed" &&
                                        !signer.can_resend_mail &&
                                        !signer.can_resend_eid &&
                                        status !== "resending" && (
                                          <span className="history-card__hint">
                                            {status === "queued"
                                              ? t("Waiting for the previous signer")
                                              : status === "awaiting_user_confirmation"
                                                ? t("Waiting for you: review the LLM check above, then confirm to continue.")
                                                : t("No action needed right now")}
                                          </span>
                                        )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ol>
                          ) : (
                            <p className="no-signing-history">
                              {t("No signing history is available for this contract.")}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </section>
      </div>
    </div>
  );
}
