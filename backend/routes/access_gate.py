"""
Private-link access for a hosted demo.

When DEMO_ACCESS_TOKEN is set, the site is only reachable for browsers that
opened the secret link once:

    https://<site>/access/<DEMO_ACCESS_TOKEN>   -> sets a cookie, redirects to /

The web server (deploy/Caddyfile) asks GET /api/access-check before serving
any page or API call; without the cookie the visitor gets a "private" page.
Signer and guest links (/sign/..., /contract-access/...) stay reachable: they
carry their own secret tokens.

Without DEMO_ACCESS_TOKEN (local development) everything is open.
Change the token to revoke every link handed out so far.
"""

import hashlib
import hmac
import os

from flask import Blueprint, current_app, redirect, request

access_bp = Blueprint("access_gate", __name__)

COOKIE_NAME = "eidasign_access"
COOKIE_MAX_AGE = 90 * 24 * 60 * 60

PRIVATE_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Private</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;
       background:#f5f5f2;color:#1d2620;font-family:-apple-system,"Segoe UI",sans-serif}
  main{max-width:420px;text-align:center}
  h1{font-size:22px;margin:0 0 8px}
  p{margin:0;color:#4a554e;line-height:1.5}
</style></head>
<body><main><h1>This page is private</h1>
<p>Open the access link you were given to continue.</p></main></body></html>"""


def _token():
    return os.getenv("DEMO_ACCESS_TOKEN") or ""


def _cookie_value():
    # Derived from the token, so changing the token invalidates old cookies.
    secret = current_app.config["SECRET_KEY"].encode()
    return hmac.new(secret, f"access:{_token()}".encode(), hashlib.sha256).hexdigest()


def _private():
    return PRIVATE_PAGE, 404, {"Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex"}


@access_bp.get("/access/<token>")
def grant_access(token):
    expected = _token()
    if not expected or not hmac.compare_digest(token, expected):
        return _private()

    response = redirect("/")
    response.set_cookie(
        COOKIE_NAME,
        _cookie_value(),
        max_age=COOKIE_MAX_AGE,
        secure=current_app.config.get("SESSION_COOKIE_SECURE", True),
        httponly=True,
        samesite="Lax",
    )
    return response


@access_bp.get("/api/access-check")
def access_check():
    if not _token():
        return "", 204
    supplied = request.cookies.get(COOKIE_NAME, "")
    if supplied and hmac.compare_digest(supplied, _cookie_value()):
        return "", 204
    return _private()
