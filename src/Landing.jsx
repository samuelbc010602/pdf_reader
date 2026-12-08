import { lazy, Suspense, useEffect, useState } from "react";
import Wordmark from "@/components/Wordmark";
import EidTypewriter from "@/components/EidTypewriter";
import {
  ShieldCheck,
  BadgeCheck,
  Server,
  Lock,
  FileSearch,
  Fingerprint,
  DatabaseBackup,
  ScrollText,
  Eye,
  PenLine,
  Wrench,
  Send,
  Mail,
  FileCheck2,
  LayoutDashboard,
  Gift,
  MonitorSmartphone,
} from "lucide-react";
import "./Landing.css";
import { LegalLinks } from "./legal/LegalLinks";
import { Profiler } from "react";

function onRender(id, phase, actualDuration, baseDuration, startTime, commitTime) {
  console.log(`${id} [${phase}] took ${actualDuration.toFixed(1)}ms`);
}

const TRUST_ITEMS = [
  { icon: Server, label: "Hosted in the EU" },
  { icon: ShieldCheck, label: "GDPR compliant" },
  { icon: BadgeCheck, label: "eIDAS advanced e-signature" },
  { icon: Fingerprint, label: "MitID verified" },
  { icon: Lock, label: "TLS 1.3 encryption" },
  { icon: ScrollText, label: "Full audit trail" },
];

const FEATURES = [
  {
    icon: Eye,
    color: "blue",
    title: "View & annotate",
    text: "Open any PDF, zoom, search, highlight, comment, draw shapes, fill in forms and redact sensitive information.",
  },
  {
    icon: PenLine,
    color: "purple",
    title: "Create & edit",
    text: "Design new PDFs from scratch with text, tables, images, signatures, QR codes, dates, checkboxes and more.",
  },
  {
    icon: Wrench,
    color: "green",
    title: "PDF tools",
    text: "Merge, extract, delete or rotate pages, add page numbers and watermarks, compress, run OCR and convert Word, HTML, Markdown and images to PDF.",
  },
  {
    icon: MonitorSmartphone,
    color: "orange",
    title: "Works in your browser",
    text: "Viewing, editing and the PDF tools run locally in your browser. Your file is only uploaded when you send it for signature.",
  },
];

const STEPS = [
  {
    icon: Send,
    title: "Send for signature",
    text: "Add one or more signers, choose whether the order matters and send the document — with or without an account.",
  },
  {
    icon: Mail,
    title: "Signers review and sign",
    text: "Each signer gets a personal, secure link, signs in the browser or uploads a signed PDF. Optional automatic checks catch empty or non-compliant documents before continuing.",
  },
  {
    icon: Fingerprint,
    title: "Identity verified with MitID",
    text: "Every signer confirms their signature with MitID through an approved broker, creating an advanced electronic signature under eIDAS.",
  },
  {
    icon: FileCheck2,
    title: "Signed PDF + proof",
    text: "Download the signed document, the combined signature proof for all signers, or both — and follow every step on your dashboard.",
  },
];

const SECURITY = [
  {
    icon: BadgeCheck,
    title: "Legally binding signatures",
    text: "MitID signatures through an approved broker are advanced electronic signatures under the EU eIDAS regulation and legally binding under Danish contract law (Aftaleloven). Signers cannot later deny having signed (non-repudiation).",
  },
  {
    icon: FileSearch,
    title: "Signature proof & audit trail",
    text: "Each signature is documented with the signer's MitID-verified name, timestamp, eID method, IP address and a SHA-256 fingerprint of the exact document version signed — collected into one signature proof.",
  },
  {
    icon: Server,
    title: "Hosted in Europe",
    text: "Documents and signing data are stored and processed on AWS infrastructure in the EU. Your data stays within the EU/EEA.",
  },
  {
    icon: Lock,
    title: "Encryption & secure links",
    text: "All traffic is encrypted with TLS 1.3. Passwords are stored as salted hashes, signing links are token based, and guest contract links are personal and expire.",
  },
  {
    icon: DatabaseBackup,
    title: "Backups & access control",
    text: "Daily backups, individual user accounts and access limited to authorised personnel under confidentiality. We never have access to your MitID keys.",
  },
];

const FAQ = [
  {
    q: "Do I need an account to send a document for signature?",
    a: "No. Without an account you receive a personal link by email where you can follow the status, signers and progress of your contract and download the signed PDF. With an account all your contracts are collected on one dashboard.",
  },
  {
    q: "Is a MitID signature legally binding?",
    a: "Yes. A MitID signature through an approved broker is an advanced electronic signature under the eIDAS regulation and is legally binding in Denmark and the EU.",
  },
  {
    q: "What is the signature proof?",
    a: "A document listing every signer with their verified name, time of signing, eID method, IP address and the SHA-256 fingerprint of the document they signed. You can download it on its own or attached to the signed PDF.",
  },
  {
    q: "Where is my data stored?",
    a: "On AWS servers in the EU. Data is processed in accordance with GDPR and is not transferred outside the EU/EEA as part of the signing process.",
  },
];

// The editor app is loaded only when needed. It starts downloading when the
// browser is idle or when the user points at an "Open" button, so it is
// usually ready by the time they click.
const loadApp = () => import("@/App.jsx");
const App = lazy(loadApp);
const preloadApp = () => {
  loadApp().catch(() => {});
};

function AppLoading() {
  return <div className="page-loading" role="status" aria-live="polite" />;
}

