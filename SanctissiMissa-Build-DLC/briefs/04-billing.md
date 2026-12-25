# SM-04 | Migrate RevenueCat and prove the packaged billing version

Project: SanctissiMissa Lite
Package: mba.robin.helloword
Repository: https://github.com/rebots-online/sanctissimissa-lite-v3.0.0-11dec2026-03h05
Baseline: design/stitch-journeys-20261215 @ 9ce155318ac8827ffa57fd0ed3cfd8e9cb91d7bc
Pack: SM-RC-20261216.1
Scope: prepare and verify builds only. No deployment, store upload, rollout or charge.
Role: Android commerce engineer
Requires: SM-02
Owned work: src-tauri/gen/android/app/build.gradle.kts, CommercePlugin.kt, src-tauri/src/commerce.rs and billing tests

Play reported Billing Library 7.1.1 in bundle 300002. The design branch pins com.revenuecat.purchases:purchases:8.11.0. Confirm the dependency path before changing it. From src-tauri/gen/android run the following on the configured Android host.

~~~bash
./gradlew :app:dependencyInsight --dependency com.android.billingclient:billing --configuration universalReleaseRuntimeClasspath
~~~

If the variant has a different name, inspect :app:resolvableConfigurations and use the actual release runtime configuration. Capture the resolved graph both before and after. Choose and record an exact published stable RevenueCat Android 9.x patch compatible with the toolchain and Billing 8+, or retain a compatible newer SDK already integrated. Use the official migration notes. Pin the approved concrete release. Do not use a dynamic selector or force only the transitive Billing Client.

Review src-tauri/gen/android/app/src/main/java/mba/robin/helloword/CommercePlugin.kt and the Rust bridge for changed callbacks, error codes, product lookup, offer selection, cancellation, pending state, entitlement refresh, restore and retries. Update any generated-project source or template that could undo the pin. Check Kotlin, AGP and minSdk compatibility. Compile the release variant through the supported workflow.

Use existing Play package, RevenueCat app, public SDK configuration, products, offering, entitlement IDs, VITE_COMMERCE_CHANNEL=play and existing bookstore verification settings. Verify one-time items have correct consumable status before relying on restoration. Preserve anonymous eligibility and pricing. Do not switch to Test Store or change live product settings. Use deterministic tests for success, cancellation, pending, offline, duplicate callbacks and restore. Exercise real product lookup and existing entitlements without a new charge when available.

Pass on a clean release graph with no selected Billing 7, successful native compilation and passing bridge tests. Record deferred device or dashboard evidence. SM-10 must verify com.google.android.play.billingclient.version in the actual merged manifest and signed artifacts.

## Return to the lead

Record SM-04, PASS / FAIL / PENDING / UNVERIFIED, commit or input SHA, exact commands and exit codes, observations and evidence locations. Identify any remaining action. Preserve previous work and finish unaffected checks. Do not report a test you did not run. Keep all release writes under one coordinator.
