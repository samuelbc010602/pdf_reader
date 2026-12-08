
import { useContext, useState, useEffect, useRef } from "react";
import { FaGripVertical } from "react-icons/fa";
import { DocFileContext, DocActionsContext, AuthContext } from "@/contexts";
import { DEV_MODE, DEV_INITIAL_STATE } from "@/config/devConfig";
import "./makeSignature.css";
import { useI18n } from "@/i18n";
import { apiFetch } from "@/api";
import { TermsConsent } from "@/legal/LegalLinks";
import { alertDialog, confirmDialog } from "@/components/dialog/dialog";
import {
  getActiveTemplate,
  linkActiveTemplate,
  updateActiveTemplate,
} from "@/components/toolbar/templates/activeTemplate";
import { hasUnsavedChanges } from "@/components/document/dirtyCheck";

// Last-used signing settings, remembered per browser (a convenience only).
const SETTINGS_KEY = "signing-settings-v1";

function loadSavedSettings() {
  if (DEV_MODE) return {};
  try {
    return JSON.parse(window.localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode etc.): just don't remember.
  }
}

// Common misspellings of popular mail domains -> correct domain.
const DOMAIN_TYPOS = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.dk": "gmail.com",
  "gmail.se": "gmail.com",
  "gmail.no": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.co": "outlook.com",
  "outloo.com": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "icloud.co": "icloud.com",
  "iclod.com": "icloud.com",
};

// "name@gmial.com" -> "name@gmail.com" (null when nothing to suggest).
function suggestEmail(mail) {
  const [local, domain] = mail.trim().toLowerCase().split("@");
  if (!local || !domain) return null;
  const fixed = DOMAIN_TYPOS[domain];
  return fixed ? `${mail.trim().split("@")[0]}@${fixed}` : null;
}

