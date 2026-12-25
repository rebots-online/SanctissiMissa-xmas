#!/bin/bash
# Runs as root inside container 115 (Zoraxy). Adds two addresses that lead to the bookstore.
# Changes no existing rule. Needs one restart of the router: all sites pause for a few seconds.
# Usage: router.sh     or: router.sh --back
set -euo pipefail
DIR=${DIR:-/opt/zoraxy/conf/proxy}; TARGET=${TARGET:-192.168.0.136:8787}; ROUTER=${ROUTER:-127.0.0.1}
NAMES="hg5iggi7gw6k.sanctissimissa.com bookstore.robin.mba"
answers() { curl -sk -m 5 --resolve "$1:443:$ROUTER" "https://$1$2" || true; }
others() { for f in "$DIR"/*.config; do n=$(basename "$f" .config); [[ " $NAMES root stalmail " == *" $n "* ]] || echo "$n $(curl -sk -m 8 -o /dev/null -w '%{http_code}' --resolve "$n:443:$ROUTER" "https://$n/")"; done; }
back() { for n in $NAMES; do [ -f "$DIR/$n.config" ] && mv "$DIR/$n.config" "/root/$n.config.set-aside-$(date +%s)"; done; systemctl restart zoraxy; echo "The two addresses are removed again."; }
[ "${1:-}" = --back ] && { back; exit; }
curl -fsS -m 5 "http://$TARGET/healthz" | grep -q webhookQueue || { echo "Stopped: the bookstore is not on the new version. Update it first."; exit 1; }
for n in $NAMES; do [ ! -e "$DIR/$n.config" ] || { echo "Stopped: $n already has a rule."; exit 1; }; done
before=$(others)
for n in $NAMES; do
python3 - "$DIR/www.robin.mba.config" "$DIR/$n.config" "$n" "$TARGET" <<'P' 2>/dev/null || { echo "Stopped: could not write the rule for $n."; exit 1; }
import json, sys
source, out, name, target = sys.argv[1:]
rule = json.load(open(source))
rule['RootOrMatchingDomain'] = name
rule['ActiveOrigins'] = [dict(rule['ActiveOrigins'][0], OriginIpOrDomain=target)]
# The service has its own limits. Store servers and the app are not browsers, so no crawler filter.
rule.update(RequireRateLimit=False, BlockAICrawlers=False, BlockCommonExploits=False)
json.dump(rule, open(out, 'w'), indent=1)
P
chmod 755 "$DIR/$n.config"; done
systemctl restart zoraxy; sleep 8
ok=1
for n in $NAMES; do
  answers "$n" /healthz | grep -q webhookQueue && answers "$n" /v1/catalogue | grep -q '"editions"' && echo "$n reaches the bookstore." || { echo "$n does NOT reach the bookstore."; ok=0; }
done
[ "$(others)" = "$before" ] && echo "The other sites answer as before." || { echo "Another site answers differently now:"; diff <(echo "$before") <(others) || true; ok=0; }
[ $ok = 1 ] || { back; exit 1; }
