#!/bin/bash
# Runs as root inside container 136. Replaces the bookstore program only.
# Books, catalogue, purchases, keys and settings are not touched. Deletes nothing.
# Usage: update.sh bookstore-service.tgz     or: update.sh --back
set -euo pipefail
APP=${APP:-/opt/sanctissimissa-bookstore}; DB=${DB:-/var/lib/sanctissimissa-bookstore/bookstore.db}
BACKUPS=${BACKUPS:-/var/backups/sanctissimissa-bookstore/before-update}; URL=${URL:-http://192.168.0.136:8787}
UNIT=sanctissimissa-bookstore; SUM=e7e8064112d0e2f63829ed37a6a560d6df3f2deb5bd19079f22192e0a3034b94
healthy() { for _ in $(seq 20); do if out=$(curl -fsS -m 3 "$URL/healthz" 2>/dev/null) && grep -q "$1" <<<"$out"; then return 0; fi; sleep 1; done; return 1; }
back() {
  prev=$(cat "$APP.previous") && [ -d "$prev" ] || { echo "No earlier version recorded."; exit 1; }
  systemctl stop $UNIT; mv "$APP" "$APP.set-aside-$(date +%s)"; mv "$prev" "$APP"; systemctl start $UNIT
  healthy '"ok":true' && echo "The earlier version is running again." || { echo "FAILED: the earlier version does not answer. See: journalctl -u $UNIT -n 50"; exit 1; }
}
[ "${1:-}" = --back ] && { back; exit; }
echo "$SUM  $1" | sha256sum -c --quiet
new="$APP.new-$(date +%s)"; mkdir "$new"; tar -xzf "$1" -C "$new"; chown -R root:root "$new"; chmod -R go-w,a+rX "$new"
node --check "$new/dist/main.js"
mkdir -p "$BACKUPS"; node "$new/scripts/backup-sqlite.mjs" --db "$DB" --out-dir "$BACKUPS" --keep 1000
old="$APP.before-$(date +%s)"
systemctl stop $UNIT; mv "$APP" "$old"; echo "$old" > "$APP.previous"; mv "$new" "$APP"; systemctl start $UNIT || true
# Only the new version reports its queue of purchase messages.
if healthy webhookQueue; then
  echo "New version is running:"; curl -fsS "$URL/healthz"; echo
  curl -fsS "$URL/v1/catalogue" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const c=JSON.parse(s);console.log("For sale:",c.offers.map(o=>o.productId).join(", ")||"nothing")})'
else echo "The new version did not answer; going back."; back; exit 1; fi
