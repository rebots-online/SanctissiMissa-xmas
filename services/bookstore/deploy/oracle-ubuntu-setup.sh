#!/usr/bin/env bash
# ==============================================================================
# SanctissiMissa Bookstore — Ubuntu 24.04 Setup (Oracle Cloud Always Free ARM64/x86_64,
# Vultr, Hostinger VPS, or Bare-Metal Homelab Linux)
#
# Installs Node 22, creates a dedicated non-root systemd service bound to
# 127.0.0.1:8787, and schedules nightly online SQLite backups via backup-sqlite.mjs.
# ==============================================================================
set -euo pipefail

APP_USER="${APP_USER:-smbookstore}"
APP_DIR="${APP_DIR:-/opt/sanctissimissa-bookstore}"
DATA_DIR="${DATA_DIR:-/var/lib/sanctissimissa-bookstore}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/sanctissimissa-bookstore}"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root (sudo bash $0)" >&2
  exit 1
fi

echo "[1/5] Checking Node.js 22+..."
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/^v//' | cut -d. -f1)" -lt 22 ]]; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "[2/5] Creating dedicated service user & directories..."
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR" "$DATA_DIR/packages" "$BACKUP_DIR"
chown -R "$APP_USER:$APP_USER" "$DATA_DIR" "$BACKUP_DIR"

echo "[3/5] Installing systemd service unit..."
cat >/etc/systemd/system/sanctissimissa-bookstore.service <<EOF
[Unit]
Description=SanctissiMissa Bookstore Service
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/node ${APP_DIR}/dist/main.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${DATA_DIR}

[Install]
WantedBy=multi-user.target
EOF

echo "[4/5] Installing nightly SQLite hot-backup cron job..."
cat >/etc/cron.d/sanctissimissa-bookstore-backup <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 3 * * * ${APP_USER} /usr/bin/node ${APP_DIR}/scripts/backup-sqlite.mjs --db ${DATA_DIR}/bookstore.db --out-dir ${BACKUP_DIR} --keep 14 >/var/log/sanctissimissa-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/sanctissimissa-bookstore-backup

echo "[5/5] Reloading systemd daemon..."
systemctl daemon-reload

cat <<EOF

Next steps:
  1. Copy services/bookstore/* into ${APP_DIR} and run: npm install && npm run build
  2. Copy launch packages into ${DATA_DIR}/packages and catalog.json into ${DATA_DIR}/catalog.json
  3. Create ${APP_DIR}/.env (chmod 600, owned by ${APP_USER}) using 'npm run keygen' + RevenueCat credentials
  4. Start service: systemctl enable --now sanctissimissa-bookstore
  5. Point your reverse proxy (Caddy/Nginx/Traefik) at http://127.0.0.1:8787
EOF
