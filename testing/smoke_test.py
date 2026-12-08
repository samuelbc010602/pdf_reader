"""
End-to-end smoke test against the test stack (testing/start-test-stack.sh):
guest sends a 1-signer contract with PDF approval -> mock mail -> signing
page -> submit signed PDF -> mock MitID sign -> contract completed.

    python3 testing/smoke_test.py
"""
import io
import json
import re
import time
import uuid

import requests
from reportlab.pdfgen import canvas

SITE = "http://localhost:5178"
MOCK = "http://127.0.0.1:5090"


def make_pdf(extra=""):
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(50, 800, "Smoke test contract between the parties about a flat")
    if extra:
        c.drawString(50, 700, extra)
    c.save()
    return buf.getvalue()


def wait_for(fn, timeout=60, step=1.5, what="condition"):
    end = time.time() + timeout
    while time.time() < end:
        value = fn()
        if value:
            return value
        time.sleep(step)
    raise AssertionError(f"timed out waiting for {what}")


def main():
    run = uuid.uuid4().hex[:6]
    sender = f"smoke-sender-{run}@mock.test"
    signer = f"smoke-signer-{run}@mock.test"
    s = requests.Session()
    # /api/send_contract requires the CSRF token (like every POST).
    csrf = s.get(f"{SITE}/api/csrf").json()["csrf_token"]

    r = s.post(f"{SITE}/api/send_contract", headers={"X-CSRFToken": csrf}, data={
        "name": "Smoke Sender", "mail": sender, "accept_terms": "true", "sender_email": sender,
        "guest_access": "true", "title": f"Smoke {run}", "sign_method": "eid",
        "signers": json.dumps([{"name": "Smoke Signer", "mail": signer}]),
        "ordering_matters": "false", "signSamePdf": "false",
        "waitForPdfApproval": "true", "sanity_check": "true", "llm_check": "false",
        "reminders_enabled": "false", "notify_sender": "true", "language": "en",
    }, files={"pdf": ("smoke.pdf", make_pdf(), "application/pdf")})
    assert r.status_code == 202, (r.status_code, r.text)
    print("1. send_contract accepted")

    mail = wait_for(lambda: requests.get(f"{MOCK}/mail/messages", params={"to": signer}).json(),
                    what="signing mail")[0]
    link = next(l for l in mail["links"] if "/sign/" in l)
    assert not mail["attachments"], "PDF must not be attached"
    print("2. signer mail:", mail["subject"], "->", link)

    token = link.rsplit("/sign/", 1)[1]
    api = f"{SITE}/api/sign/{token}"
    state = s.get(api).json()
    assert state["stage"] == "sign", state
    pdf = s.get(f"{api}/pdf")
    assert pdf.content.startswith(b"%PDF-"), pdf.status_code
    print("3. signing page state:", state["stage"], "| pdf bytes:", len(pdf.content))

    csrf = s.get(f"{SITE}/api/csrf").json()["csrf_token"]
    r = s.post(f"{api}/submit", headers={"X-CSRFToken": csrf},
               files={"pdf": ("signed.pdf", make_pdf("Signed: Smoke Signer"), "application/pdf")})
    assert r.status_code == 202, (r.status_code, r.text)
    print("4. submitted signed PDF")

    state = wait_for(lambda: (lambda st: st if st["stage"] == "mitid" else None)(s.get(api).json()),
                     what="mitid stage")
    assert state.get("sign_url"), state
    cid = int(re.search(r"/sign/(\d+)/", state["sign_url"]).group(1))
    print("5. MitID stage, sign_url:", state["sign_url"])

    requests.post(f"{MOCK}/signits/mock/contracts/{cid}/sign", params={"email": signer})
    wait_for(lambda: s.get(api).json()["stage"] == "done", timeout=90, what="done stage")
    print("6. signer done")

    mails = wait_for(lambda: requests.get(f"{MOCK}/mail/messages", params={"to": sender}).json()
                     if len(requests.get(f"{MOCK}/mail/messages", params={"to": sender}).json()) >= 2 else None,
                     what="sender mails")
    print("7. sender mails:", [m["subject"] for m in mails])
    print("SMOKE TEST PASSED")


if __name__ == "__main__":
    main()
