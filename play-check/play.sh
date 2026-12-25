#!/usr/bin/env bash
aab=$(find a -name '*universal-release.aab'); z=$(find a -name '*native-debug-symbols.zip'); bt="java -jar bt.jar"; B=$(ls -d $ANDROID_HOME/build-tools/* | sort -V | tail -1)
echo "== files"; stat -c '%s %n' "$aab" "$z"; sha256sum "$aab" "$z"
echo "== manifest"; $bt dump manifest --bundle="$aab" > m.xml; grep -oE '(package|android:versionCode|android:versionName|android:targetSdkVersion|android:minSdkVersion|android:debuggable|android:extractNativeLibs)="[^"]*"' m.xml | sort -u; grep -oE 'uses-permission[^>]*' m.xml
echo "== signer (expected 56c13674ef22df95deb1e5c468820e8cfa3ea2f522511749ab7b6e5bde3bd943)"; keytool -printcert -jarfile "$aab" | grep -E "Owner|SHA256:"; jarsigner -verify "$aab" | head -3
echo "== validate"; $bt validate --bundle="$aab" >/dev/null && echo valid
echo "== download size per phone (limit 500 MB base module)"; $bt build-apks --bundle="$aab" --output=all.apks >/dev/null 2>&1; $bt get-size total --apks=all.apks --dimensions=ABI --human-readable-sizes
echo "== modules"; unzip -Z1 "$aab" | cut -d/ -f1 | sort | uniq -c
echo "== 16 KB pages (64-bit libraries must show 0x4000 or more)"; mkdir -p u; unzip -qo "$aab" 'base/lib/*' -d u; for f in $(find u -name '*.so' | grep 64 | sort); do echo "$f $(readelf -lW $f | awk '/LOAD/{print $NF}' | sort -u | tr '\n' ' ')"; done
echo "== symbols zip (limit 800 MB)"; unzip -l "$z"
echo "== symbols match the shipped libraries"; mkdir -p s; unzip -qo "$z" -d s; for f in $(cd s; find . -name '*.so'); do a=$(readelf -n s/$f | awk '/Build ID/{print $3}'); b=$(readelf -n u/base/lib/$f | awk '/Build ID/{print $3}'); echo "$f ${a:-none} $([ -n "$a" ] && [ "$a" = "$b" ] && echo match || echo "DIFFERENT ${b:-none}")"; done
echo "== private chat key inside?"; mkdir -p x; unzip -qo "$aab" -d x; grep -rlaE 'sk-or-v1-[0-9a-f]{20}' x | sed 's/^/KEY FOUND IN /' | head; grep -rlaE 'sk-or-v1-[0-9a-f]{20}' x >/dev/null || echo no
rm -rf x s all.apks; true
