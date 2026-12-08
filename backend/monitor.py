"""
Alerts by email when something stops (runs as the "monitor" service).

Every CHECK_SECONDS it checks:
  - GET {MONITOR_URL} (/api/health: database, Redis, Celery heartbeat)
  - that the newest backup in BACKUP_DIR is younger than BACKUP_MAX_AGE_HOURS

On a new problem it mails ALERT_EMAIL through Brevo; while the problem lasts
it repeats every REPEAT_HOURS, and it mails once more when all is well again.
Without ALERT_EMAIL it only logs. An outside uptime check of
https://<site>/api/health is still needed for the case where the whole
server is down (this service would be down with it).
"""

import glob
import os
import time

import requests

MONITOR_URL = os.getenv("MONITOR_URL", "http://backend:5000/api/health")
BACKUP_DIR = os.getenv("BACKUP_DIR", "/backups")
BACKUP_MAX_AGE_HOURS = float(os.getenv("BACKUP_MAX_AGE_HOURS", "26"))
CHECK_SECONDS = int(os.getenv("MONITOR_CHECK_SECONDS", "300"))
REPEAT_HOURS = float(os.getenv("MONITOR_REPEAT_HOURS", "6"))
ALERT_EMAIL = os.getenv("ALERT_EMAIL", "")
SITE = os.getenv("SITE_ADDRESS", "eidasign")
# Grace period after start, so a deploy does not alert while services boot.
STARTUP_GRACE_SECONDS = 180


def problems():
    found = []
    try:
        response = requests.get(MONITOR_URL, timeout=10)
        data = response.json()
        if not data.get("ok"):
            bad = {k: v for k, v in data.get("checks", {}).items() if v != "ok"}
            found.append(f"Health check failed: {bad}")
    except Exception as exc:
        found.append(f"API not reachable: {exc}")

    backups = sorted(glob.glob(os.path.join(BACKUP_DIR, "pdf_reader-*.sql.gz.enc")))
    if not backups:
        found.append(f"No database backup found in {BACKUP_DIR}.")
    else:
        age_hours = (time.time() - os.path.getmtime(backups[-1])) / 3600
        if age_hours > BACKUP_MAX_AGE_HOURS:
            found.append(f"Newest database backup is {age_hours:.0f} hours old.")
    return found


def alert(subject, lines):
    print(f"[monitor] {subject}: {lines}", flush=True)
    api_key = os.getenv("BREVO_API_KEY")
    if not ALERT_EMAIL or not api_key:
        return
    try:
        requests.post(
            os.getenv("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email"),
            headers={"api-key": api_key, "Content-Type": "application/json"},
            json={
                "sender": {"name": "eidasign monitor", "email": os.getenv("SENDER_EMAIL", ALERT_EMAIL)},
                "to": [{"email": ALERT_EMAIL}],
                "subject": f"[{SITE}] {subject}",
                "textContent": "\n".join(lines) or subject,
            },
            timeout=30,
        ).raise_for_status()
    except Exception as exc:
        print(f"[monitor] could not send alert: {exc}", flush=True)


def main():
    time.sleep(STARTUP_GRACE_SECONDS)
    failing_since = None
    last_alert = 0.0
    while True:
        found = problems()
        now = time.time()
        if found:
            if failing_since is None:
                failing_since = now
                alert("PROBLEM: eidasign needs attention", found)
                last_alert = now
            elif now - last_alert > REPEAT_HOURS * 3600:
                alert("STILL FAILING: eidasign needs attention", found)
                last_alert = now
        elif failing_since is not None:
            minutes = (now - failing_since) / 60
            alert("RESOLVED: eidasign is OK again", [f"The problem lasted about {minutes:.0f} minutes."])
            failing_since = None
        time.sleep(CHECK_SECONDS)


if __name__ == "__main__":
    main()
