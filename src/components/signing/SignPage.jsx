// Signing page opened from the link in a signer's mail: /sign/<token>
//
// The signer either signs the PDF here in the browser, or uploads a PDF
// they already signed. Afterwards they are sent on to MitID. Backend:
// backend/routes/signer_routes.py.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Lock,
  PenLine,
  Upload,
  FileText,
  Download,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  X,
  AlertCircle,
} from "lucide-react";
import Wordmark from "@/components/Wordmark";
import { apiFetch } from "@/api";
import { useI18n } from "@/i18n";
import { confirmDialog } from "@/components/dialog/dialog";
import SigningViewer from "./SigningViewer";
import { LegalLinks } from "@/legal/LegalLinks";
import "./SignPage.css";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

// Stages that change without the signer doing anything: keep polling.
const POLL_MS = { processing: 3000, review: 10000, mitid: 4000, waiting_turn: 30000 };

// Messages for a rejected PDF (reason codes from the backend sanity check).
const REASONS = {
  unreadable: "We couldn't open this PDF. It may be damaged – save it again and retry, or sign it here in the browser.",
  encrypted: "This PDF is password protected. Please upload a version without a password.",
  no_pages: "This PDF has no pages.",
  empty: "This PDF appears to be empty.",
  page_count_mismatch: "This PDF doesn't have the same number of pages as the document you received. Please don't add or remove pages.",
  different_document: "This doesn't look like the document you were asked to sign. Please upload the same document, signed.",
  unchanged: "This PDF is identical to the one you received – it hasn't been signed yet. Add your signature and send it again.",
};

