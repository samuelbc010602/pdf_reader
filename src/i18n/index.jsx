// Site translations.
//
// Strings are written in English in the components and wrapped in t():
//   t("Signed version")
//   t("Move signer {n} up", { n: 2 })
// The English text is the key; locales/<lang>.js map it to the translation.
// Missing translations fall back to English.
//
// Before login the site is English; after login App.jsx switches to the
// user's saved language (profile page).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export const LANGUAGES = [
  { code: "en", label: "English", locale: "en-GB" },
  { code: "da", label: "Dansk", locale: "da-DK" },
  { code: "sv", label: "Svenska", locale: "sv-SE" },
  { code: "no", label: "Norsk", locale: "nb-NO" },
];

export const DEFAULT_LANGUAGE = "en";

// Each translation file is loaded only when its language is selected
// (the site starts in English, so most visitors never download one).
const LOADERS = {
  da: () => import("./locales/da"),
  sv: () => import("./locales/sv"),
  no: () => import("./locales/no"),
};

const DICTIONARIES = { en: {} };

const isSupported = (language) =>
  language === DEFAULT_LANGUAGE || Object.hasOwn(LOADERS, language);

async function loadDictionary(language) {
  if (!DICTIONARIES[language]) {
    DICTIONARIES[language] = (await LOADERS[language]()).default;
  }
  return DICTIONARIES[language];
}

// Module-level copy so non-component code (tool definitions, helpers)
// can translate too. Updated by the provider on every render.
let currentLanguage = DEFAULT_LANGUAGE;

const normalize = (language) =>
  isSupported(language) ? language : DEFAULT_LANGUAGE;

export function translate(language, text, values) {
  const translated = DICTIONARIES[normalize(language)]?.[text] ?? text;

  if (!values) return translated;

  return translated.replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : match
  );
}

// For code outside components. Components should use useI18n() so they
// re-render when the language changes.
export const t = (text, values) => translate(currentLanguage, text, values);

// BCP 47 locale for dates / numbers in the current language.
export const getLocale = () =>
  LANGUAGES.find((entry) => entry.code === currentLanguage)?.locale ?? "en-GB";

const I18nContext = createContext({
  language: DEFAULT_LANGUAGE,
  setLanguage: () => {},
  t,
});

export function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(DEFAULT_LANGUAGE);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Switch only once the dictionary is loaded (no half-translated page).
  // The module-level copy is updated before React re-renders, so t() used
  // outside components already returns the new language.
  const requested = useRef(DEFAULT_LANGUAGE);

  const setLanguage = useCallback((next) => {
    const language = normalize(next);
    requested.current = language;

    const apply = () => {
      if (requested.current !== language) return; // a newer choice won
      currentLanguage = language;
      setLanguageState(language);
    };

    if (DICTIONARIES[language]) {
      apply();
      return;
    }

    loadDictionary(language)
      .then(apply)
      .catch((error) => console.error(`Could not load the ${language} translations:`, error));
  }, []);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t: (text, values) => translate(language, text, values),
    }),
    [language, setLanguage]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
