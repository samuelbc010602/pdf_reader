"""
Local stand-ins for the external services, for end-to-end tests.

  Brevo (mail):   POST /brevo/v3/smtp/email      -> captured, never sent
                  GET  /mail                     -> HTML inbox (all mailboxes)
                  GET  /mail/messages?to=<addr>  -> JSON list (links extracted)
                  GET  /mail/messages/<id>       -> one message (JSON)

  SIGNITS (eID):  base URL http://127.0.0.1:5090/signits
                  POST /signits/api/v1/contracts
                  POST /signits/api/v1/contracts/<id>/send
                  GET  /signits/api/v1/contracts/<id>
                  GET  /signits/api/v1/contracts/<id>/pdf  (PDF + "Signeringsbevis" page)
                  GET  /signits/sign/<id>/<n>               -> page with Sign / Decline
                  POST /signits/mock/contracts/<id>/sign?email=<addr>     (test control)
                  POST /signits/mock/contracts/<id>/decline?email=<addr>  (test control)
                  GET  /signits/mock/contracts             -> all contracts (JSON)

Point the backend at it with
  BREVO_API_URL=http://127.0.0.1:5090/brevo/v3/smtp/email
  SIGNITS_BASE_URL=http://127.0.0.1:5090/signits

Run:  python3 testing/mock_services.py [port]     (state is in memory)
"""

import base64
import html
import io
import re
import sys
import threading
from datetime import datetime

from flask import Flask, abort, jsonify, redirect, request
from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

app = Flask(__name__)
lock = threading.Lock()

MAILS = []        # dicts
CONTRACTS = {}    # id -> dict
NEXT_CONTRACT = [9000]

LINK_RE = re.compile(r"https?://[^\s\"'<>]+")


def now_local():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def store_mail(payload, source="brevo"):
    text = payload.get("textContent") or ""
    html_body = payload.get("htmlContent") or ""
    links = []
    for link in LINK_RE.findall(text + " " + html.unescape(html_body)):
        link = link.rstrip(".,);")
        if link not in links:
            links.append(link)
    with lock:
        mail = {
            "id": len(MAILS) + 1,
            "created": datetime.now().isoformat(timespec="seconds"),
            "source": source,
            "from": payload.get("sender", {}),
            "to": [t.get("email", "").lower() for t in payload.get("to", [])],
            "reply_to": (payload.get("replyTo") or {}).get("email"),
            "subject": payload.get("subject", ""),
            "text": text,
            "html": html_body,
            "links": links,
            "attachments": [
                {"name": a.get("name"), "bytes": len(base64.b64decode(a.get("content", "")))}
                for a in payload.get("attachment", []) or []
            ],
        }
        MAILS.append(mail)
    return mail


# ------------------------------------------------------------------ Brevo

@app.post("/brevo/v3/smtp/email")
def brevo_send():
    if not request.headers.get("api-key"):
        return jsonify({"code": "unauthorized", "message": "Key not found"}), 401
    payload = request.get_json(silent=True) or {}
    if not payload.get("to") or not payload.get("subject"):
        return jsonify({"code": "missing_parameter"}), 400
    mail = store_mail(payload)
    return jsonify({"messageId": f"<mock-{mail['id']}@mock.test>"}), 201


@app.get("/mail/messages")
def mail_list():
    to = (request.args.get("to") or "").lower()
    with lock:
        mails = [m for m in MAILS if not to or to in m["to"]]
    return jsonify([
        {k: m[k] for k in ("id", "created", "source", "to", "subject", "links", "attachments")}
        for m in mails
    ])


@app.get("/mail/messages/<int:mail_id>")
def mail_get(mail_id):
    with lock:
        if not 1 <= mail_id <= len(MAILS):
            abort(404)
        return jsonify(MAILS[mail_id - 1])


