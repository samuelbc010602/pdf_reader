// Footer row with links to the legal pages, and the Terms checkbox used at
// signup and when a guest sends a contract.
import { useI18n } from "@/i18n";
import "./legal.css";

export function LegalLinks({ className = "" }) {
  const { t } = useI18n();
  return (
    <nav className={`legal-links ${className}`} aria-label={t("Legal")}>
      <a href="/terms">{t("Terms")}</a>
      <a href="/privacy">{t("Privacy")}</a>
      <a href="/dpa">{t("Data Processing Agreement")}</a>
      <a href="/cookies">{t("Cookies")}</a>
    </nav>
  );
}

// "I accept the {terms} and the {dpa}, and I have read the {privacy}."
// Links open in a new tab so a half-filled form is not lost.
export function TermsConsent({ checked, onChange, id = "terms-consent" }) {
  const { t } = useI18n();
  const links = {
    terms: ["/terms", t("Terms of Service")],
    dpa: ["/dpa", t("Data Processing Agreement")],
    privacy: ["/privacy", t("Privacy Policy")],
  };
  const parts = t("I accept the {terms} and the {dpa}, and I have read the {privacy}.").split(/(\{\w+\})/);

  return (
    <label className="terms-consent" htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        required
      />
      <span>
        {parts.map((part, index) => {
          const key = part.slice(1, -1);
          if (!links[key]) return part;
          const [href, label] = links[key];
          return (
            <a key={index} href={href} target="_blank" rel="noopener">
              {label}
            </a>
          );
        })}
      </span>
    </label>
  );
}
