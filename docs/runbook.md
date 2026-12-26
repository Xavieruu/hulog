# Hulog private beta runbook

**Current decision · blocked.** The [Phase 8 results](phases/phase-8/README.md) cover local synthetic tests. The workflow checks submitted evidence. It has no deployment or invitation step.

## 1. Isolate the candidate

Use a clean checkout of the exact commit on main. Install the [pinned tools](../tooling/versions.md), run `corepack pnpm install --frozen-lockfile` at the repository root and `flutter pub get --enforce-lockfile` in apps/mobile. Run the normal continuous checks and [local journey](phases/phase-8/README.md). Close the remaining [Phase 7 work](phases/phase-7/README.md#before-private-beta) before approving a candidate.

Follow the [environment register](../infrastructure/environments.yaml). Create a dedicated staging project with private storage, synthetic users, restricted redirects, test push and SMTP delivery. Keep databases, signing certificates, sessions, device identifiers and provider credentials separate from production. Review additive migrations on a restored staging copy first. Verify revocation and access policies. Deploy the compatible staging API first, then the web preview, then the private APK. Keep scheduler, database and push credentials server-side.

For staging web builds, supply only NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and NEXT_PUBLIC_HULOG_API for this project. Confirm the web preview origin matches API CORS settings. The debug journey uses loopback and disposable accounts, independently of these origins.

## 2. Build and verify the private APK

Use the staging signing key backed up outside the checkout. Provide HULOG_KEYSTORE as an absolute path and set HULOG_KEY_ALIAS, HULOG_STORE_PASSWORD and HULOG_KEY_PASSWORD through a secure build environment. Set STAGING_SUPABASE_URL and STAGING_HULOG_API to the approved HTTPS origins and STAGING_CLIENT_KEY to the publishable client key. Register only `app.hulog.hulog.staging://auth/callback` for this Android build.

Run in a fresh PowerShell session from apps/mobile. Let Flutter regenerate release plugin registration when switching from debug tests.

```powershell
$env:HULOG_STAGING = 'true'
flutter build apk --release --dart-define=HULOG_ENV=staging `
  "--dart-define=SUPABASE_URL=$env:STAGING_SUPABASE_URL" `
  "--dart-define=HULOG_API=$env:STAGING_HULOG_API" `
  "--dart-define=SUPABASE_PUBLISHABLE_KEY=$env:STAGING_CLIENT_KEY"
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
$apk = 'build/app/outputs/flutter-apk/app-release.apk'
apksigner verify --verbose --print-certs $apk
if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed' }
aapt dump badging $apk | Select-String '^package:|^application-label:'
(Get-FileHash -Algorithm SHA256 $apk).Hash.ToLowerInvariant()
```

Check for application ID `app.hulog.hulog.staging`, label **Hulog Beta**, and the approved signer SHA-256 fingerprint. Reject debug keys, synthetic keys and unexpected origins. Store the verified APK privately with the exact source revision. Configure the GitHub staging environment with reviewer protection and the independently verified lowercase STAGING_APK_SHA256 and STAGING_SIGNER_SHA256 variables. No signing material belongs in workflow inputs.

## 3. Collect real evidence

1. Install the verified candidate on the baseline physical Android 10 phone with 4 GB RAM. Test upgrade without uninstalling. Use a 4-core, 8 GB laptop and record models, OS builds and browser versions. Repeat the accessibility journey in Safari.
2. With synthetic records only, save ₱500 offline, fully terminate the app, reopen and reconnect. Confirm the merge and retry. Count exactly one event on web. Repeat from an offline installed web app to Android. Verify centavos and ordered end-state digests. Revoke another device, then verify 401 for the old session and 403 for a request with a valid session and revoked device key.
3. Inspect encrypted storage with a unique fixture marker, including journals, logs and diagnostics. Check wrong-key refusal, Keystore and non-exportable browser keys. Exercise clean-device recovery, conflicts, deletion, sign-out with queued work, stale backup restore and revoked grants. Verify scheduled backups, alerts, private push and opt-in feedback. Check hosting limits and quota alerts at 70% and 90%.
4. Check small, medium and large layouts at 320, 768 and 1440 pixels, both themes, reduced motion, 200% text, keyboard-only submit, focus return, screen reader money pronunciation, contrast and equivalent chart tables. Verify the home dashboard limits.
5. Run release builds with 20 active members and 10,000 events in each jar. Shape traffic to 80 ms RTT and 10 Mbps with a warm backend. Record 30 independent measurements per platform per metric in milliseconds. Record cold API wake separately. Verify zero lost or duplicate events and exact centavo parity across runs.

| Metric | Measurement | Maximum p95 |
| --- | --- | ---: |
| confirm | Confirmation to durable local acknowledgement | 300 ms |
| dashboard | Unlocked cache to interactive dashboard | 1,000 ms |
| propagation | Accepted submission to peer paint | 3,000 ms |
| search | Query to complete results | 500 ms |
| coldStart | Cold launch to first usable screen | 3,000 ms |

## 4. Exercise rollback

Pause affected writes immediately on exposure, incorrect balances, duplicate deposits or failed recovery. Preserve encrypted local queues. Disable the affected feature, halt distribution and restore the previous compatible API and web artifacts. Ship a higher-version Android fix. Preserve receipts and event sequences. Restore the database and manifests in isolation, replay the suffix through authorized clients, and compare hashes, balances and current grants. Never restore revoked access. Record recovery time and the unconfirmed-data window in milliseconds. Obtain explicit approval before any destructive repair. Verify pending uploads drain exactly once before resuming writes.

## 5. Evaluate and review

From the root, create a blank local record once per candidate with `node tooling/release.ts --template | Set-Content -Encoding utf8 .beta/evidence.json` after creating the ignored .beta directory. Fill in direct measurements and mark checks true only after their underlying tests pass. Keep raw reports in private storage. Use a consistent canonical ordering for both client state digests and record lowercase SHA-256 values. Do not include keys, tokens, contact details, financial records or device serials.

Run `node tooling/release.ts .beta/evidence.json`. Missing evidence or a failed threshold returns a nonzero status. The script reports nearest-rank p50, p95 and worst. Submit only the sanitized JSON to **Private beta evidence** on main. Reviewers must compare the measurements with private reports and verify normal CI on the same commit. A green result is a review prerequisite. Inviting testers or releasing publicly requires a separate decision.
