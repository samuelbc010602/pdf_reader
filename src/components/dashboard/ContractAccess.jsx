// Page opened from the link mailed to a sender without an account:
//   /contract-access/<token>
// Shows the regular dashboard limited to that one contract (status,
// signers, progress, PDFs, LLM review / confirmation).
import { FaLock } from "react-icons/fa";
import Wordmark from "@/components/Wordmark";
import Dashboard from "./dashboard";
import "./dashboard.css";
import "./ContractAccess.css";
import { useI18n } from "@/i18n";

export default function ContractAccess() {
  const { t } = useI18n();
  const token = decodeURIComponent(
    window.location.pathname.split("/").filter(Boolean).pop() || ""
  );

  return (
    <div className="contract-access-page">
      <nav className="contract-access-nav">
        <div className="contract-access-logo">
          <Wordmark />
        </div>

        <div className="contract-access-secure">
          <FaLock />
          {t("Secure contract access")}
        </div>
      </nav>

      <main className="contract-access-main">
        {token ? (
          <Dashboard guestToken={token} />
        ) : (
          <div className="error-message" role="alert">
            {t("Invalid contract access link.")}
          </div>
        )}
      </main>
    </div>
  );
}
