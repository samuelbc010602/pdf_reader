// /reset-password/<token>: choose a new password from the link mailed by
// "Forgot password?" (backend: routes/auth_routes.py reset_password).
import { useEffect, useState } from "react";
import { apiFetch } from "@/api";
import { useI18n } from "@/i18n";
import Wordmark from "@/components/Wordmark";
import { LegalLinks } from "@/legal/LegalLinks";
import "./ResetPassword.css";

const MIN_PASSWORD_LENGTH = 12;

export default function ResetPassword() {
  const { t, setLanguage } = useI18n();
  const token = window.location.pathname.split("/").filter(Boolean)[1] || "";

  // The mail links with ?lang=<the account's language>.
  useEffect(() => {
    const lang = new URLSearchParams(window.location.search).get("lang");
    if (lang) setLanguage(lang);
  }, [setLanguage]);

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(t("The password must be at least 12 characters."));
      return;
    }
    if (password !== confirm) {
      setError(t("Passwords do not match."));
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/password/reset", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
      // Drop the token from the address bar and history.
      window.history.replaceState(null, "", "/reset-password/done");
    } catch (err) {
      setError(t(err.message || "Something went wrong. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="reset-page">
      <header className="reset-header">
        <a href="/" aria-label="eidasign"><Wordmark /></a>
      </header>

      <main className="reset-card">
        {done ? (
          <>
            <h1>{t("Password changed")}</h1>
            <p>{t("Your password has been changed. You can now log in.")}</p>
            <a className="reset-button" href="/">{t("Go to eidasign")}</a>
          </>
        ) : (
          <form onSubmit={submit}>
            <h1>{t("Choose a new password")}</h1>
            <p>{t("You will be logged out on all devices.")}</p>

            <label>
              <span>{t("New password")}</span>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={t("At least {n} characters", { n: MIN_PASSWORD_LENGTH })}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                maxLength={1024}
                required
                autoFocus
              />
            </label>

            <label>
              <span>{t("Confirm new password")}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                maxLength={1024}
                required
              />
            </label>

            {error && <div className="reset-error" role="alert">{error}</div>}

            <button type="submit" className="reset-button" disabled={saving || !password || !confirm}>
              {saving ? t("Saving...") : t("Change password")}
            </button>
          </form>
        )}
      </main>

      <LegalLinks className="reset-legal" />
    </div>
  );
}
