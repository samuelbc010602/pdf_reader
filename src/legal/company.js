// Company details shown in the Terms, Privacy Policy and Data Processing
// Agreement (src/legal/content.js). FILL IN every "[...]" before going live:
// the Danish e-commerce act (e-handelsloven § 7) requires name, CVR, address
// and email on the site.
export const COMPANY = {
  name: "[COMPANY NAME]",
  cvr: "[CVR NUMBER]",
  address: "[STREET, POSTCODE CITY, DENMARK]",
  email: "[CONTACT EMAIL]",
  // Where the servers run, e.g. "Hetzner Online GmbH, Germany".
  hosting: "[HOSTING PROVIDER, COUNTRY]",
};

// Version of the Terms + DPA. Must match TERMS_VERSION in backend/config.py
// (stored per user at signup and per contract). Bump both when texts change.
export const LEGAL_VERSION = "2026-11-25";

export const LEGAL_PAGES = ["terms", "privacy", "dpa", "subprocessors", "cookies"];
