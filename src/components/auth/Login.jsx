
import { useState } from "react";
import { apiFetch } from "../../api";
import "./Login.css";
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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isRegister = mode === "register";

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (isRegister && password !== confirmPassword) {
      setError(t("Passwords do not match."));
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
            <div className="auth-brand-icon">P</div>
            <span>PDF Pro</span>
          </div>

          <div className="auth-hero-content">
            <span className="auth-eyebrow">
              {t("YOUR WORKSPACE, REIMAGINED")}
            </span>

            <h1>
              {t("Your documents.")}
              <br />
              <span>{t("Securely.")}</span>
            </h1>

            <p>
              {t("Edit, organize and manage your PDFs in one place. Your workspace is ready whenever you are.")}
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

          <div className="auth-hero-footer">
            <span className="auth-status-dot" />
            {t("Your workspace, always within reach")}
          </div>
        </aside>

        <main className="auth-main">

          <button
            type="button"
            className="auth-cancel"
            onClick={onCancel}
            aria-label={t("Close login")}
          >
            ✕
          </button>
          <div className="auth-mobile-brand">
            <div className="auth-brand-icon">P</div>
            <span>PDF Pro</span>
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
              {isRegister ? t("Create your account") : t("Welcome back")}
            </h2>

            <p>
              {isRegister
                ? t("Get started with your personal PDF workspace.")
                : t("Log in to access your documents and pick up where you left off.")}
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

            {/* Stay logged in across visits */}
            <label className="auth-remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>
                {t("Remember me")}
                <small>{t("Stay logged in on this device for 30 days")}</small>
              </span>
            </label>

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
                  ? isRegister
                    ? t("Creating account...")
                    : t("Logging in...")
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
            <span>{t("YOUR DOCUMENT WORKSPACE")}</span>
            <span />
          </div>

          <p className="auth-switch">
            {isRegister
              ? t("Already have an account?")
              : t("New to PDF Pro?")}

            <button
              type="button"
              onClick={() =>
                changeMode(isRegister ? "login" : "register")
              }
            >
              {isRegister ? t("Log in") : t("Create an account")}
            </button>
          </p>

          <div className="auth-security">
            <span className="auth-security-icon">✓</span>
            <span>{t("Your privacy matters. Your documents stay yours.")}</span>
          </div>

        </main>
      </div>

      <p className="auth-copyright">
        PDF Pro <span>·</span> {t("Your documents, your workspace")}
      </p>
    </div>
  );
}
