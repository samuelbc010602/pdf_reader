
import { useState } from "react";
import { apiFetch } from "../../api";
import "./Login.css";
import Wordmark from "@/components/Wordmark";
import { LegalLinks, TermsConsent } from "@/legal/LegalLinks";
import { useI18n } from "@/i18n";

export default function Login({ onLogin, onCancel }) {
  const { t, language } = useI18n();
  const [mode, setMode] = useState("login");

  const [mail, setMail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // "Forgot password": confirmation shown after the reset link was requested.
  const [info, setInfo] = useState("");

  const isRegister = mode === "register";
  const isForgot = mode === "forgot";

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setInfo("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }

  async function requestReset() {
    setLoading(true);
    try {
      const data = await apiFetch("/api/password/forgot", {
        method: "POST",
        body: JSON.stringify({ mail: mail.trim().toLowerCase() }),
      });
      setInfo(t(data.message || "If an account exists for this email, we have sent a link to reset the password."));
    } catch (err) {
      setError(t(err.message || "Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (isForgot) {
      await requestReset();
      return;
    }

    if (isRegister && !acceptTerms) {
      setError(t("Please accept the Terms of Service and the Data Processing Agreement."));
      return;
    }

    if (isRegister && password !== confirmPassword) {
      setError(t("Passwords do not match."));
      return;
    }

    // Same rule as the server (MIN_PASSWORD_LENGTH in auth_routes.py).
    if (isRegister && password.length < 12) {
      setError(t("The password must be at least 12 characters."));
      return;
    }

    setLoading(true);

    try {
      if (isRegister) {
        await apiFetch("/api/register", {
          method: "POST",
          body: JSON.stringify({
            mail: mail.trim().toLowerCase(),
            name: name.trim(),
            password,
            // New accounts start in the language the site is shown in.
            language,
            accept_terms: acceptTerms,
          }),
        });
      }

      // Authenticate using the same mail and password.
      await apiFetch("/api/login", {
        method: "POST",
        body: JSON.stringify({
          mail: mail.trim().toLowerCase(),
          password,
          remember,
        }),
      });

      // Retrieve the authenticated user.
      const user = await apiFetch("/api/me");

      setPassword("");
      setConfirmPassword("");

      onLogin(user);

    } catch (err) {
      setError(t(err.message || "Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">

        <aside className="auth-hero">
          <div className="auth-brand">
            <Wordmark className="wordmark--light" />
          </div>

          <div className="auth-hero-content">
            <h1>
              {t("Edit PDFs.")}
              <br />
              <span>{t("Sign with MitID.")}</span>
            </h1>

            <p>
              {t("With an account, all your contracts and their signing status are on one dashboard.")}
            </p>

            <div className="auth-document-art" aria-hidden="true">
              <div className="auth-paper">
                <div className="paper-line paper-line-short" />
                <div className="paper-line" />
                <div className="paper-line paper-line-medium" />
                <div className="paper-line paper-line-short" />
                <div className="paper-signature">〰</div>
              </div>

              <div className="auth-shield">✓</div>
            </div>
          </div>

        </aside>

        <main className={`auth-main ${isRegister ? "auth-main--register" : ""}`}>

          <button
            type="button"
            className="auth-cancel"
            onClick={onCancel}
            aria-label={t("Close login")}
          >
            ✕
          </button>
          <div className="auth-mobile-brand">
            <Wordmark />
          </div>

          <div
            className="auth-tabs"
            role="tablist"
            aria-label={t("Authentication")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              className={`auth-tab ${!isRegister ? "selected" : ""}`}
              onClick={() => changeMode("login")}
            >
              {t("Log in")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              className={`auth-tab ${isRegister ? "selected" : ""}`}
              onClick={() => changeMode("register")}
            >
              {t("Create account")}
            </button>
          </div>

          <div className="auth-heading">
            <span className="auth-heading-icon">
              {isRegister ? "✦" : "↗"}
            </span>

            <h2>
              {isForgot
                ? t("Reset your password")
                : isRegister
                  ? t("Create your account")
                  : t("Welcome back")}
            </h2>

            <p>
              {isForgot
                ? t("Enter your email address and we will send you a link to choose a new password.")
                : isRegister
                  ? t("Create an account to keep track of your contracts.")
                  : t("Log in to see your contracts.")}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>

            {/* Mail address */}
            <div className="auth-field">
              <label htmlFor="auth-mail">{t("Email address")}</label>

              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  @
                </span>

                <input
                  id="auth-mail"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={mail}
                  onChange={(e) => setMail(e.target.value)}
                  maxLength={254}
                  required
                />
              </div>
            </div>

            {/* Name: registration only */}
            {isRegister && (
              <div className="auth-field">
                <label htmlFor="auth-name">{t("Name")}</label>

                <div className="auth-input-wrap">
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    placeholder={t("Your name")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={254}
                    required
                  />
                </div>
              </div>
            )}

            {/* Password */}
            {!isForgot && (<>
            {/* Password + confirmation side by side on wide screens */}
            <div className={isRegister ? "auth-pair" : "auth-contents"}>
            <div className="auth-field">
              <label htmlFor="auth-password">{t("Password")}</label>

              <div className="auth-input-wrap">
                <span className="auth-input-icon" aria-hidden="true">
                  ◈
                </span>

                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    isRegister ? "new-password" : "current-password"
                  }
                  placeholder={
                    isRegister
                      ? t("At least {n} characters", { n: 12 })
                      : t("Enter your password")
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={1024}
                  required
                />

                <button
                  className="auth-password-toggle"
                  type="button"
                  onClick={() =>
                    setShowPassword((previous) => !previous)
                  }
                  aria-label={
                    showPassword ? t("Hide password") : t("Show password")
                  }
                >
                  {showPassword ? t("Hide") : t("Show")}
                </button>
              </div>

              {isRegister && (
                <span className="auth-hint">
                  {t("Use a long, unique password that you don't use elsewhere.")}
                </span>
              )}
            </div>

            {/* Confirm password: registration only */}
            {isRegister && (
              <div className="auth-field">
                <label htmlFor="auth-confirm-password">
                  {t("Confirm password")}
                </label>

                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    ◈
                  </span>

                  <input
                    id="auth-confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={t("Enter your password again")}
                    value={confirmPassword}
                    onChange={(e) =>
                      setConfirmPassword(e.target.value)
                    }
                    maxLength={1024}
                    required
                  />
                </div>
              </div>
            )}

            </div>

            {/* Stay logged in across visits + forgot password, one row */}
            <div className={`auth-row ${isRegister ? "auth-row--register" : ""}`}>
              <label className="auth-remember">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span title={t("Stay logged in on this device for 30 days")}>
                  {t("Remember me")}
                  <small>{t("Stay logged in on this device for 30 days")}</small>
                </span>
              </label>

              {!isRegister && (
                <button
                  type="button"
                  className="auth-forgot"
                  onClick={() => changeMode("forgot")}
                >
                  {t("Forgot password?")}
                </button>
              )}
            </div>
            </>)}

            {isRegister && (
              <TermsConsent checked={acceptTerms} onChange={setAcceptTerms} id="auth-terms" />
            )}

            {info && (
              <div className="auth-info" role="status">
                {info}
              </div>
            )}

            {/* Error message */}
            {error && (
              <div className="auth-error" role="alert">
                <span aria-hidden="true">!</span>
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              className="auth-submit"
              type="submit"
              disabled={loading}
            >
              <span>
                {loading
                  ? isForgot
                    ? t("Sending...")
                    : isRegister
                      ? t("Creating account...")
                      : t("Logging in...")
                  : isForgot
                    ? t("Send reset link")
                    : isRegister
                      ? t("Create account")
                      : t("Log in")}
              </span>

              {!loading && (
                <span aria-hidden="true">→</span>
              )}
            </button>

          </form>

          <div className="auth-divider">
            <span />
            <span>{t("OR")}</span>
            <span />
          </div>

          <p className="auth-switch">
            {isRegister || isForgot
              ? t("Already have an account?")
              : t("New to eidasign?")}

            <button
              type="button"
              onClick={() =>
                changeMode(isRegister || isForgot ? "login" : "register")
              }
            >
              {isRegister || isForgot ? t("Log in") : t("Create an account")}
            </button>
          </p>

          <div className="auth-security">
            <span className="auth-security-icon">✓</span>
            <span>{t("Your data is stored in the EU.")}</span>
          </div>

        </main>
      </div>

      <p className="auth-copyright">
        eidasign
      </p>
      <LegalLinks className="auth-legal" />
    </div>
  );
}
