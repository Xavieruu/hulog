# Phase 2 · Offline personal savings

[Roadmap](../../../README.md) · Previous [Phase 1](../phase-1/README.md) · Next [Phase 3](../phase-3/README.md)

**In progress** · Let a guest create a jar and save money without creating an account or connecting to the internet.

## Amount handling

**T06** Both clients parse plain decimal input from ₱0.01 through ₱999,999,999.99 into integer centavos. They flag contributions of ₱100,000 or more for review. The development sample at /home stays separate from guest data.

Run `pnpm exec vitest run tests/bounds.test.ts` from the repository root and `flutter test test/bounds_test.dart` from `apps/mobile`. Both suites use [the same examples](../../../contracts/money.json).

## Encrypted guest drafts

**T07** Each commit inserts an entry and its pending ID in one transaction. A second insert with the same ID fails without replacing the original. The storage modules are separate from the sample UI. Guest setup saves the profile in the same vault.

- Android uses Drift with SQLite3MultipleCiphers. Opening requires the expected cipher and a valid key. The guest key lives in Flutter Secure Storage. The app disables Android backup.
- Web encrypts entry contents with AES-GCM and binds each ciphertext to its entry ID. IndexedDB stores a non-exportable browser key, a key check and the encrypted entries. IDs and pending status remain visible. Same-origin code can use the key. Clearing site data can remove both the key and the records.
- Production caches the anonymous public landing page, manifest, icon and referenced static assets. The worker ignores API calls, other routes and requests with query strings.

Run `pnpm exec vitest run tests/restart.test.ts` from the root and `flutter test test/restart_test.dart` from `apps/mobile`. The tests interrupt a second transaction before the queue insert completes, reopen the database and check the first record, queue and wrong-key refusal.

### Local verification

An isolated Android 14 emulator ran a temporary test entry point with the guest key provider. After a force-stop inside the second transaction, reopening returned only the first draft and its queue entry. Neither the database nor the rollback journal contained the fixture text. Chrome loaded the production shell offline and a separate test harness decrypted a saved draft after reload. These checks cover the storage layer. Physical devices and other browsers remain unverified.

## Guest setup

**T08** Launch at `/`. Read the local data warning, enter a nickname and choose a template or skip the first jar. Goals, opening balances and deadlines are optional. Opening balances do not create contribution records. Reload on the same browser origin or restart the app to reopen the Personal space.

## Remaining work

- **T09** Add stackable presets, custom amounts, undo, backdating and confirmation.

## How to verify completion

Start with ₱200. Tap ₱100 three times and ₱50 twice. Double-tap Confirm and restart offline. The jar should show ₱600 with exactly one ₱400 contribution.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