export default function Landing() {
  const [editorStarted, setEditorStarted] = useState(false);

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 2000));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(preloadApp, { timeout: 4000 });
    return () => cancel(id);
  }, []);

  // The eidasign logo in the editor toolbar leads back here (after the
  // editor has asked about unsaved changes).
  useEffect(() => {
    const showLanding = () => {
      setEditorStarted(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("app:show-landing", showLanding);
    return () => window.removeEventListener("app:show-landing", showLanding);
  }, []);

  if (editorStarted) {
    return (
      <Suspense fallback={<AppLoading />}>
        <Profiler id="App" onRender={onRender}>
          <App />
        </Profiler>
      </Suspense>
    );
  }

  const start = () => setEditorStarted(true);

  return (
    <div className="landing-page">
      <header className="landing-navbar">
        <div className="landing-brand">
          <Wordmark />
        </div>

        <nav className="landing-nav-links" aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#signing">Signing</a>
          <a href="#security">Security</a>
          <a href="#faq">FAQ</a>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-hero-content">
            <span className="landing-pill">
              <Gift size={14} /> Free · No account needed
            </span>

            <h1>
              The free PDF editor with legally binding{" "}
              <EidTypewriter />
            </h1>

            <p className="landing-subtitle">
              View, annotate and edit PDFs for free in your browser. When it is
              time to sign, collect eIDAS-compliant MitID signatures from one
              or many signers — securely hosted in the EU.
            </p>

            <div className="landing-hero-actions">
              <button className="landing-primary-button" onClick={start} onPointerEnter={preloadApp} onFocus={preloadApp}>
                Open eidasign <span aria-hidden="true">→</span>
              </button>
              <a className="landing-secondary-button" href="#security">
                <ShieldCheck size={17} /> How we keep it secure
              </a>
            </div>

            <ul className="landing-hero-checks">
              <li>✓ eIDAS advanced electronic signature</li>
              <li>✓ GDPR compliant, data stored in the EU</li>
              <li>✓ Signature proof with full audit trail</li>
            </ul>
          </div>

          <div className="landing-preview">
            <div className="preview-window">
              <div className="preview-toolbar">
                <div className="preview-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="preview-filename">contract.pdf</span>
              </div>

              <div className="preview-workspace">
                <aside className="preview-sidebar">
                  <span className="preview-tool active">↖</span>
                  <span className="preview-tool">T</span>
                  <span className="preview-tool">✎</span>
                  <span className="preview-tool">✓</span>
                </aside>

                <div className="preview-paper">
                  <div className="paper-label">DOCUMENT PREVIEW</div>
                  <div className="paper-title" />
                  <div className="paper-line long" />
                  <div className="paper-line" />
                  <div className="paper-line medium" />

                  <div className="paper-section-title" />
                  <div className="paper-line long" />
                  <div className="paper-line medium" />
                  <div className="paper-line" />

                  <div className="paper-signature">
                    <span>Signed with MitID</span>
                    <div />
                  </div>
                </div>
              </div>
            </div>

            <div className="preview-floating-card">
              <span className="preview-check">✓</span>
              <div>
                <strong>Signature verified</strong>
                <p>MitID · eIDAS · SHA-256</p>
              </div>
            </div>
          </div>
        </section>

        {/* Trust strip */}
        <section className="landing-trust" aria-label="Security and compliance">
          {TRUST_ITEMS.map(({ icon: Icon, label }) => (
            <span key={label}>
              <Icon size={17} /> {label}
            </span>
          ))}
        </section>

        {/* Features */}
        <section className="landing-features" id="features">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">FREE PDF VIEWER & EDITOR</span>
            <h2>View, edit and convert PDFs for free.</h2>
          </div>

          <div className="feature-grid feature-grid--4">
            {FEATURES.map(({ icon: Icon, color, title, text }) => (
              <article className="feature-card" key={title}>
                <div className={`feature-icon ${color}`}>
                  <Icon size={20} />
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Signing */}
        <section className="landing-steps-section" id="signing">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">DIGITAL SIGNING WITH MITID</span>
            <h2>From PDF to legally signed contract.</h2>
          </div>

          <ol className="landing-steps">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li key={title}>
                <div className="landing-step-icon">
                  <Icon size={20} />
                  <span>{index + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>

          <div className="landing-steps-extra">
            <LayoutDashboard size={18} />
            <span>
              Follow every contract on your dashboard — or through a personal
              link if you sent it without an account.
            </span>
          </div>
        </section>

        {/* Security */}
        <section className="landing-security" id="security">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">SECURITY & COMPLIANCE</span>
            <h2>Legal validity and data protection.</h2>
            <p className="landing-section-text">
              MitID signatures are legally binding, data is stored in the EU and
              every signature is logged with name, time and document fingerprint.
            </p>
          </div>

          <div className="security-grid">
            {SECURITY.map(({ icon: Icon, title, text }) => (
              <article className="security-card" key={title}>
                <div className="security-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="landing-faq" id="faq">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">FAQ</span>
            <h2>Frequently asked questions</h2>
          </div>

          <div className="faq-list">
            {FAQ.map(({ q, a }) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="landing-bottom-cta">
          <h2>Open eidasign</h2>
          <p>Free to use, no account needed.</p>
          <button className="landing-primary-button" onClick={start} onPointerEnter={preloadApp} onFocus={preloadApp}>
            Get started <span aria-hidden="true">→</span>
          </button>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-brand">
          <Wordmark className="wordmark--small" />
        </div>
        <span>Free PDF tools · MitID signatures · eIDAS · GDPR · Hosted in the EU</span>
        <LegalLinks />
      </footer>
    </div>
  );
}
