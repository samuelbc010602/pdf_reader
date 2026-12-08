// Public legal pages: /terms, /privacy, /dpa, /subprocessors, /cookies.
// Reachable without login and through the access gate (deploy/Caddyfile),
// because every signer email links to /privacy.
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n";
import Wordmark from "@/components/Wordmark";
import { LEGAL_CONTENT, LEGAL_NAV } from "./content";
import { COMPANY, LEGAL_PAGES } from "./company";
import "./legal.css";

const pageFromPath = () => {
  const name = window.location.pathname.replace(/^\/|\/$/g, "");
  return LEGAL_PAGES.includes(name) ? name : "terms";
};

function Block({ block }) {
  if (typeof block === "string") {
    return block.startsWith("## ") ? <h2>{block.slice(3)}</h2> : <p>{block}</p>;
  }
  if (Array.isArray(block)) {
    return (
      <ul>
        {block.map((item) => <li key={item}>{item}</li>)}
      </ul>
    );
  }
  const [head, ...rows] = block.table;
  return (
    <div className="legal-table">
      <table>
        <thead>
          <tr>{head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.join("|")}>
              {row.map((cell, index) => <td key={index} data-label={head[index]}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LegalPage() {
  const { language } = useI18n();
  // Follows the site language until the visitor picks one on this page.
  const [chosenLang, setLang] = useState(null);
  const lang = chosenLang ?? (language === "da" ? "da" : "en");
  const [page, setPage] = useState(pageFromPath);

  useEffect(() => {
    const onPop = () => setPage(pageFromPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const doc = LEGAL_CONTENT[lang][page];
  const nav = LEGAL_NAV[lang];

  useEffect(() => {
    document.title = `${doc.title} · eidasign`;
  }, [doc.title]);

  const go = (event, next) => {
    // Plain links still work without JS; this just avoids a reload.
    event.preventDefault();
    window.history.pushState(null, "", `/${next}`);
    setPage(next);
    window.scrollTo(0, 0);
  };

  return (
    <div className="legal-page">
      <header className="legal-header">
        <a href="/" className="legal-home" aria-label="eidasign">
          <Wordmark className="wordmark--small" />
        </a>
        <div className="legal-lang" role="group" aria-label="Language">
          {["en", "da"].map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
            >
              {code === "en" ? "English" : "Dansk"}
            </button>
          ))}
        </div>
      </header>

      <div className="legal-layout">
        <nav className="legal-nav" aria-label={lang === "da" ? "Juridiske sider" : "Legal pages"}>
          {LEGAL_PAGES.map((name) => (
            <a
              key={name}
              href={`/${name}`}
              aria-current={page === name ? "page" : undefined}
              onClick={(event) => go(event, name)}
            >
              {nav[name]}
            </a>
          ))}
        </nav>

        <main className="legal-doc">
          <h1>{doc.title}</h1>
          {doc.blocks.map((block, index) => <Block key={index} block={block} />)}
          <p className="legal-company">
            {COMPANY.name} · CVR {COMPANY.cvr} · {COMPANY.address} · {COMPANY.email}
          </p>
        </main>
      </div>
    </div>
  );
}