export default function MakeSignature() {
  const { t, language } = useI18n();
  const [isOpen, setIsOpen] = useState(false);

  // Settings from the previous contract (read once).
  const [saved] = useState(loadSavedSettings);

  const [signMethod, setSignMethod] = useState(
    DEV_MODE ? DEV_INITIAL_STATE.signMethod : saved.signMethod ?? "eid"
  );

  const [llmCheck, setLlmCheck] = useState(false);
  // Guests have no account, so they accept the Terms / DPA when sending.
  const [guestAcceptTerms, setGuestAcceptTerms] = useState(false);
  const [llmSigningPrompt, setLlmSigningPrompt] = useState("");

  const [signSamePdf, setSignSamePdf] = useState(
    DEV_MODE ? DEV_INITIAL_STATE.signSamePdf : saved.signSamePdf ?? false
  );

  const [waitForPdfApproval, setWaitForPdfApproval] = useState(
    DEV_MODE ? DEV_INITIAL_STATE.waitForPdfApproval : saved.waitForPdfApproval ?? false
  );

  // Basic validation of the signed PDF/message before proceeding.
  // Enabled by default, but only used when waitForPdfApproval is enabled.
  const [sanityCheck, setSanityCheck] = useState(saved.sanityCheck ?? true);

  // Automatic reminders to signers who have not answered (per-signer flow).
  const [remindersEnabled, setRemindersEnabled] = useState(saved.remindersEnabled ?? true);
  const [reminderIntervalDays, setReminderIntervalDays] = useState(saved.reminderIntervalDays ?? 3);

  // Optional password signers must enter before they can open the PDF on
  // the signing page. Never remembered between contracts.
  const [passwordProtect, setPasswordProtect] = useState(false);
  const [signerPassword, setSignerPassword] = useState("");
  const [showSignerPassword, setShowSignerPassword] = useState(false);
  const usesSignerPassword = waitForPdfApproval && passwordProtect;

  // Mail the sender when everyone has signed or someone declines.
  const [notifySender, setNotifySender] = useState(saved.notifySender ?? true);

  // People the user has sent to before (suggestions for the email field).
  const [recentSigners, setRecentSigners] = useState([]);

  const [signers, setSigners] = useState(() =>
    DEV_MODE
      ? DEV_INITIAL_STATE.signers.map((signer) => ({
          ...signer,
          id: crypto.randomUUID(),
        }))
      : [{ id: crypto.randomUUID(), name: "", mail: "" }]
  );

  const [orderingMatters, setOrderingMatters] = useState(
    DEV_MODE ? DEV_INITIAL_STATE.orderingMatters : saved.orderingMatters ?? false
  );

  const [senderEmail, setSenderEmail] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { fileName, uploadedFile, newPdf } = useContext(DocFileContext);
  const { getCurrentFile } = useContext(DocActionsContext);

  const { user } = useContext(AuthContext);

  // --------------------------------------------------
  // Template signing setup (templates/activeTemplate.js): a template can
  // store roles, order, reminders, ... and fills them in here. Names,
  // emails and the signer password are never stored in a template.
  // --------------------------------------------------

  const sourceTemplate = getActiveTemplate(uploadedFile);
  const appliedTemplateFor = useRef(null);
  const [templateNotice, setTemplateNotice] = useState("");
  const [setupState, setSetupState] = useState({ saving: false, message: "", error: "" });
  const [showSaveAsTemplate, setShowSaveAsTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");

  useEffect(() => {
    if (!isOpen || !uploadedFile || appliedTemplateFor.current === uploadedFile) return;
    const template = getActiveTemplate(uploadedFile);
    if (!template?.settings) return;
    appliedTemplateFor.current = uploadedFile;

    const setup = template.settings;
    setSigners(
      setup.roles.map((role) => ({ id: crypto.randomUUID(), name: "", mail: "", role: role.label || "" }))
    );
    if ("sign_method" in setup) setSignMethod(setup.sign_method);
    if ("ordering_matters" in setup) setOrderingMatters(setup.ordering_matters);
    if ("sign_same_pdf" in setup) setSignSamePdf(setup.sign_same_pdf);
    if ("wait_for_pdf_approval" in setup) setWaitForPdfApproval(setup.wait_for_pdf_approval);
    if ("sanity_check" in setup) setSanityCheck(setup.sanity_check);
    if ("llm_check" in setup) setLlmCheck(setup.llm_check);
    if ("llm_signing_prompt" in setup) setLlmSigningPrompt(setup.llm_signing_prompt);
    if ("reminders_enabled" in setup) setRemindersEnabled(setup.reminders_enabled);
    if ("reminder_interval_days" in setup) setReminderIntervalDays(setup.reminder_interval_days);
    if ("notify_sender" in setup) setNotifySender(setup.notify_sender);
    setTemplateNotice(template.name);
  }, [isOpen, uploadedFile]);

  const currentSetup = () => ({
    roles: signers.map((signer) => ({ label: (signer.role || "").trim() })),
    sign_method: signMethod,
    ordering_matters: orderingMatters,
    sign_same_pdf: signSamePdf,
    wait_for_pdf_approval: waitForPdfApproval,
    sanity_check: sanityCheck,
    llm_check: llmCheck,
    llm_signing_prompt: llmSigningPrompt,
    reminders_enabled: remindersEnabled,
    reminder_interval_days: Number(reminderIntervalDays),
    notify_sender: notifySender,
  });

  async function saveSetupToTemplate() {
    setSetupState({ saving: true, message: "", error: "" });
    try {
      const data = await apiFetch(`/api/templates/${sourceTemplate.id}`, {
        method: "PATCH",
        body: JSON.stringify({ settings: currentSetup() }),
      });
      updateActiveTemplate(data.template);
      setSetupState({
        saving: false,
        message: t("Settings saved to the template “{name}”.", { name: data.template.name }),
        error: "",
      });
    } catch (err) {
      setSetupState({ saving: false, message: "", error: t(err.message || "Could not save the template.") });
    }
  }

  async function saveAsTemplate() {
    const name = newTemplateName.trim();
    if (!name) {
      setSetupState({ saving: false, message: "", error: t("Give the template a name (at most 120 characters).") });
      return;
    }
    if (sourceTemplate && !hasUnsavedChanges()) {
      setSetupState({
        saving: false,
        message: "",
        error: t("This document is already saved as the template “{name}”.", { name: sourceTemplate.name }),
      });
      return;
    }
    setSetupState({ saving: true, message: "", error: "" });
    try {
      const file = await getCurrentFile();
      if (!file) throw new Error("Open a PDF first.");
      const body = new FormData();
      body.append("pdf", file, file.name || "template.pdf");
      body.append("name", name);
      body.append("description", "");
      body.append("settings", JSON.stringify(currentSetup()));
      const data = await apiFetch("/api/templates", { method: "POST", body });
      linkActiveTemplate(uploadedFile, data.template);
      appliedTemplateFor.current = uploadedFile;
      setShowSaveAsTemplate(false);
      setNewTemplateName("");
      setSetupState({
        saving: false,
        message: t("Saved as the template “{name}”, with these settings.", { name: data.template.name }),
        error: "",
      });
    } catch (err) {
      const message = err.message === "PDF viewer is not available" ? "Open a PDF first." : err.message;
      setSetupState({ saving: false, message: "", error: t(message || "Could not save the template.") });
    }
  }

  // --------------------------------------------------
  // User state
  // --------------------------------------------------

  const isLoggedIn = Boolean(user);

  const accountEmail = user?.mail || user?.email || "";

  const effectiveSenderEmail = isLoggedIn
    ? accountEmail
    : senderEmail;

  const senderName =
    user?.name || user?.username || effectiveSenderEmail;

  // --------------------------------------------------
  // Effects
  // --------------------------------------------------

  useEffect(() => {
    if (DEV_MODE) {
      setIsOpen(true);
    }
  }, []);

  useEffect(() => {
    if (accountEmail) {
      setSenderEmail(accountEmail);
    }
  }, [accountEmail]);

  useEffect(() => {
    if (!isOpen || !isLoggedIn) return undefined;

    let active = true;
    apiFetch("/api/dashboard/recent-signers")
      .then((data) => active && setRecentSigners(data.signers || []))
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen, isLoggedIn]);

  // --------------------------------------------------
  // Signer management
  // --------------------------------------------------

  function addSigner() {
    if (signers.length >= 20) return;

    setSigners((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        name: "",
        mail: "",
      },
    ]);
  }

  function removeSigner(id) {
    setSigners((current) =>
      current.filter((signer) => signer.id !== id)
    );
  }

  function updateSigner(id, field, value) {
    setError("");
    setSigners((current) =>
      current.map((signer) => {
        if (signer.id !== id) return signer;

        const next = { ...signer, [field]: value };

        // Picked a known signer's email: fill in their name too.
        if (field === "mail" && !signer.name.trim()) {
          const known = recentSigners.find(
            (entry) => entry.mail.toLowerCase() === value.trim().toLowerCase()
          );
          if (known?.name) next.name = known.name;
        }

        return next;
      })
    );
  }

  // Emails used by more than one signer (lower-case).
  const duplicateMails = new Set(
    signers
      .map((signer) => signer.mail.trim().toLowerCase())
      .filter((mail, index, all) => mail && all.indexOf(mail) !== index)
  );

  function moveSigner(index, direction) {
    setSigners((current) => {
      const next = [...current];
      const target = index + direction;

      if (target < 0 || target >= next.length) return current;

      [next[index], next[target]] = [next[target], next[index]];

      return next;
    });
  }

  // Drag and drop reordering. Only the grip handle starts a drag, so text
  // in the inputs can still be selected with the mouse.
  const [dragArmedId, setDragArmedId] = useState(null);
  const [dragFrom, setDragFrom] = useState(null);
  const [dropAt, setDropAt] = useState(null); // insert position, 0..signers.length

  function endDrag() {
    setDragArmedId(null);
    setDragFrom(null);
    setDropAt(null);
  }

  function dropSigner() {
    if (dragFrom === null || dropAt === null) return endDrag();
    setSigners((current) => {
      const next = [...current];
      const [moved] = next.splice(dragFrom, 1);
      next.splice(dropAt > dragFrom ? dropAt - 1 : dropAt, 0, moved);
      return next;
    });
    endDrag();
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      email.trim()
    );
  }

  // --------------------------------------------------
  // Registration / login
  // --------------------------------------------------

  function openRegistration() {
    setIsOpen(false);

    // Uses the existing login modal event in your application.
    // The login modal can offer registration as an alternative.
    window.dispatchEvent(new CustomEvent("open-login"));
  }

  // --------------------------------------------------
  // Start signing
  // --------------------------------------------------

  async function handleStartSigning() {
    setError("");

    // An uploaded PDF, or a document made in the editor / from a template.
    if (!uploadedFile && !newPdf) {
      setError(t("No document has been selected."));
      return;
    }

    if (
      !effectiveSenderEmail.trim() ||
      !isValidEmail(effectiveSenderEmail)
    ) {
      setError(t("Please provide a valid email address."));
      return;
    }

    if (!isLoggedIn && !guestAcceptTerms) {
      setError(t("Please accept the Terms of Service and the Data Processing Agreement."));
      return;
    }

    if (waitForPdfApproval && llmCheck && !llmSigningPrompt.trim()) {
      setError(t("Please describe how the document should be signed."));
      return;
    }

    if (usesSignerPassword && signerPassword.length < 6) {
      setError(t("The signer password must be at least 6 characters."));
      return;
    }

    if (
      signers.some(
        (signer) =>
          !signer.name.trim() || !signer.mail.trim()
      )
    ) {
      setError(t("Please enter a name and email for every signer."));
      return;
    }

    if (
      signers.some((signer) => !isValidEmail(signer.mail))
    ) {
      setError(t("Please enter valid email addresses for all signers."));
      return;
    }

    if (duplicateMails.size > 0) {
      setError(t("Each signer needs a different email address."));
      return;
    }

    // Only the settings that apply are listed, to keep the summary short.
    const approvalChecks = [
      sanityCheck && t("Sanity check"),
      llmCheck && t("LLM signing check"),
      signSamePdf && t("Sign same PDF"),
      usesSignerPassword && t("Password protected"),
    ].filter(Boolean);

    const rows = [
      [t("Document"), fileName || t("Untitled document")],
      [t("Signing method"), signMethod === "eid" ? "eID" : t("Email")],
      [t("Signing order"), orderingMatters ? t("Sequential") : t("Any order")],
      [
        t("Wait for PDF approval"),
        waitForPdfApproval
          ? [t("Yes"), ...approvalChecks].join(" · ")
          : t("No"),
      ],
      ...(waitForPdfApproval
        ? [[
            t("Automatic reminders"),
            remindersEnabled
              ? reminderIntervalDays === 1
                ? t("Every day")
                : t("Every {n} days", { n: reminderIntervalDays })
              : t("Disabled"),
          ]]
        : []),
      [t("Email me about the outcome"), notifySender ? t("Yes") : t("No")],
      [t("Access"), isLoggedIn ? t("Account dashboard") : t("One-time email link")],
    ];

    const confirmed = await confirmDialog({
      title: t("Send this contract?"),
      message: t("From {name} ({mail})", { name: senderName, mail: effectiveSenderEmail }),
      rows,
      list: {
        label: `${t("Signers")} (${signers.length})`,
        items: signers.map((signer) =>
          [signer.role?.trim(), signer.name, signer.mail].filter(Boolean).join(" · ")
        ),
      },
      details:
        waitForPdfApproval && llmCheck
          ? { label: t("LLM signing instructions"), text: llmSigningPrompt.trim() }
          : null,
      note: isLoggedIn
        ? t("The contract will be saved to your account and available in your dashboard.")
        : t("A private, one-time access link will be sent to {mail}. You can use it to view the contract and track the signing process.", { mail: effectiveSenderEmail }),
      confirmLabel: t("Send contract"),
    });

    if (!confirmed) {
      return;
    }

    setIsSubmitting(true);

    try {
      const actualFile = await getCurrentFile();

      if (!actualFile) {
        throw new Error(t("Could not retrieve the current PDF."));
      }

      const formData = new FormData();

      formData.append(
        "pdf",
        actualFile,
        actualFile.name || "document.pdf"
      );

      formData.append("sign_method", signMethod);

      formData.append("name", senderName);
      formData.append("mail", effectiveSenderEmail);

      // Only guests need a one-time access link.
      formData.append(
        "guest_access",
        String(!isLoggedIn)
      );

      if (!isLoggedIn) {
        formData.append("sender_email", effectiveSenderEmail);
        formData.append("accept_terms", String(guestAcceptTerms));
      }

      formData.append(
        "ordering_matters",
        String(orderingMatters)
      );

      formData.append("signers", JSON.stringify(signers));

      if (usesSignerPassword) {
        formData.append("signer_password", signerPassword);
      }

      // Mail language for guests (logged-in users use their profile language).
      formData.append("language", language);

      formData.append(
        "reminders_enabled",
        String(waitForPdfApproval && remindersEnabled)
      );
      formData.append("reminder_interval_days", String(reminderIntervalDays));
      formData.append("notify_sender", String(notifySender));

      formData.append(
        "title",
        fileName || t("Untitled document")
      );

      formData.append(
        "signSamePdf",
        String(waitForPdfApproval && signSamePdf)
      );

      formData.append(
        "waitForPdfApproval",
        String(waitForPdfApproval)
      );

      formData.append(
        "llm_check",
        String(waitForPdfApproval && llmCheck)
      );

      formData.append(
        "llm_signing_prompt",
        waitForPdfApproval && llmCheck
          ? llmSigningPrompt.trim()
          : ""
      );

      formData.append(
        "sanity_check",
        String(waitForPdfApproval && sanityCheck)
      );

      // apiFetch adds the CSRF token the server requires.
      await apiFetch("/api/send_contract", {
        method: "POST",
        body: formData,
      });

      // Start the next contract with the same settings.
      saveSettings({
        signMethod,
        orderingMatters,
        waitForPdfApproval,
        signSamePdf,
        sanityCheck,
        remindersEnabled,
        reminderIntervalDays,
        notifySender,
      });

      setIsOpen(false);
      setError("");
      setSigners([{ id: crypto.randomUUID(), name: "", mail: "" }]);
      // The next contract from the same template starts from its setup again.
      appliedTemplateFor.current = null;
      setTemplateNotice("");
      setSetupState({ saving: false, message: "", error: "" });
      setSignerPassword("");
      setPasswordProtect(false);

      await alertDialog({
        title: t("Contract sent"),
        message: isLoggedIn
          ? t("The signers will receive an email with a link to sign. You can follow the progress in your dashboard.")
          : t("The signers will receive an email with a link to sign. We have emailed you a private link to follow the progress."),
      });

    } catch (err) {
      console.error(
        "Error starting signature process:",
        err
      );

      setError(
        t(err.message ||
          "An error occurred while sending the contract.")
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  return (
    <>
      <button
        className="toolbar_button toolbar_button--signature"
        onClick={() => setIsOpen(true)}
      >
        {t("Signature")}
      </button>

      {isOpen && (
        <div
          className="signature-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsOpen(false);
            }
          }}
        >
          <div
            className="signature-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signature-title"
          >
            <button
              type="button"
              className="signature-close"
              onClick={() => setIsOpen(false)}
              aria-label={t("Close")}
            >
              ×
            </button>

            {/* Header */}
            <div className="signature-header">
              <h2 id="signature-title">{t("Send for signature")}</h2>
              <p>
                {t("Set up who signs this document and how the signing process works.")}
              </p>
            </div>

            {templateNotice && (
              <div className="template-setup-notice" role="status">
                {t("Settings from the template “{name}” are filled in. Add the names and email addresses.", { name: templateNotice })}
              </div>
            )}

            {/* Sender / account access */}
            <section className="signature-section">
              {isLoggedIn ? (
                <div className="account-access-card">
                  <div className="account-access-icon">
                    ✓
                  </div>

                  <div className="account-access-content">
                    <strong>{t("Contract saved to your account")}</strong>

                    <p>
                      {t("This contract will be associated with your account and available in your dashboard.")}
                    </p>

                    <span>
                      {accountEmail || t("Logged-in account")}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="guest-access-card">
                    <div className="guest-access-icon">
                      ✉
                    </div>

                    <div className="guest-access-content">
                      <strong>{t("Access your contract by email")}</strong>

                      <p>
                        {t("After sending, we'll email you a private one-time link. From that page you can view your contract, see all signers, and follow the signing progress.")}
                      </p>

                      <label className="signature-field">
                        <span>{t("Your email address")}</span>

                        <input
                          type="email"
                          value={senderEmail}
                          onChange={(e) =>
                            setSenderEmail(e.target.value)
                          }
                          placeholder="you@example.com"
                          autoComplete="email"
                        />
                      </label>

                      <TermsConsent
                        checked={guestAcceptTerms}
                        onChange={(value) => {
                          setGuestAcceptTerms(value);
                          setError("");
                        }}
                        id="guest-terms"
                      />
                    </div>
                  </div>

                  <div className="registration-promo">
                    <div>
                      <strong>
                        {t("Want to keep track of all your contracts?")}
                      </strong>

                      <p>
                        {t("Create a free account to get your own dashboard, revisit previous contracts, track signing activity and manage your documents in one place.")}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={openRegistration}
                    >
                      {t("Register / Log in →")}
                    </button>
                  </div>
                </>
              )}
            </section>

            <div className="signature-divider" />

            {/* Signing method */}
            <section className="signature-section">
              <div className="section-heading">
                <div>
                  <h3>{t("Signing method")}</h3>
                  <p>
                    {t("Choose how recipients will sign the document.")}
                  </p>
                </div>
              </div>

              <div className="sign-method-options">
                <label
                  className={`sign-method-card ${
                    signMethod === "eid" ? "selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="signMethod"
                    value="eid"
                    checked={signMethod === "eid"}
                    onChange={() => setSignMethod("eid")}
                  />

                  <span className="method-card-content">
                    <strong>{t("eID")}</strong>
                    <small>{t("Electronic identification")}</small>
                  </span>
                </label>

                <label
                  className={`sign-method-card ${
                    signMethod === "mail" ? "selected" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="signMethod"
                    value="mail"
                    checked={signMethod === "mail"}
                    onChange={() => setSignMethod("mail")}
                  />

                  <span className="method-card-content">
                    <strong>{t("Email signing")}</strong>
                    <small>{t("Sign through an email invitation")}</small>
                  </span>
                </label>
              </div>
            </section>

            <div className="signature-divider" />

            {/* Signing settings */}
            <section className="signature-section">
              <div className="section-heading">
                <div>
                  <h3>{t("Signing settings")}</h3>
                  <p>
                    {t("Control how the signing process works.")}
                  </p>
                </div>
              </div>

              {/* General */}
              <div className="settings-group">
                <div className="settings-group-title">{t("General")}</div>

                <div className="signature-settings">
                  {/* Signing order */}
                  <label className="setting-row">
                    <input
                      type="checkbox"
                      checked={orderingMatters}
                      onChange={(e) =>
                        setOrderingMatters(e.target.checked)
                      }
                    />

                    <span className="setting-content">
                      <strong>{t("Signing order matters")}</strong>
                      <small>
                        {t("Signers must sign in the order listed below.")}
                      </small>
                    </span>
                  </label>

                  {/* Tell the sender how it went */}
                  <label className="setting-row">
                    <input
                      type="checkbox"
                      checked={notifySender}
                      onChange={(e) => setNotifySender(e.target.checked)}
                    />

                    <span className="setting-content">
                      <strong>{t("Email me about the outcome")}</strong>
                      <small>
                        {t("Get an email when everyone has signed, or if a signer declines.")}
                      </small>
                    </span>
                  </label>
                </div>
              </div>

              {/* PDF approval flow */}
              <div className="settings-group">
                <div className="settings-group-title">{t("PDF approval")}</div>

                <div
                  className={`signature-settings approval-card ${
                    waitForPdfApproval ? "approval-card--open" : ""
                  }`}
                >
                  {/* Master switch */}
                  <label className="setting-row approval-toggle">
                    <span className="setting-content">
                      <strong>{t("Wait for PDF approval")}</strong>
                      <small>
                        {t("Wait for the PDF to be approved before proceeding with the next signing step.")}
                      </small>
                    </span>

                    <input
                      type="checkbox"
                      role="switch"
                      className="setting-switch"
                      checked={waitForPdfApproval}
                      aria-expanded={waitForPdfApproval}
                      aria-controls="approval-settings"
                      onChange={(e) => {
                        setWaitForPdfApproval(e.target.checked);
                        setError("");
                      }}
                    />
                  </label>

                  {/* Additional settings are only available when approval is enabled. */}
                  {waitForPdfApproval && (
                    <div className="approval-settings" id="approval-settings">
                      {/* Document */}
                      <div className="approval-subgroup">
                        <div className="approval-subgroup-title">{t("Document")}</div>

                        <label className="setting-row">
                          <input
                            type="checkbox"
                            checked={signSamePdf}
                            onChange={(e) =>
                              setSignSamePdf(e.target.checked)
                            }
                          />

                          <span className="setting-content">
                            <strong>{t("Sign the same PDF")}</strong>
                            <small>
                              {t("Use the previously signed PDF for the next signer.")}
                            </small>
                          </span>
                        </label>

                        <label className="setting-row">
                          <input
                            type="checkbox"
                            checked={passwordProtect}
                            onChange={(e) => {
                              setPasswordProtect(e.target.checked);
                              setError("");
                            }}
                          />

                          <span className="setting-content">
                            <strong>{t("Protect with a password")}</strong>
                            <small>
                              {t("Signers must enter a password before they can open the document. Share the password with them yourself, e.g. by text message – it is not included in the email.")}
                            </small>
                          </span>
                        </label>

                        {passwordProtect && (
                          <div className="signer-password-field">
                            <label htmlFor="signer-password">{t("Password for signers")}</label>
                            <div className="signer-password-input">
                              <input
                                id="signer-password"
                                type={showSignerPassword ? "text" : "password"}
                                value={signerPassword}
                                autoComplete="new-password"
                                minLength={6}
                                placeholder={t("At least 6 characters")}
                                onChange={(e) => setSignerPassword(e.target.value)}
                              />
                              <button
                                type="button"
                                onClick={() => setShowSignerPassword((v) => !v)}
                              >
                                {showSignerPassword ? t("Hide") : t("Show")}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Checks on the returned PDF */}
                      <div className="approval-subgroup">
                        <div className="approval-subgroup-title">{t("Checks")}</div>

                        <label className="setting-row">
                          <input
                            type="checkbox"
                            checked={sanityCheck}
                            onChange={(e) =>
                              setSanityCheck(e.target.checked)
                            }
                          />

                          <span className="setting-content">
                            <strong>
                              {t("Sanity check")}
                              <span className="setting-badge">{t("Recommended")}</span>
                            </strong>
                            <small>
                              {t("Basic checks, such as checking that the signed PDF was received and that the received message is not empty. If validation fails, retry sending the document to the signer.")}
                            </small>
                          </span>
                        </label>

                        <label className="setting-row">
                          <input
                            type="checkbox"
                            checked={llmCheck}
                            onChange={(e) => {
                              setLlmCheck(e.target.checked);
                              setError("");
                            }}
                          />

                          <span className="setting-content">
                            <strong>{t("LLM signing check")}</strong>
                            <small>
                              {t("Use an LLM to analyse the document and check whether the signing process follows your instructions.")}
                            </small>
                            <small className="llm-disclosure">
                              {t("The returned document and your instructions are sent to Google (Gemini) for analysis and are not used to train AI. AI can make mistakes: the result is guidance, not legal advice.")}
                            </small>
                          </span>
                        </label>

                        {llmCheck && (
                          <div className="llm-signing-prompt">
                            <label htmlFor="llm-signing-prompt">
                              {t("Signing instructions")}
                            </label>

                            <p>
                              {t("Describe how the document is supposed to be signed by the different parties. These instructions will be used by the LLM when analysing the document.")}
                            </p>

                            <textarea
                              id="llm-signing-prompt"
                              value={llmSigningPrompt}
                              onChange={(e) =>
                                setLlmSigningPrompt(e.target.value)
                              }
                              placeholder={t("Example: The employer should sign first, followed by the employee. Both parties must sign the final agreement, and the employee should not sign before the employer has approved the terms.")}
                              rows={5}
                              maxLength={10000}
                            />

                            <span className="llm-prompt-counter">
                              {t("{count} / 10,000 characters", { count: llmSigningPrompt.length })}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Follow-up */}
                      <div className="approval-subgroup">
                        <div className="approval-subgroup-title">{t("Follow-up")}</div>

                        <div className="setting-row setting-row--with-control">
                          <input
                            id="reminders-enabled"
                            type="checkbox"
                            checked={remindersEnabled}
                            onChange={(e) => setRemindersEnabled(e.target.checked)}
                          />

                          <label className="setting-content" htmlFor="reminders-enabled">
                            <strong>{t("Automatic reminders")}</strong>
                            <small>
                              {t("Remind signers who have not answered, up to 3 times per step (email and MitID).")}
                            </small>
                          </label>

                          <select
                            className="setting-select"
                            value={reminderIntervalDays}
                            disabled={!remindersEnabled}
                            aria-label={t("Reminder interval")}
                            onChange={(e) => setReminderIntervalDays(Number(e.target.value))}
                          >
                            {[1, 2, 3, 5, 7].map((days) => (
                              <option key={days} value={days}>
                                {days === 1 ? t("Every day") : t("Every {n} days", { n: days })}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <div className="signature-divider" />

            {/* Signers */}
            <section className="signature-section">
              <div className="signers-heading">
                <div>
                  <h3>{t("Signers")}</h3>
                  <p>
                    {t("Add the people who need to sign this document.")}
                  </p>
                </div>

                <span className="signer-count">
                  {signers.length} / 20
                </span>
              </div>

              {recentSigners.length > 0 && (
                <datalist id="recent-signer-mails">
                  {recentSigners.map((entry) => (
                    <option key={entry.mail} value={entry.mail}>
                      {entry.name}
                    </option>
                  ))}
                </datalist>
              )}

              <div className="signer-list">
                {signers.map((signer, index) => (
                  <div
                    className={[
                      "signer-card",
                      dragFrom === index && "signer-card--dragging",
                      dragFrom !== null && dropAt === index && "signer-card--drop-before",
                      dragFrom !== null && dropAt === index + 1 && index === signers.length - 1 && "signer-card--drop-after",
                    ].filter(Boolean).join(" ")}
                    key={signer.id}
                    draggable={dragArmedId === signer.id}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", String(index));
                      setDragFrom(index);
                    }}
                    onDragOver={(event) => {
                      if (dragFrom === null) return;
                      event.preventDefault();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const after = event.clientY > rect.top + rect.height / 2;
                      const position = after ? index + 1 : index;
                      // Dropping right above or below itself changes nothing.
                      const noop = position === dragFrom || position === dragFrom + 1;
                      setDropAt(noop ? null : position);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      dropSigner();
                    }}
                    onDragEnd={endDrag}
                  >
                    <div
                      className="signer-handle"
                      title={t("Drag to reorder")}
                      onPointerDown={() => setDragArmedId(signer.id)}
                      onPointerUp={() => setDragArmedId(null)}
                    >
                      <FaGripVertical className="signer-handle__grip" aria-hidden="true" />
                      <div className="signer-number">
                        {index + 1}
                      </div>
                    </div>

                    <div className="signer-fields">
                      <label className="signer-field signer-field--role">
                        <span>{t("Role (optional)")}</span>

                        <input
                          className="signer-role-input"
                          type="text"
                          value={signer.role || ""}
                          maxLength={60}
                          onChange={(e) => updateSigner(signer.id, "role", e.target.value)}
                          placeholder={t("E.g. Landlord, Tenant")}
                        />
                      </label>

                      <label className="signer-field">
                        <span>{t("Name")}</span>

                        <input
                          className="signer-name-input"
                          type="text"
                          value={signer.name}
                          onChange={(e) =>
                            updateSigner(
                              signer.id,
                              "name",
                              e.target.value
                            )
                          }
                          placeholder={t("Full name")}
                        />
                      </label>

                      <label className="signer-field">
                        <span>{t("Email address")}</span>

                        <input
                          type="email"
                          value={signer.mail}
                          list={recentSigners.length ? "recent-signer-mails" : undefined}
                          aria-invalid={duplicateMails.has(signer.mail.trim().toLowerCase())}
                          onChange={(e) =>
                            updateSigner(
                              signer.id,
                              "mail",
                              e.target.value
                            )
                          }
                          placeholder="name@example.com"
                        />

                        {duplicateMails.has(signer.mail.trim().toLowerCase()) ? (
                          <small className="signer-field-hint signer-field-hint--error">
                            {t("This email is used for more than one signer.")}
                          </small>
                        ) : (
                          suggestEmail(signer.mail) && (
                            <small className="signer-field-hint">
                              {t("Did you mean")}{" "}
                              <button
                                type="button"
                                onClick={() =>
                                  updateSigner(signer.id, "mail", suggestEmail(signer.mail))
                                }
                              >
                                {suggestEmail(signer.mail)}
                              </button>
                              ?
                            </small>
                          )
                        )}
                      </label>
                    </div>

                    <div className="signer-controls">
                      <button
                        type="button"
                        className="icon-button"
                        title={t("Move up")}
                        aria-label={t("Move signer {n} up", { n: index + 1 })}
                        disabled={index === 0}
                        onClick={() =>
                          moveSigner(index, -1)
                        }
                      >
                        ↑
                      </button>

                      <button
                        type="button"
                        className="icon-button"
                        title={t("Move down")}
                        aria-label={t("Move signer {n} down", { n: index + 1 })}
                        disabled={index === signers.length - 1}
                        onClick={() =>
                          moveSigner(index, 1)
                        }
                      >
                        ↓
                      </button>

                      {signers.length > 1 && (
                        <button
                          type="button"
                          className="icon-button remove-signer"
                          title={t("Remove signer")}
                          aria-label={t("Remove signer {n}", { n: index + 1 })}
                          onClick={() =>
                            removeSigner(signer.id)
                          }
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="add-signer-row">
                <span>
                  {signers.length >= 20
                    ? t("Maximum number of signers reached")
                    : t("Need another signer?")}
                </span>

                <button
                  type="button"
                  className="add-signer-button"
                  disabled={signers.length >= 20}
                  onClick={addSigner}
                >
                  {t("+ Add signer")}
                </button>
              </div>

              {orderingMatters && (
                <div className="signing-order-hint">
                  <span>ⓘ</span>
                  {t("Signers will be invited sequentially, starting with signer 1.")}
                </div>
              )}
            </section>

            {/* Save these settings in a template (logged-in users) */}
            {isLoggedIn && (
              <section className="template-setup-save">
                {sourceTemplate ? (
                  <button
                    type="button"
                    className="template-setup-button"
                    onClick={saveSetupToTemplate}
                    disabled={setupState.saving || isSubmitting}
                  >
                    {setupState.saving
                      ? t("Saving...")
                      : t("Save these settings to the template “{name}”", { name: sourceTemplate.name })}
                  </button>
                ) : showSaveAsTemplate ? (
                  <div className="template-setup-form">
                    <input
                      type="text"
                      value={newTemplateName}
                      maxLength={120}
                      autoFocus
                      placeholder={t("Template name, e.g. Lease contract – standard")}
                      aria-label={t("Template name")}
                      onChange={(e) => setNewTemplateName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="template-setup-button"
                      onClick={saveAsTemplate}
                      disabled={setupState.saving || !newTemplateName.trim()}
                    >
                      {setupState.saving ? t("Saving...") : t("Save")}
                    </button>
                    <button type="button" className="template-setup-link" onClick={() => setShowSaveAsTemplate(false)}>
                      {t("Cancel")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="template-setup-link"
                    onClick={() => {
                      setNewTemplateName((fileName || "").replace(/\.(pdf|docx?)$/i, ""));
                      setShowSaveAsTemplate(true);
                      setSetupState({ saving: false, message: "", error: "" });
                    }}
                  >
                    {t("Save this document and these settings as a template")}
                  </button>
                )}
                {setupState.message && <p className="template-setup-message">{setupState.message}</p>}
                {setupState.error && <p className="template-setup-message template-setup-message--error">{setupState.error}</p>}
              </section>
            )}

            {/* Error */}
            {error && (
              <div className="signature-error" role="alert">
                <span>!</span>
                {error}
              </div>
            )}

            {/* Footer */}
            <div className="signature-footer">
              <button
                className="signature-cancel-button"
                onClick={() => setIsOpen(false)}
                disabled={isSubmitting}
              >
                {t("Cancel")}
              </button>

              <button
                className="signature-submit-button"
                onClick={handleStartSigning}
                disabled={isSubmitting}
              >
                {isSubmitting ? t("Sending...") : t("Review & send")}

                {!isSubmitting && <span>→</span>}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
