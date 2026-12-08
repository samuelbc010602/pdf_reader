// Profile page: name, site language (also used for contract mails),
// login email, password and log out.
import { useContext, useState } from "react";
import {
  FaTimes,
  FaUser,
  FaGlobe,
  FaEnvelope,
  FaLock,
  FaSignOutAlt,
  FaCheck,
  FaTrashAlt,
} from "react-icons/fa";

import { AuthContext, NavigationContext } from "@/contexts";
import { apiFetch } from "@/api";
import { LANGUAGES, useI18n } from "@/i18n";
import { confirmDialog } from "@/components/dialog/dialog";
import { LegalLinks } from "@/legal/LegalLinks";
import "./Profile.css";

const MIN_PASSWORD_LENGTH = 12;

// Small helper: { saving, saved, error } per form section.
function useSectionState() {
  const [state, setState] = useState({ saving: false, saved: false, error: "" });

  return [
    state,
    {
      start: () => setState({ saving: true, saved: false, error: "" }),
      done: () => setState({ saving: false, saved: true, error: "" }),
      fail: (error) => setState({ saving: false, saved: false, error }),
      reset: () => setState({ saving: false, saved: false, error: "" }),
    },
  ];
}

export default function Profile({ onClose }) {
  const { user, setUser } = useContext(AuthContext);
  const { navigateTo } = useContext(NavigationContext);
  const { t, language } = useI18n();

  const [name, setName] = useState(user?.name || "");
  const [nameState, nameActions] = useSectionState();

  const [languageState, languageActions] = useSectionState();

  const [newMail, setNewMail] = useState("");
  const [mailPassword, setMailPassword] = useState("");
  const [mailState, mailActions] = useSectionState();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordState, passwordActions] = useSectionState();

  const [loggingOut, setLoggingOut] = useState(false);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteState, deleteActions] = useSectionState();

  if (!user) return null;

  const initials = (user.name || user.mail || "?")
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // Server messages are English; translate the ones we know.
  const errorText = (err, fallback) => t(err?.message || fallback);

  // --------------------------------------------------
  // Handlers
  // --------------------------------------------------

  const saveName = async (event) => {
    event.preventDefault();
    if (!name.trim()) {
      nameActions.fail(t("Name cannot be empty"));
      return;
    }

    nameActions.start();
    try {
      const updated = await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim() }),
      });
      setUser((current) => ({ ...current, ...updated }));
      nameActions.done();
    } catch (err) {
      nameActions.fail(errorText(err, "Could not save your name."));
    }
  };

  const saveLanguage = async (code) => {
    if (code === language) return;

    languageActions.start();
    try {
      const updated = await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ language: code }),
      });
      // App.jsx switches the site language when user.language changes.
      setUser((current) => ({ ...current, ...updated }));
      languageActions.done();
    } catch (err) {
      languageActions.fail(errorText(err, "Could not change the language."));
    }
  };

  const saveMail = async (event) => {
    event.preventDefault();
    mailActions.start();
    try {
      const updated = await apiFetch("/api/profile/email", {
        method: "POST",
        body: JSON.stringify({
          mail: newMail.trim().toLowerCase(),
          password: mailPassword,
        }),
      });
      setUser((current) => ({ ...current, ...updated }));
      setNewMail("");
      setMailPassword("");
      mailActions.done();
    } catch (err) {
      mailActions.fail(errorText(err, "Could not change your email."));
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      passwordActions.fail(
        t("The new password must be at least {n} characters", { n: MIN_PASSWORD_LENGTH })
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      passwordActions.fail(t("Passwords do not match."));
      return;
    }

    passwordActions.start();
    try {
      await apiFetch("/api/profile/password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      passwordActions.done();
    } catch (err) {
      passwordActions.fail(errorText(err, "Could not change your password."));
    }
  };

  // GDPR erasure: deletes the account, its contracts and stored PDFs.
  const deleteAccount = async (event) => {
    event.preventDefault();
    const confirmed = await confirmDialog({
      title: t("Delete your account?"),
      message: t("Your account, all your contracts, signers and stored documents are deleted permanently. Download any signed documents you need first. This cannot be undone."),
      confirmLabel: t("Delete account"),
      tone: "danger",
    });
    if (!confirmed) return;

    deleteActions.start();
    try {
      await apiFetch("/api/profile/delete", {
        method: "POST",
        body: JSON.stringify({ password: deletePassword }),
      });
      setUser(null);
      navigateTo("editor");
    } catch (err) {
      deleteActions.fail(errorText(err, "Could not delete your account."));
    }
  };

  const logout = async () => {
    setLoggingOut(true);
    try {
      await apiFetch("/api/logout", { method: "POST" });
    } catch {
      // Already logged out on the server; clear the client anyway.
    }
    setUser(null);
    navigateTo("editor");
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  const renderStatus = (state, savedText = t("Saved")) =>
    state.error ? (
      <p className="profile-status profile-status--error" role="alert">
        {state.error}
      </p>
    ) : state.saved ? (
      <p className="profile-status profile-status--ok">
        <FaCheck /> {savedText}
      </p>
    ) : null;

  return (
    <div className="profile-page">
      <div className="profile-top-bar">
        <button type="button" className="dashboard-cancel" onClick={onClose}>
          <FaTimes /> {t("Close")}
        </button>
      </div>

      <header className="profile-header">
        <div className="profile-avatar">{initials}</div>
        <div>
          <h1>{user.name}</h1>
          <p>{user.mail}</p>
        </div>
      </header>

      <div className="profile-grid">
        {/* Name */}
        <section className="profile-card">
          <h2>
            <FaUser /> {t("Personal details")}
          </h2>
          <p className="profile-card__hint">
            {t("Your name is shown to signers as the sender of your contracts.")}
          </p>

          <form onSubmit={saveName} className="profile-form">
            <label className="profile-field">
              <span>{t("Name")}</span>
              <input
                type="text"
                value={name}
                maxLength={254}
                autoComplete="name"
                onChange={(e) => {
                  setName(e.target.value);
                  nameActions.reset();
                }}
              />
            </label>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-button"
                disabled={nameState.saving || name.trim() === (user.name || "")}
              >
                {nameState.saving ? t("Saving...") : t("Save name")}
              </button>
            </div>
            {renderStatus(nameState)}
          </form>
        </section>

        {/* Language */}
        <section className="profile-card">
          <h2>
            <FaGlobe /> {t("Language")}
          </h2>
          <p className="profile-card__hint">
            {t("Used for the website and for the emails sent to signers of your new contracts.")}
          </p>

          <div className="profile-languages" role="radiogroup" aria-label={t("Language")}>
            {LANGUAGES.map((entry) => (
              <button
                key={entry.code}
                type="button"
                role="radio"
                aria-checked={language === entry.code}
                className={`profile-language ${language === entry.code ? "selected" : ""}`}
                disabled={languageState.saving}
                onClick={() => saveLanguage(entry.code)}
              >
                <span className="profile-language__code">{entry.code.toUpperCase()}</span>
                <span>{entry.label}</span>
                {language === entry.code && <FaCheck className="profile-language__check" />}
              </button>
            ))}
          </div>
          {renderStatus(languageState, t("Language changed"))}
        </section>

        {/* Email */}
        <section className="profile-card">
          <h2>
            <FaEnvelope /> {t("Email address")}
          </h2>
          <p className="profile-card__hint">
            {t("You log in with this address. Current: {mail}", { mail: user.mail })}
          </p>

          <form onSubmit={saveMail} className="profile-form">
            <label className="profile-field">
              <span>{t("New email address")}</span>
              <input
                type="email"
                value={newMail}
                autoComplete="email"
                placeholder="you@example.com"
                required
                onChange={(e) => {
                  setNewMail(e.target.value);
                  mailActions.reset();
                }}
              />
            </label>

            <label className="profile-field">
              <span>{t("Current password")}</span>
              <input
                type="password"
                value={mailPassword}
                autoComplete="current-password"
                required
                onChange={(e) => setMailPassword(e.target.value)}
              />
            </label>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-button"
                disabled={mailState.saving || !newMail.trim() || !mailPassword}
              >
                {mailState.saving ? t("Saving...") : t("Change email")}
              </button>
            </div>
            {renderStatus(mailState, t("Email changed"))}
          </form>
        </section>

        {/* Password */}
        <section className="profile-card">
          <h2>
            <FaLock /> {t("Password")}
          </h2>
          <p className="profile-card__hint">
            {t("Use a long, unique password that you don't use elsewhere.")}
          </p>

          <form onSubmit={savePassword} className="profile-form">
            <label className="profile-field">
              <span>{t("Current password")}</span>
              <input
                type="password"
                value={currentPassword}
                autoComplete="current-password"
                required
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  passwordActions.reset();
                }}
              />
            </label>

            <label className="profile-field">
              <span>{t("New password")}</span>
              <input
                type="password"
                value={newPassword}
                autoComplete="new-password"
                placeholder={t("At least {n} characters", { n: MIN_PASSWORD_LENGTH })}
                required
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  passwordActions.reset();
                }}
              />
            </label>

            <label className="profile-field">
              <span>{t("Confirm new password")}</span>
              <input
                type="password"
                value={confirmPassword}
                autoComplete="new-password"
                required
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  passwordActions.reset();
                }}
              />
            </label>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-button"
                disabled={passwordState.saving || !currentPassword || !newPassword}
              >
                {passwordState.saving ? t("Saving...") : t("Change password")}
              </button>
            </div>
            {renderStatus(passwordState, t("Password changed"))}
          </form>
        </section>

        {/* Delete account */}
        <section className="profile-card profile-card--danger">
          <h2>
            <FaTrashAlt /> {t("Delete account")}
          </h2>
          <p className="profile-card__hint">
            {t("Permanently deletes your account, contracts and stored documents. Signed contracts archived by SIGNITS are kept there as part of the signing.")}
          </p>

          <form onSubmit={deleteAccount} className="profile-form">
            <label className="profile-field">
              <span>{t("Current password")}</span>
              <input
                type="password"
                value={deletePassword}
                autoComplete="current-password"
                required
                onChange={(e) => {
                  setDeletePassword(e.target.value);
                  deleteActions.reset();
                }}
              />
            </label>

            <div className="profile-actions">
              <button
                type="submit"
                className="profile-button profile-button--danger"
                disabled={deleteState.saving || !deletePassword}
              >
                {deleteState.saving ? t("Deleting...") : t("Delete account")}
              </button>
            </div>
            {renderStatus(deleteState)}
          </form>
        </section>
      </div>

      <div className="profile-logout">
        <button
          type="button"
          className="profile-button profile-button--danger"
          onClick={logout}
          disabled={loggingOut}
        >
          <FaSignOutAlt /> {loggingOut ? t("Logging out...") : t("Log out")}
        </button>
      </div>

      <LegalLinks className="profile-legal" />
    </div>
  );
}
