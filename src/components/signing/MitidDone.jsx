// Return page after MitID for contracts sent straight to Signits (no
// personal signing page): /mitid-done?lang=<language>. Signits redirects
// here instead of showing its own end page.
import { useEffect } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import Wordmark from "@/components/Wordmark";
import { useI18n } from "@/i18n";
import { LegalLinks } from "@/legal/LegalLinks";
import "./SignPage.css";

export default function MitidDone() {
  const { t, setLanguage } = useI18n();

  useEffect(() => {
    const language = new URLSearchParams(window.location.search).get("lang");
    if (language) setLanguage(language);
  }, [setLanguage]);

  return (
    <div className="sign-page">
      <nav className="sign-nav">
        <Wordmark />
        <span className="sign-nav__secure">
          <ShieldCheck size={16} /> {t("Secure signing")}
        </span>
      </nav>

      <main className="sign-main">
        <section className="sign-card sign-status sign-status--success">
          <div className="sign-status__icon"><CheckCircle2 /></div>
          <h2>{t("Thank you – your MitID signature has been received")}</h2>
          <p>
            {t("Your signature has been registered, and the sender is notified when everyone has signed. You can close this page.")}
          </p>
        </section>
      </main>

      <LegalLinks className="sign-legal" />
    </div>
  );
}
