# Phase 0 · Interoperability

[Roadmap](../../../README.md) · Next [Phase 1](../phase-1/README.md)

**Host prototype verified** · Prove that Flutter and TypeScript can read the same encrypted deposits and calculate the same balance.

## Implemented

- **T01** Define the shared event format and reject malformed IDs, duplicate fields and ambiguous numbers.
- **T02** Open signed ₱500 records in both directions. Reject tampered ciphertext and incorrect signatures.
- **T03** Replay deposits in sequence using historical permissions. Pause at gaps and ignore repeated delivery.

## Verified scenario

Deliver ₱100 and ₱250 as records 1 and 3. Both clients wait for record 2. Deliver ₱150 as record 2 and repeat record 3. Both produce ₱500 and the same SHA-256 digest.

## Run the host tests

Use the [reviewed source](https://github.com/Xavieruu/hulog/tree/d00cf9d909e949fb3fb467a61391d7f0db3afbf4) or check out `f337da8` in a clean clone. The tested tools were Node.js 24.19.0, pnpm 10.34.10, Flutter 3.44.7 and Dart 3.12.2. See the [toolchain register](https://github.com/Xavieruu/hulog/blob/f337da83de2317fa833b19f944794e9aa0068e74/tooling/versions.md).

On Windows x64, follow the [protocol and native library instructions](https://github.com/Xavieruu/hulog/blob/f337da83de2317fa833b19f944794e9aa0068e74/docs/protocol.md) to verify and extract libsodium 1.0.22. Set the DLL path below to your actual location. Run from the repository root in PowerShell.

```powershell
git switch --detach f337da8
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test

$env:HULOG_SODIUM = 'C:\path\to\libsodium.dll'
Push-Location apps/mobile
flutter pub get --enforce-lockfile
flutter analyze --no-pub
flutter test --no-pub
Pop-Location
```

| Check at commit `d00cf9d` | Result |
| --- | --- |
| Vitest | 25 passed |
| Flutter host tests | 9 passed |
| TypeScript and Flutter analysis | Passed |

## Limits

The demo handles deposits in memory and assumes trusted sequence numbers, checkpoints and membership history. Pending records must be fetched again after restart. Test keys are public fixtures and must never protect real savings. Device packaging, browser execution and durable synchronization remain unverified.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
