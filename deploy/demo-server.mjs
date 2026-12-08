// Small production server for sharing the app from this Mac through a
// tunnel (deploy/start-demo.sh). Compared to `vite preview` it
//   - gzips responses (the PDF engine, pdfium.wasm, shrinks 4.6 -> 2.1 MB),
//   - caches hashed build files forever in the browser (no re-checks per
//     visit through the slow tunnel),
//   - forwards /api to Flask on 127.0.0.1:5000,
//   - optionally asks for a username/password first: set
//     DEMO_LOGIN="user:password"; without it the site is public.
// Usage: [DEMO_LOGIN=user:password] node deploy/demo-server.mjs [port]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const PORT = Number(process.argv[2] || 5177);
// DEMO_DIST / DEMO_API_PORT let a second (test) copy run beside the demo.
const DIST = path.resolve(process.env.DEMO_DIST || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist"));
const API = { host: "127.0.0.1", port: Number(process.env.DEMO_API_PORT || 5000) };

const LOGIN = process.env.DEMO_LOGIN || "";
if (LOGIN && !/^[^:]+:.{8,}$/.test(LOGIN)) {
  console.error('DEMO_LOGIN must be "user:password" (password at least 8 characters).');
  process.exit(1);
}
const EXPECTED = Buffer.from(`Basic ${Buffer.from(LOGIN).toString("base64")}`);

// Constant-time check of the Authorization header (always true when public).
function authorized(req) {
  if (!LOGIN) return true;
  const supplied = Buffer.from(req.headers.authorization || "");
  return supplied.length === EXPECTED.length && crypto.timingSafeEqual(supplied, EXPECTED);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".map": "application/json",
};
// Already-compressed formats are sent as they are.
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".wasm", ".svg", ".txt", ".xml", ".map", ".ttf", ".otf", ".ico"]);

const gzipCache = new Map(); // file path -> gzipped bytes

function resolveFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const file = path.normalize(path.join(DIST, decoded));
  if (!file.startsWith(DIST + path.sep)) return null; // no ../ escapes
  try {
    return fs.statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

function serveFile(req, res, file, isIndex) {
  const ext = path.extname(file).toLowerCase();
  const headers = {
    "Content-Type": TYPES[ext] || "application/octet-stream",
    // Hashed build files never change; index.html must always be fresh.
    "Cache-Control": isIndex || !req.url.startsWith("/assets/")
      ? "no-cache"
      : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    // No framing by other sites (clickjacking on the signing page/dashboard).
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Robots-Tag": "noindex, nofollow",
    Vary: "Accept-Encoding",
  };

  let body = fs.readFileSync(file);
  if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    if (!gzipCache.has(file)) gzipCache.set(file, zlib.gzipSync(body, { level: 9 }));
    body = gzipCache.get(file);
    headers["Content-Encoding"] = "gzip";
  }
  headers["Content-Length"] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === "HEAD" ? undefined : body);
}

const MAX_BODY_BYTES = 26 * 1024 * 1024; // a 25 MB PDF plus form overhead

function proxyApi(req, res) {
  if (Number(req.headers["content-length"] || 0) > MAX_BODY_BYTES) {
    res.writeHead(413, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "The file is too large (max 25 MB)." }));
  }
  // The demo login is for this server only; Flask never sees it.
  // X-Forwarded-Host: the public host the visitor used (Flask checks the
  // page's Origin against it before putting links into mails).
  const { authorization, "x-forwarded-host": _ignored, ...headers } = req.headers;
  const upstream = http.request(
    {
      ...API,
      method: req.method,
      path: req.url,
      headers: { ...headers, host: `${API.host}:${API.port}`, "x-forwarded-host": req.headers.host || "" },
    },
    (apiRes) => {
      res.writeHead(apiRes.statusCode, apiRes.headers);
      apiRes.pipe(res);
    }
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("API not reachable");
  });
  let received = 0;
  req.on("data", (chunk) => {
    received += chunk.length;
    if (received > MAX_BODY_BYTES) {
      upstream.destroy();
      if (!res.headersSent) res.writeHead(413, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "The file is too large (max 25 MB)." }));
      req.destroy();
    }
  });
  req.pipe(upstream);
}

http
  .createServer((req, res) => {
    if (!authorized(req)) {
      res.writeHead(401, {
        "WWW-Authenticate": 'Basic realm="eidasign demo", charset="UTF-8"',
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
      });
      return res.end("Login required.");
    }
    const urlPath = req.url.split("?")[0];
    if (urlPath === "/api" || urlPath.startsWith("/api/")) return proxyApi(req, res);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      return res.end();
    }
    const file = resolveFile(urlPath);
    if (file) return serveFile(req, res, file, file.endsWith("index.html"));
    // Unknown path without a file extension: client-side route -> index.html.
    if (!path.extname(urlPath)) return serveFile(req, res, path.join(DIST, "index.html"), true);
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  })
  .listen(PORT, "127.0.0.1", () =>
    console.log(`demo server on http://127.0.0.1:${PORT} (dist: ${DIST}, ${LOGIN ? "login required" : "PUBLIC, no login"})`)
  );