@app.get("/mail")
def mail_inbox():
    to = (request.args.get("to") or "").lower()
    with lock:
        mails = [m for m in reversed(MAILS) if not to or to in m["to"]]
    rows = "".join(
        f"<tr><td>{m['id']}</td><td>{m['created'][11:]}</td><td>{html.escape(', '.join(m['to']))}</td>"
        f"<td><a href='/mail/view/{m['id']}'>{html.escape(m['subject'])}</a></td>"
        f"<td>{len(m['attachments'])}</td></tr>"
        for m in mails
    )
    return (
        "<!doctype html><meta charset=utf-8><title>Mock inbox</title>"
        "<style>body{font-family:sans-serif;margin:20px}td,th{padding:4px 8px;border-bottom:1px solid #ddd}</style>"
        f"<h1>Mock inbox{' – ' + html.escape(to) if to else ''}</h1>"
        "<table><tr><th>#</th><th>time</th><th>to</th><th>subject</th><th>attachments</th></tr>"
        f"{rows}</table>"
    )


@app.get("/mail/view/<int:mail_id>")
def mail_view(mail_id):
    with lock:
        if not 1 <= mail_id <= len(MAILS):
            abort(404)
        m = MAILS[mail_id - 1]
    return (
        "<!doctype html><meta charset=utf-8><title>Mail</title>"
        f"<p><a href='/mail'>&larr; inbox</a></p><h2>{html.escape(m['subject'])}</h2>"
        f"<p>To: {html.escape(', '.join(m['to']))}</p><hr>{m['html'] or '<pre>' + html.escape(m['text']) + '</pre>'}"
    )


# ------------------------------------------------------------------ SIGNITS

def require_bearer():
    if not request.headers.get("Authorization", "").startswith("Bearer "):
        abort(401)


def contract_view(c):
    statuses = [s["status"] for s in c["signers"]]
    if any(s == "declined" for s in statuses):
        status = "declined"
    elif all(s == "signed" for s in statuses):
        status = "signed"
    else:
        status = "pending"
    return {
        "id": c["id"],
        "title": c["title"],
        "status": status,
        "sign_method": c["sign_method"],
        "signed_pdf_ready": status == "signed",
        "signers": [
            {k: s[k] for k in ("id", "name", "email", "order", "status", "signed_at", "sign_url")}
            for s in c["signers"]
        ],
    }


@app.post("/signits/api/v1/contracts")
def signits_create():
    require_bearer()
    payload = request.get_json(silent=True) or {}
    try:
        pdf = base64.b64decode(payload.get("pdf_base64", ""))
    except Exception:
        pdf = b""
    if not pdf.startswith(b"%PDF-"):
        return jsonify({"ok": False, "error": "pdf_base64 is not a PDF"}), 422
    if not payload.get("signers"):
        return jsonify({"ok": False, "error": "signers required"}), 422

    base = request.host_url.rstrip("/")
    with lock:
        NEXT_CONTRACT[0] += 1
        cid = NEXT_CONTRACT[0]
        signers = []
        for n, s in enumerate(payload["signers"], start=1):
            signers.append({
                "id": n,
                "name": s.get("name"),
                "email": (s.get("email") or "").lower(),
                "order": s.get("order", n),
                "status": "pending",
                "signed_at": None,
                "sign_url": f"{base}/signits/sign/{cid}/{n}",
            })
        c = {
            "id": cid,
            "title": payload.get("title", ""),
            "sign_method": payload.get("sign_method"),
            "send_email": bool(payload.get("send_email", True)),
            "redirect_url": payload.get("redirect_url"),
            "pdf": pdf,
            "signers": signers,
            "created": now_local(),
        }
        CONTRACTS[cid] = c

    if c["send_email"]:
        for s in signers:
            store_mail({
                "to": [{"email": s["email"]}],
                "subject": f"[SIGNITS] Underskriv: {c['title']}",
                "textContent": f"Underskriv dokumentet med MitID: {s['sign_url']}",
            }, source="signits")
    return jsonify({"ok": True, "contract": contract_view(c)}), 201


