# Setting up the system on the client's server

A draft, for whoever installs the system. The HTTPS and phone steps were tested on the dev PC and an Android phone on 2026-12-01. **The server install itself hasn't been tested yet**: we don't know the server's OS or whether we can install software on it (see *Open questions* in `requirements.md`). The steps assume Linux.

## What runs where

```
Phones (assistants) ─┐
                     ├─ shop Wi-Fi / LAN ─ https://<server-ip>  ─ Caddy (HTTPS, port 443)
5 PCs (browsers) ────┘                                              │
                                                                   └─ Next.js app (127.0.0.1:3000) ─ PostgreSQL
```

- One server holds the app and the database. The PCs and phones only use a browser.
- Caddy handles HTTPS and passes requests to the app. The app itself only listens on the server, never directly on the network.

## Before you start

- [ ] **A fixed address for the server.** The HTTPS certificate is made for one address (e.g. `192.168.1.50`). If the router hands the server a different address later, every phone and PC loses the app. Reserve the address in the router (DHCP reservation) or set a static IP.
- [ ] Shop Wi-Fi covers all 3 stores, and phones on the Wi-Fi can reach the server.
- [ ] Permission to install software on the server.

## 1. Install the software

Node.js 20 (LTS), PostgreSQL 16 or 17, Git, OpenSSL (usually already there) and Caddy.

```bash
# Debian / Ubuntu example
sudo apt install -y postgresql git openssl
# Node.js 20: https://nodejs.org (or nodesource / nvm)
# Caddy: https://caddyserver.com/docs/install
```

## 2. Database

```bash
sudo -u postgres createuser --pwprompt wholesale
sudo -u postgres createdb --owner=wholesale wholesale
```

## 3. The app

```bash
sudo mkdir -p /opt/wholesale && sudo chown "$USER" /opt/wholesale
git clone https://github.com/zayn309/wholesale-system.git /opt/wholesale
cd /opt/wholesale
cp .env.example .env      # then fill it in, see below
npm ci
npm run db:deploy         # creates the tables. Never use db:migrate or "migrate reset" here
npm run build
```

`.env` on the server:

| Setting | Value |
|---|---|
| `DATABASE_URL` | `postgresql://wholesale:<password>@localhost:5432/wholesale?schema=public` |
| `SESSION_SECRET` | a new random string: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SEED_PASSWORD` | leave empty: **don't load demo data on the real server** |
| `INSECURE_COOKIES` | leave empty: the server uses HTTPS |

Create the first admin account (it asks for the password without showing it, minimum 8 characters):

```bash
npm run admin:create -- <username> "<full name>"
```

Then log in and add everyone else from Settings → Users.

## 4. HTTPS certificate

```bash
cd /opt/wholesale
npm run cert -- 192.168.1.50      # the server's fixed address
```

This creates `.certs/`:

| File | What it is |
|---|---|
| `ca.crt` | Installed **once on every phone and PC** so they trust the server |
| `ca.key` | **Secret.** Whoever has it can fake websites to every device that trusts `ca.crt`. Keep it on the server only, readable by the admin only (`chmod 600`), and back it up somewhere safe |
| `server.crt`, `server.key` | Used by Caddy. Valid for 825 days (about 2 years 3 months). Renew by running the same command again; devices stay trusted |

If the server's address ever changes, run `npm run cert -- <new-address>` and restart Caddy. Phones don't need anything new. (`npm run dev:https` and `npm run start:https` do this automatically on start: `scripts/ensure-cert.mjs`.)

## 5. Run the app as a service

`/etc/systemd/system/wholesale.service`:

```ini
[Unit]
Description=Wholesale system
After=network.target postgresql.service

[Service]
WorkingDirectory=/opt/wholesale
ExecStart=/usr/bin/npm start -- -H 127.0.0.1 -p 3000
Environment=NODE_ENV=production
Restart=always
User=wholesale

[Install]
WantedBy=multi-user.target
```

`/etc/caddy/Caddyfile`:

```
https://192.168.1.50 {
	tls /opt/wholesale/.certs/server.crt /opt/wholesale/.certs/server.key
	reverse_proxy 127.0.0.1:3000
}
```

```bash
sudo systemctl enable --now wholesale
sudo systemctl reload caddy
```

Users then open **https://192.168.1.50** (no port number).

*On a PC without Caddy (e.g. the Windows dev PC):* `npm run build`, then `npm run start:https`. A small Node script (`scripts/https-proxy.mjs`) serves HTTPS on port 3000 with the same `.certs/` files and passes requests to the app on 127.0.0.1:3001. Fine for testing. On the real server, use Caddy as above.

## 6. Daily backups

Receipts and stock are the business's records, so back them up every day, and keep a copy **off the server** (another PC or a USB drive). A backup that sits on the same disk dies with the disk.

```bash
# /etc/cron.d/wholesale-backup: every night at 23:30, keep 30 days
30 23 * * * postgres pg_dump -Fc wholesale > /var/backups/wholesale/$(date +\%F).dump && find /var/backups/wholesale -name '*.dump' -mtime +30 -delete
```

Restore test (do it once, on a spare database, so you know it works):

```bash
createdb wholesale_restore_test && pg_restore -d wholesale_restore_test /var/backups/wholesale/<date>.dump
```

## 7. Updating the app

Outside working hours (someone halfway through a receipt would lose it):

```bash
cd /opt/wholesale
pg_dump -Fc wholesale > /var/backups/wholesale/before-update-$(date +%F).dump
git pull
npm ci
npm run db:deploy
npm run build
sudo systemctl restart wholesale
```

Phones and PCs get the new version the next time they open or refresh the app. Nothing is installed on them.

## 8. Setting up each phone

Tested on Android, 2026-12-01. The staff version, in Arabic, is `docs/phone-setup-ar.md`.

1. Connect the phone to the shop Wi-Fi.
2. Get `ca.crt` onto the phone (WhatsApp, USB, or a temporary download link) and install it:
   - **Android:** Settings → search "CA certificate" → **CA certificate** → Install anyway → pick the file. ⚠️ Not "Wi-Fi certificate" or "VPN & app user certificate": Chrome ignores those. Check under Settings → Trusted credentials → **User** that "Wholesale system local CA" is listed. Android may ask for a screen lock first.
   - **iPhone:** open the file → Settings → Profile Downloaded → Install. Then Settings → General → About → **Certificate Trust Settings** → switch on "Wholesale system local CA". Without this last step the iPhone ignores it.
3. **Fully close the browser** (swipe it away) and reopen it. Chrome remembers earlier "proceed anyway" choices until it restarts.
4. Open `https://<server-ip>`. There must be no warning. A warning means step 2 didn't work.
5. Android Chrome: ⋮ → **Install app**. iPhone Safari: Share → **Add to Home Screen**.
6. Log in from the new icon.

PCs: install `ca.crt` once as a trusted root (on Windows, double-click → Install Certificate → Local Machine → "Trusted Root Certification Authorities").

## When someone leaves

Settings → Users → deactivate their account. If they used a personal phone, they can also remove the certificate (Android: Trusted credentials → User; iPhone: Settings → General → VPN & Device Management).
