# Phase 5 · Withdrawals and corrections

[Roadmap](../../../README.md) · Previous [Phase 4](../phase-4/README.md) · Next [Phase 6](../phase-6/README.md)

**Shared flow tested locally** · Open Account, unlock Shared spaces and expand a jar on web or History and withdrawals on Flutter.

## What changed

- **[T19 withdrawals](https://github.com/Xavieruu/hulog/commit/d99f1b0)** · Owners and admins can record a shared withdrawal online with a reason. Direct posting is the default. With two active managers, a jar can require approval from a different manager. Pending requests leave the balance unchanged. The requester can cancel, and another manager can reject. A changed balance or membership policy can require a new request.
- **[T20 corrections](https://github.com/Xavieruu/hulog/commit/046e099)** · Members can correct deposits they recorded. Managers can correct delegated entries. Corrections, voids and restorations preserve previous versions. Changing an approved withdrawal requires fresh approval. The ledger checks balances by effective time and uses accepted sequence to break ties.
- **[T21 history](https://github.com/Xavieruu/hulog/commit/68bff7b)** · Search and filter financial entries or expand Activity for requests, decisions and edits. If two people edit the same revision, compare the original, local and remote values before choosing which to keep.
- **[Delivery and review fixes](https://github.com/Xavieruu/hulog/commit/8eda19e)** · Both clients save the sealed event before sending and reuse its ID after a lost response. A stale browser tab cannot discard a newer draft.

## Verification

1. Deposit ₱1,000, withdraw ₱800 and add ₱500. The balance is ₱700. Changing the first deposit to ₱500 would leave −₱300 at the withdrawal, so the original must remain.
2. Correct the first deposit to ₱900 instead. The balance becomes ₱600. Void the last deposit to reach ₱100, then restore it to return to ₱600.
3. With two managers, require approval and request a withdrawal. Check that only the second manager can approve. Change the balance before approval and confirm that the stale request cannot post.

The first two scenarios use [shared test data](../../../contracts/ledger.json). Run `pnpm typecheck` and `pnpm exec vitest run` at the root. In `apps/mobile`, run `flutter analyze --no-pub` and `flutter test --no-pub`. Both static checks passed, along with 63 Vitest and 38 Flutter tests. Both builds passed. The web production build uses `pnpm exec next build --webpack` in `apps/web`. The Android debug build uses `flutter build apk --debug --no-pub` in `apps/mobile`.

## Remaining checks

On the Phase 6 branch, select Withdraw on a personal jar, choose an amount and confirm. A withdrawal above the jar balance stays unsaved. Shared jars close outstanding withdrawal requests when a manager switches to direct posting. Approved withdrawal edits still need fresh approval. Live two-device races, physical Android interaction and notification delivery still need verification. The lost-response tests simulate transport failures.

[Requirements](../../superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../superpowers/plans/2026-12-16-hulog-implementation.md)