const formatSize = (bytes) =>
  bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function SignPage() {
  const { t, setLanguage } = useI18n();
  const token = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).pop() || "");
  const api = `/api/sign/${encodeURIComponent(token)}`;

  const [state, setState] = useState(null);
  const [fatal, setFatal] = useState("");
  const [notice, setNotice] = useState("");

  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const [pdfUrl, setPdfUrl] = useState(null);
  const [method, setMethod] = useState("browser"); // "browser" | "upload"
  const [uploadFile, setUploadFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Expired link: { can_renew, sender_name } from the 410 answer.
  const [expired, setExpired] = useState(null);
  const [renewState, setRenewState] = useState("idle"); // idle | sending | sent | error
  const [renewError, setRenewError] = useState("");

  const viewerApi = useRef(null);
  const fileInput = useRef(null);
  const languageSet = useRef(false);

  const stage = state?.stage;
  // Signits sends the signer back here (?mitid=done) after MitID.
  const returnedFromMitid = new URLSearchParams(window.location.search).get("mitid") === "done";
  const canSign = stage === "sign" && state?.unlocked;

  // ------------------------------------------------------------------
  // Page state
  // ------------------------------------------------------------------

  const load = useCallback(async () => {
    try {
      const data = await apiFetch(api);
      setState(data);
      if (!languageSet.current && data.language) {
        languageSet.current = true;
        setLanguage(data.language);
      }
    } catch (err) {
      if (err.status === 410 && err.data?.expired) {
        setExpired(err.data);
        if (!languageSet.current && err.data.language) {
          languageSet.current = true;
          setLanguage(err.data.language);
        }
      } else if (err.status === 404) setFatal("This signing link is invalid or has expired.");
      else setNotice("Could not load the document. Please check your connection.");
    }
  }, [api, setLanguage]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const delay = POLL_MS[stage];
    if (!delay) return undefined;
    const id = setInterval(() => document.visibilityState === "visible" && load(), delay);
    return () => clearInterval(id);
  }, [stage, load]);

  // The PDF itself, once the signer may see it.
  useEffect(() => {
    if (!canSign || pdfUrl) return undefined;
    let url;
    let cancelled = false;

    fetch(`${api}/pdf`, { credentials: "same-origin" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPdfUrl(url);
      })
      .catch(() => !cancelled && setNotice("Could not load the document. Please reload the page."));

    return () => {
      cancelled = true;
    };
  }, [canSign, pdfUrl, api]);

  useEffect(() => () => pdfUrl && URL.revokeObjectURL(pdfUrl), [pdfUrl]);

  // ------------------------------------------------------------------
  // Password
  // ------------------------------------------------------------------

  async function unlock(event) {
    event.preventDefault();
    if (!password) return;
    setUnlocking(true);
    setPasswordError("");
    try {
      await apiFetch(`${api}/unlock`, { method: "POST", body: JSON.stringify({ password }) });
      setPassword("");
      await load();
    } catch (err) {
      if (err.status === 410) return load();
      // Translated here: the lockout message carries the minutes left.
      setPasswordError(t(err.message || "Wrong password.", { minutes: err.data?.minutes ?? 15 }));
    } finally {
      setUnlocking(false);
    }
  }

  // ------------------------------------------------------------------
  // Upload (button, drop zone, or dropping a file anywhere on the page)
  // ------------------------------------------------------------------

  const pickFile = useCallback((file) => {
    if (!file) return;
    setNotice("");
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setUploadFile(null);
      setNotice("Please choose a PDF file.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadFile(null);
      setNotice("The file is too large (max 25 MB).");
      return;
    }
    setUploadFile(file);
    setMethod("upload");
  }, []);

  useEffect(() => {
    if (!canSign) return undefined;
    let depth = 0;
    const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");

    const onEnter = (event) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragActive(true);
    };
    const onOver = (event) => hasFiles(event) && event.preventDefault();
    const onLeave = (event) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDrop = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragActive(false);
      pickFile(event.dataTransfer.files?.[0]);
    };

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [canSign, pickFile]);

  // ------------------------------------------------------------------
  // Submit
  // ------------------------------------------------------------------

  const onViewerReady = useCallback((apiObject) => {
    viewerApi.current = apiObject;
  }, []);

  async function submit() {
    setNotice("");

    if (method === "upload" && !uploadFile) {
      fileInput.current?.click();
      return;
    }

    if (method === "browser" && !viewerApi.current?.hasChanges()) {
      const sendAnyway = await confirmDialog({
        title: t("You haven't signed yet"),
        message: t("Nothing has been added to the document. Click “Add signature” to add your signature, or upload a PDF you have already signed."),
        confirmLabel: t("Send anyway"),
        cancelLabel: t("Go back and sign"),
        tone: "warning",
      });
      if (!sendAnyway) return;
    }

    const confirmed = await confirmDialog({
      title: t("Send the signed document?"),
      message: t("Next, you will confirm your signature with MitID. The document cannot be changed after you send it."),
      rows: method === "upload" ? [[t("File"), uploadFile.name]] : undefined,
      confirmLabel: t("Send"),
    });
    if (!confirmed) return;

    setSubmitting(true);
    try {
      const file = method === "upload" ? uploadFile : await viewerApi.current.getFile();
      const body = new FormData();
      body.append("pdf", file, file.name || "signed.pdf");
      await apiFetch(`${api}/submit`, { method: "POST", body });
      setUploadFile(null);
      await load();
    } catch (err) {
      const reason = err.data?.reason;
      setNotice(reason && REASONS[reason] ? REASONS[reason] : err.message || "Could not submit the document. Please try again.");
      if (err.status === 409 || err.status === 410) load();
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  const renewLink = async () => {
    setRenewState("sending");
    setRenewError("");
    try {
      await apiFetch(`${api}/renew`, { method: "POST" });
      setRenewState("sent");
    } catch (err) {
      setRenewState("error");
      setRenewError(t(err.message || "Could not send a new link. Please try again later."));
    }
  };

  const steps = [t("Sign the document"), t("Send it back"), t("Confirm with MitID")];
  const currentStep = { sign: 0, processing: 1, review: 1, mitid: 2, done: 3 }[stage] ?? -1;

  return (
    <div className="sign-page">
      <nav className="sign-nav">
        <Wordmark />
        <span className="sign-nav__secure">
          <ShieldCheck size={16} /> {t("Secure signing")}
        </span>
      </nav>

      <main className="sign-main">
        {fatal ? (
          <StatusCard icon={<AlertCircle />} tone="error" title={t(fatal)} />
        ) : expired ? (
          <StatusCard
            icon={<Clock />}
            title={t("This signing link has expired")}
            text={
              renewState === "sent"
                ? t("A new link has been sent to your email. Open the newest email to sign.")
                : expired.can_renew
                  ? t("For your security, signing links expire. You can get a new link sent to the email address the request was sent to.")
                  : t("Contact {sender} to get a new signing link.", { sender: expired.sender_name })
            }
          >
            {expired.can_renew && renewState !== "sent" && (
              <button
                type="button"
                className="sign-primary"
                onClick={renewLink}
                disabled={renewState === "sending"}
              >
                {renewState === "sending" ? t("Sending…") : t("Send me a new link")}
              </button>
            )}
            {renewError && <div className="sign-error" role="alert">{renewError}</div>}
          </StatusCard>
        ) : !state ? (
          <StatusCard icon={<Loader2 className="sign-spin" />} title={t("Loading document…")} />
        ) : returnedFromMitid && stage === "mitid" ? (
          // Back from MitID before our status poll has seen the signature.
          <StatusCard
            icon={<Loader2 className="sign-spin" />}
            tone="success"
            title={t("Thank you – we are registering your MitID signature")}
            text={t("This usually takes a few seconds. The page updates by itself, and you can close it at any time.")}
          >
            {state.sign_url && (
              <a className="sign-link" href={state.sign_url}>
                {t("Did not finish with MitID? Continue to MitID")}
              </a>
            )}
          </StatusCard>
        ) : returnedFromMitid && stage === "done" && !state.unlocked ? (
          <StatusCard
            icon={<CheckCircle2 />}
            tone="success"
            title={t("Signed – thank you!")}
            text={t("Your signature has been registered. {sender} will be notified.", { sender: state.sender_name })}
          />
        ) : !state.unlocked ? (
          <form className="sign-card sign-password" onSubmit={unlock}>
            <div className="sign-password__icon"><Lock size={22} /></div>
            <h1>{t("This document is password protected")}</h1>
            <p>{t("Enter the password you received from {sender}.", { sender: state.sender_name })}</p>
            <input
              type="password"
              value={password}
              autoFocus
              autoComplete="current-password"
              placeholder={t("Password")}
              aria-label={t("Password")}
              aria-invalid={Boolean(passwordError)}
              onChange={(event) => setPassword(event.target.value)}
            />
            {passwordError && <div className="sign-error" role="alert">{passwordError}</div>}
            <button type="submit" className="sign-primary" disabled={unlocking || !password}>
              {unlocking ? t("Checking…") : t("Open document")}
            </button>
          </form>
        ) : (
          <>
            <header className="sign-header">
              <span className="sign-header__from">{t("From {sender}", { sender: state.sender_name })}</span>
              <h1>{state.title}</h1>
              {stage === "sign" && (
                <p>{t("Hi {name}, please sign this document. It only takes a couple of minutes.", { name: state.signer_name })}</p>
              )}
              <ol className="sign-steps">
                {steps.map((label, index) => (
                  <li
                    key={label}
                    className={index < currentStep ? "is-done" : index === currentStep ? "is-current" : ""}
                  >
                    <span>{index < currentStep ? "✓" : index + 1}</span>
                    {label}
                  </li>
                ))}
              </ol>
            </header>

            {notice && (
              <div className="sign-error sign-error--banner" role="alert">
                <AlertCircle size={18} />
                <span>{t(notice)}</span>
                <button type="button" onClick={() => setNotice("")} aria-label={t("Close")}><X size={16} /></button>
              </div>
            )}

            {stage === "sign" && (
              <>
                <div
                  className="sign-methods"
                  role="radiogroup"
                  aria-label={t("How do you want to sign?")}
                  onKeyDown={(event) => {
                    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                    event.preventDefault();
                    const next = method === "browser" ? "upload" : "browser";
                    setMethod(next);
                    event.currentTarget.querySelector(`[data-method="${next}"]`)?.focus();
                  }}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={method === "browser"}
                    data-method="browser"
                    tabIndex={method === "browser" ? 0 : -1}
                    className={`sign-method ${method === "browser" ? "is-selected" : ""}`}
                    onClick={() => setMethod("browser")}
                  >
                    <PenLine size={26} />
                    <strong>{t("Sign here in your browser")}</strong>
                    <small>{t("Draw, type or upload a picture of your signature and place it on the document below.")}</small>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={method === "upload"}
                    data-method="upload"
                    tabIndex={method === "upload" ? 0 : -1}
                    className={`sign-method sign-method--upload ${method === "upload" ? "is-selected" : ""}`}
                    onClick={() => {
                      setMethod("upload");
                      if (!uploadFile) fileInput.current?.click();
                    }}
                  >
                    <Upload size={26} />
                    <strong>{t("Upload a signed PDF")}</strong>
                    <small>{t("Already signed it on your computer? Choose the file, or drag it onto this page.")}</small>
                  </button>
                </div>

                <input
                  ref={fileInput}
                  type="file"
                  accept="application/pdf,.pdf"
                  hidden
                  onChange={(event) => {
                    pickFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />

                {method === "upload" ? (
                  <section className="sign-upload">
                    {uploadFile ? (
                      <div className="sign-file">
                        <FileText size={28} />
                        <div>
                          <strong>{uploadFile.name}</strong>
                          <small>{formatSize(uploadFile.size)}</small>
                        </div>
                        <button type="button" className="sign-link" onClick={() => fileInput.current?.click()}>
                          {t("Choose another file")}
                        </button>
                      </div>
                    ) : (
                      <button type="button" className="sign-dropzone" onClick={() => fileInput.current?.click()}>
                        <Upload size={30} />
                        <strong>{t("Drop your signed PDF here")}</strong>
                        <span>{t("or click to choose a file")}</span>
                      </button>
                    )}
                    {pdfUrl && (
                      <a className="sign-link sign-download" href={pdfUrl} download={`${state.title || "document"}.pdf`}>
                        <Download size={15} /> {t("Need the document first? Download the PDF")}
                      </a>
                    )}
                  </section>
                ) : pdfUrl ? (
                  <SigningViewer src={pdfUrl} fileName={`${state.title || "document"}.pdf`} onReady={onViewerReady} />
                ) : (
                  <StatusCard icon={<Loader2 className="sign-spin" />} title={t("Loading document…")} />
                )}

                <div className="sign-actionbar">
                  <span>
                    {method === "upload"
                      ? uploadFile
                        ? t("Ready to send {file}", { file: uploadFile.name })
                        : t("Choose your signed PDF to continue")
                      : t("Done signing? Send the document back.")}
                  </span>
                  <button type="button" className="sign-primary" onClick={submit} disabled={submitting}>
                    {submitting ? (
                      <><Loader2 size={17} className="sign-spin" /> {t("Sending…")}</>
                    ) : method === "upload" && !uploadFile ? (
                      <><Upload size={17} /> {t("Choose PDF")}</>
                    ) : (
                      <>{t("Send signed document")} →</>
                    )}
                  </button>
                </div>
              </>
            )}

            {stage === "processing" && (
              <StatusCard
                icon={<Loader2 className="sign-spin" />}
                title={t("Checking your document…")}
                text={t("This usually takes a few seconds. Keep this page open.")}
              />
            )}

            {stage === "review" && (
              <StatusCard
                icon={<Clock />}
                title={t("Your document is being reviewed")}
                text={t("{sender} is checking the document. You will get an email when you can confirm with MitID.", { sender: state.sender_name })}
              />
            )}

            {stage === "mitid" && (
              <StatusCard
                icon={<ShieldCheck />}
                tone="action"
                title={t("Last step: confirm with MitID")}
                text={t("Your document has been received. Confirm your signature with MitID to finish.")}
              >
                {state.sign_url ? (
                  <>
                    <a className="sign-primary sign-primary--large" href={state.sign_url}>
                      {t("Continue to MitID")} →
                    </a>
                    <p className="sign-muted">
                      {t("You can sign with MitID right away using the button above. We have also emailed you the same MitID link, so you can sign later. It is the same request, and you only need to sign once.")}
                    </p>
                  </>
                ) : (
                  <p className="sign-muted">{t("We have emailed you a link to MitID.")}</p>
                )}
              </StatusCard>
            )}

            {stage === "done" && (
              <StatusCard
                icon={<CheckCircle2 />}
                tone="success"
                title={t("Signed – thank you!")}
                text={t("Your signature has been registered. {sender} will be notified.", { sender: state.sender_name })}
              />
            )}

            {stage === "waiting_turn" && (
              <StatusCard
                icon={<Clock />}
                title={t("It's not your turn yet")}
                text={t("The document is signed in a fixed order. You will get an email when it is your turn.")}
              />
            )}

            {stage === "declined" && (
              <StatusCard icon={<AlertCircle />} tone="error" title={t("Signing was declined")}
                text={t("Contact {sender} if this was a mistake.", { sender: state.sender_name })} />
            )}

            {stage === "failed" && (
              <StatusCard icon={<AlertCircle />} tone="error" title={t("Something went wrong")}
                text={t("Contact {sender} to get a new signing link.", { sender: state.sender_name })} />
            )}
          </>
        )}
      </main>

      <LegalLinks className="sign-legal" />

      {dragActive && (
        <div className="sign-dropoverlay" aria-hidden="true">
          <div>
            <Upload size={42} />
            <strong>{t("Drop your signed PDF to upload it")}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusCard({ icon, title, text, tone = "default", children }) {
  return (
    <section className={`sign-card sign-status sign-status--${tone}`}>
      <div className="sign-status__icon">{icon}</div>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </section>
  );
}