@app.post("/signits/api/v1/contracts/<int:cid>/send")
def signits_send(cid):
    require_bearer()
    c = CONTRACTS.get(cid) or abort(404)
    for s in c["signers"]:
        if s["status"] == "pending":
            store_mail({
                "to": [{"email": s["email"]}],
                "subject": f"[SIGNITS] Påmindelse: {c['title']}",
                "textContent": f"Underskriv dokumentet med MitID: {s['sign_url']}",
            }, source="signits")
    return jsonify({"ok": True})


@app.get("/signits/api/v1/contracts/<int:cid>")
def signits_get(cid):
    require_bearer()
    c = CONTRACTS.get(cid) or abort(404)
    return jsonify({"ok": True, "contract": contract_view(c)})


def proof_page(c):
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4)
    y = 800
    pdf.setFont("Helvetica-Bold", 16)
    pdf.drawString(50, y, "Signeringsbevis")
    pdf.setFont("Helvetica", 10)
    for s in c["signers"]:
        y -= 24
        pdf.drawString(50, y, f"{s['name']} <{s['email']}>  {s['status']}  {s['signed_at'] or ''}  (MOCK MitID)")
    pdf.save()
    return buf.getvalue()


@app.get("/signits/api/v1/contracts/<int:cid>/pdf")
def signits_pdf(cid):
    require_bearer()
    c = CONTRACTS.get(cid) or abort(404)
    writer = PdfWriter()
    writer.append(PdfReader(io.BytesIO(c["pdf"])))
    writer.append(PdfReader(io.BytesIO(proof_page(c))))
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), 200, {"Content-Type": "application/pdf"}


def set_signer_status(cid, match, status):
    c = CONTRACTS.get(cid) or abort(404)
    hits = [s for s in c["signers"] if match(s)]
    if not hits:
        abort(404)
    with lock:
        for s in hits:
            if s["status"] == "pending":
                s["status"] = status
                s["signed_at"] = now_local() if status == "signed" else None
    return contract_view(c)


@app.get("/signits/sign/<int:cid>/<int:n>")
def signits_sign_page(cid, n):
    c = CONTRACTS.get(cid) or abort(404)
    s = next((x for x in c["signers"] if x["id"] == n), None) or abort(404)
    return (
        "<!doctype html><meta charset=utf-8><title>Mock MitID</title>"
        "<style>body{font-family:sans-serif;max-width:520px;margin:40px auto}button{font-size:18px;padding:10px 20px;margin-right:10px}</style>"
        f"<h1>Mock MitID signing</h1><p>{html.escape(c['title'])}</p>"
        f"<p>Signer: {html.escape(s['name'] or '')} &lt;{html.escape(s['email'])}&gt; – status: <b id=status>{s['status']}</b></p>"
        f"<form method=post action='/signits/sign/{cid}/{n}/sign' style=display:inline><button id=sign>Sign with MitID</button></form>"
        f"<form method=post action='/signits/sign/{cid}/{n}/decline' style=display:inline><button id=decline>Decline</button></form>"
    )


@app.post("/signits/sign/<int:cid>/<int:n>/<action>")
def signits_sign_action(cid, n, action):
    if action not in ("sign", "decline"):
        abort(404)
    set_signer_status(cid, lambda s: s["id"] == n, "signed" if action == "sign" else "declined")
    # Like Signits: back to the sender's redirect_url when one was given.
    return redirect(CONTRACTS[cid].get("redirect_url") or f"/signits/sign/{cid}/{n}")


@app.post("/signits/mock/contracts/<int:cid>/<action>")
def signits_mock_control(cid, action):
    if action not in ("sign", "decline"):
        abort(404)
    email = (request.args.get("email") or "").lower()
    view = set_signer_status(
        cid, lambda s: not email or s["email"] == email,
        "signed" if action == "sign" else "declined",
    )
    return jsonify({"ok": True, "contract": view})


@app.get("/signits/mock/contracts")
def signits_mock_list():
    with lock:
        return jsonify([contract_view(c) for c in CONTRACTS.values()])


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5090
    app.run(host="127.0.0.1", port=port, threaded=True)
