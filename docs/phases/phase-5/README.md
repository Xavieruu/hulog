# Phase 5 · Withdrawals and corrections

[Roadmap](../../../README.md) · Previous [Phase 4](../phase-4/README.md) · Next [Phase 6](../phase-6/README.md)

**In progress** · Keep a verifiable history when people spend savings or correct mistakes.

## Progress

- **[T19 withdrawal rules](https://github.com/Xavieruu/hulog/commit/d99f1b0)** · TypeScript and Dart support offline personal withdrawals, direct shared withdrawals and optional approval by a second eligible person. A changed balance blocks posting. The requester can cancel and submit a fresh request.
- **Integration pending** · The rules consume a caller-supplied balance and role snapshot. Connect them to encrypted replay and sync before exposing withdrawals in the apps. Only posted entries should reduce the balance. Verify notifications and concurrent decisions across devices.
- **T20** Preserve original values, reasons and actors for corrections, voids and restorations.
- **T21** Show competing edits and require explicit resolution. Separate activity from financial history.

## Local checks

Run `pnpm typecheck` and `pnpm exec vitest run` from the root. In `apps/mobile`, run `flutter analyze --no-pub` and `flutter test --no-pub`. Both static checks passed, along with 51 Vitest tests and 28 Flutter tests.

## How to verify completion

Record ₱1,000, withdraw ₱800, then add ₱500. Reject changing the first deposit to ₱500 because it would make the balance negative at the time of withdrawal.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
