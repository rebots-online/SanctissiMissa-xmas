# SM-10 | Verify the signed APK, AAB and native symbols

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Android QA reviewer
Requires: SM-08
Owned work: Read-only artifact inspection and designated test devices

Use the exact release binaries produced by SM-08. Locate them through the release logs and collector paths. Set APK, AAB, SYMBOLS and BUNDLETOOL to the verified absolute file paths. Select the configured Android Build Tools on PATH. Record outputs and exit status. No Play upload is included.

~~~bash
sha256sum "$APK" "$AAB" "$SYMBOLS"
apksigner verify --verbose --print-certs "$APK"
aapt2 dump badging "$APK"
aapt2 dump xmltree "$APK" --file AndroidManifest.xml
jarsigner -verify -verbose -certs "$AAB"
java -jar "$BUNDLETOOL" validate --bundle="$AAB"
java -jar "$BUNDLETOOL" dump manifest --bundle="$AAB" --module=base
java -jar "$BUNDLETOOL" dump config --bundle="$AAB"
zipalign -c -P 16 -v 4 "$APK"
unzip -t "$SYMBOLS"
unzip -Z1 "$SYMBOLS"
adb devices -l
~~~

Verify both manifests identify mba.robin.helloword and the same new name and code as the stamp. Record Play high-water evidence separately. Confirm com.google.android.play.billingclient.version is 8.0.0 or higher and matches dependencyInsight. Check the APK signer against the intended test channel and AAB signer against the registered upload key. Do not assume Play’s app-signing certificate equals the upload key. Compare minSdk, targetSdk, supported ABIs, required features and device coverage against the prior release.

Check the bundle alignment settings and all relevant packaged 64-bit native libraries, including third-party libraries. Use NDK llvm-readelf -lW on extracted copies of the actual ELF files. Require LOAD alignment at least 0x4000 and valid offset alignment. For uncompressed native libraries inspect PAGE_ALIGNMENT_16K and a generated install set as well as the standalone APK. Confirm the actual device with adb -s "$SERIAL" shell getconf PAGE_SIZE. Record 16384 only when observed. Test normal-page hardware separately.

Match the symbols archive to every shipped ABI using llvm-readelf -n build IDs and check debug information. The current script targets arm64-v8a, armeabi-v7a, x86 and x86_64, each with libsanctissimissa_lib.so. Inspect src-tauri/gen/android/app/build/outputs/native-debug-symbols/universalRelease/ and the final copy. Record other unsymbolicated libraries explicitly. Never rename an unrelated ZIP to satisfy the check.

Use only the designated test device. If the installed signer is compatible, run adb -s "$SERIAL" install -r "$APK" without wiping data. Check preserved notes, calendar, offline prayer text, billing and restore with no charge. Where production uses another signing key, use a compatible prior test installation for upgrade coverage and leave Play-delivered upgrade unverified. Do not uninstall to fake a successful upgrade. Run a clean install separately on a disposable device. Record device model, API, ABI, page size, previous version, new version, launch outcome, screenshots and relevant logs.

Pass on binary identity, version and billing, verified symbols and alignment, and observed APK results for the tested cases. Identify exact coverage gaps. Device availability does not prevent SM-11 from collecting completed files. APK testing precedes any future AAB upload.

## Return to the lead

Record SM-10, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
