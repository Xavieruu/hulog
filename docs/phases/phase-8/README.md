# Phase 8 · Private beta verification

[Roadmap](../../../README.md) · Previous [Phase 7](../phase-7/README.md) · Next [Release 1.1](../v1-1/README.md)

**In progress** · Verify the full journey on real Android hardware and supported browsers before inviting testers.

## Verification tasks

- **T31** Run a signed Android build and browser against isolated staging with synthetic accounts.
- **T32** Collect performance, accessibility, privacy, recovery and rollback evidence. Block release if required evidence is missing.

## T31 · Local device journey

Run `corepack pnpm exec vitest run tests/two_clients.test.ts` for two independent device keys and a third revoked device. The test uses disposable PGlite and the signed Fastify API. A revoked session gets 401. A fresh session using the revoked key gets 403.

With the pinned Flutter SDK on PATH, Chrome installed and HULOG_SODIUM set to the desktop libsodium library, run `./tooling/journey.ps1` from PowerShell. It builds the web app, launches a clean browser context and starts Flutter in separate processes for offline save, upload and reverse sync. No hosted project or personal login is used. Only the test bundle mounts the React account panel with a synthetic identity.

For physical debug testing, put adb on PATH and use `./tooling/journey.ps1 -AndroidId <authorized-device>`. The test uses a temporary USB reverse port, the separate app ID `app.hulog.hulog.journey` and a synthetic test vault. Do not distribute the integration APK. The debug test cannot qualify as a signed staging release.

The Windows Flutter host and Chrome passed the local journey, including offline reload, keyboard confirmation, duplicate prevention, browser accessibility scanning and viewport overflow checks at 320, 768 and 1440 pixels. The host test uses a mock secure key store. Real Keystore, install, screen reader and background delivery checks remain open.

## T32 · Beta blocked

[Runbook](../../runbook.md) · [Evidence validator](../../../tooling/release.ts) · [Staging workflow](../../../.github/workflows/staging.yml)

Local checks covered 77 TypeScript tests, 47 Flutter tests, the production web build and a Chrome 159.0.8154.113 journey. The Android SDK verified a v2 signature and the separate staging app ID on a local ARM64 build using a disposable test certificate and unreachable synthetic origins. That packaging check provides no physical installation or staging service evidence.

Local CPU replay of 10,000 synthetic deposits across 20 members gave the same ordered state digest and a balance of 50,005,000 centavos on both runtimes. These 30-sample measurements cover ledger projection only. They exclude encryption, storage, rendering and network propagation.

| Runtime | p50 | p95 | Worst |
| --- | ---: | ---: | ---: |
| Node 24.19.0 | 36.86 ms | 58.64 ms | 76.48 ms |
| Flutter host on Windows | 72.62 ms | 119.63 ms | 200.04 ms |

Run `corepack pnpm exec tsx tooling/benchmark.ts` at the repository root and `flutter test --no-pub test_support/benchmark.dart` from apps/mobile. Compare the printed digests. The gate rejects missing measurements, invalid counts, different states and failed checks. A synthetic passing test proves validator behavior only.

## How to verify completion

Record ₱500 offline, restart Android and reconnect. Confirm one posting on web, then repeat in reverse. Revoke a third device and verify denied access. Benchmark 10,000 events per jar with 20 members against the plan’s thresholds.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
