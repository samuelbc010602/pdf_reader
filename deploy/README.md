# Hosting eidasign privately (always on, free)

The whole app (Flask, Celery worker + beat, Redis, Postgres and the built
frontend behind Caddy) runs with Docker Compose on one server. Your own
computer can be off.

The site is **private by link**: only browsers that opened
`https://<site>/access/<DEMO_ACCESS_TOKEN>` once get in (a cookie, valid
90 days). Everyone else sees "This page is private". Search engines are told
not to index anything. Links mailed to signers (`/sign/...`) and guest
senders (`/contract-access/...`) keep working, as they carry their own
secret tokens. Change `DEMO_ACCESS_TOKEN` to lock out everyone with the
old link.

## 1. Get a free server (Oracle Cloud "Always Free")

1. Create an account at cloud.oracle.com. Pick an **EU home region**
   (e.g. Frankfurt, Amsterdam or Stockholm); it cannot be changed later.
   A card is asked for identity verification; Always Free resources are
   not charged.
2. Compute → Instances → Create instance:
   - Image: **Ubuntu 24.04**
   - Shape: **Ampere VM.Standard.A1.Flex**, 2 OCPU / 12 GB RAM (inside
     the free allowance). If it says "out of capacity", retry later or
     pick another availability domain.
   - Add your SSH public key (`~/.ssh/id_ed25519.pub`; create one with
     `ssh-keygen -t ed25519` if you have none).
3. Open ports 80 and 443:
   - Networking → your VCN → Security List → Add ingress rules for
     TCP 80 and 443 from `0.0.0.0/0`.
   - On the server, Oracle's Ubuntu image also blocks them in iptables:
     ```
     sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
4. Install Docker on the server:
   ```
   ssh ubuntu@<server-ip>
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker ubuntu   # log out and in again afterwards
   ```

## 2. Settings on the server

```
ssh ubuntu@<server-ip> 'mkdir -p ~/eidasign'
scp deploy/env.example ubuntu@<server-ip>:eidasign/.env
ssh ubuntu@<server-ip> 'nano ~/eidasign/.env'
```

Fill in every value (the file explains how to generate each secret).
Without a domain, use the server IP through sslip.io as `SITE_ADDRESS`:
`130.61.1.2` → `130-61-1-2.sslip.io`. Caddy gets an HTTPS certificate for
it automatically.

## 3. Deploy

From the repo root on your computer:

```
deploy/deploy.sh ubuntu@<server-ip>
```

It copies the code (never your local `.env`, PDFs or Gmail credentials) and
runs `docker compose up -d --build`. Run it again after every change.

**First time only**, create the database tables, then restart the API so
its migrations run:

```
ssh ubuntu@<server-ip> 'cd ~/eidasign && docker compose run --rm backend python init_database.py && docker compose restart backend worker beat'
```

(`init_database.py` only creates missing tables, so running it again is
safe. It drops everything first only with `INIT_DB_RESET=true`: never set
that on the server.)

## 4. Share

Send this link (e.g. in Messenger):

```
https://<SITE_ADDRESS>/access/<DEMO_ACCESS_TOKEN>
```

Anyone who has the link gets in, so share it only with the people it is
meant for.

## Useful commands (on the server, in ~/eidasign)

```
docker compose ps                  # what is running
docker compose logs -f worker      # Celery worker log (mails, SIGNITS)
docker compose logs -f backend     # API log
docker compose restart backend worker beat
docker compose logs -f monitor     # health checks / alerts
docker compose exec backup sh /backup.sh --once   # a backup right now
curl -s https://<SITE_ADDRESS>/api/health         # {"ok": true, ...}
```

## Backups

The `backup` service writes an encrypted `pg_dump` to `~/eidasign/backups`
every 24 hours and deletes files older than 30 days. Deploys never touch
that folder (`deploy/rsync-exclude.txt`).

- Copy the backups off the server regularly, from your own computer:
  `deploy/fetch-backups.sh ubuntu@<server-ip>`
- Keep `BACKUP_ENCRYPTION_KEY` and `DOCUMENT_ENCRYPTION_KEY` outside the
  server (password manager). Without them a backup is useless.
- Test a restore now and then (into a scratch database):

```
docker compose exec backup sh -c 'PGPASSWORD="$DB_PASSWORD" createdb -h db -U eidasign restore_test'
docker compose exec backup sh /restore.sh /backups/<newest file> restore_test
docker compose exec backup sh -c 'PGPASSWORD="$DB_PASSWORD" dropdb -h db -U eidasign restore_test'
```

Real restore: `docker compose stop backend worker beat monitor`, drop and
recreate `pdf_reader` (`dropdb` / `createdb` as above), run `restore.sh`
into `pdf_reader`, then `docker compose start backend worker beat monitor`.

## Monitoring

- `monitor` mails `ALERT_EMAIL` when the API, database, Redis, the Celery
  worker/beat (heartbeat) or the daily backup stop working, and again when
  all is well.
- It runs on the same server, so also add a free outside uptime check
  (e.g. UptimeRobot) of `https://<SITE_ADDRESS>/api/health`: it answers
  503 when something is wrong.

## 5. Going live (public instead of private by link)

1. Fill in the company details in `src/legal/company.js` (shown on the
   legal pages) and redeploy.
2. Use a real domain as `SITE_ADDRESS`.
3. Remove `DEMO_ACCESS_TOKEN` from `.env` (the gate turns off), and remove
   the `X-Robots-Tag "noindex, nofollow"` line in `deploy/Caddyfile` if
   search engines may index the site.
4. Mail: set `SENDER_EMAIL` to an address on your domain, verify the domain
   in Brevo (SPF, DKIM, DMARC) and turn off open/click tracking.
5. LLM check: `GEMINI_USE_VERTEX=true` with an EU region (or a paid Gemini
   key); keep `LANGFUSE_TRACING_ENABLED=false`.
6. Set `ALERT_EMAIL`, `BACKUP_ENCRYPTION_KEY`, and the outside uptime check.

## Notes

- Data lives in the Docker volume `pgdata` on the server, backed up daily
  (see Backups). Keep `DOCUMENT_ENCRYPTION_KEY` safe; without it the
  stored PDFs cannot be read.
- SIGNITS, Brevo and Gemini are the real services, so contracts sent from
  the hosted site are real.
- Local development is unchanged: without `DEMO_ACCESS_TOKEN` the gate is
  off, and the database settings default to your local Postgres.
