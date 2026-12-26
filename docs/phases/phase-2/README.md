# Phase 2 · Offline personal savings

[Roadmap](../../../README.md) · Previous [Phase 1](../phase-1/README.md) · Next [Phase 3](../phase-3/README.md)

**Verified locally** · Guests can create jars and record contributions without an account. Web needs one online visit to cache the production app. Guest data stays on the device. There is no account sync or backup yet.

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

## Contributions

**T09** Choose Maghulog on a jar. Stack presets, add a custom peso amount or reuse a recent contribution. Edit presets to save six personal amounts. Undo removes one tap and Reset clears the amount. Expand the date and note fields to backdate a contribution within the jar’s lifetime. Confirm after checking the jar and amount. Hulog asks for acknowledgement before saving ₱100,000 or more, or an identical contribution in the same jar within a minute. Activity lists contributions separately from the opening balance.

## Run locally

From the repository root at [the Phase 2 checkpoint](https://github.com/Xavieruu/hulog/tree/8fc306179bee605e69194192849125b0da052396), use the [project toolchain](../../../tooling/versions.md).

```sh
pnpm install --frozen-lockfile
pnpm --filter @hulog/web exec next build
pnpm --filter @hulog/web exec next start -H 127.0.0.1 -p 3298
```

Open [Hulog](http://127.0.0.1:3298/) in the same browser profile on each visit. Changing hostname or port uses a separate browser database. Development mode does not register the offline worker.

For Android run `flutter pub get --enforce-lockfile` and `flutter run` from `apps/mobile` with a device or emulator attached.

## How to verify completion

Start with ₱200. Tap ₱100 three times and ₱50 twice. Double-tap Confirm and restart offline. The jar should show ₱600 with exactly one ₱400 contribution.

### Verification record

[Guest setup](https://github.com/Xavieruu/hulog/commit/d07199b60b0b30f70763f828036b2ac2f00e310e) and [quick entry](https://github.com/Xavieruu/hulog/commit/5258299d7ff6a9cccd19d0b147138271746a2531) were checked locally.

- From the root, `pnpm exec tsc --noEmit` passed and `pnpm test` passed 36 tests. The production web build passed.
- From `apps/mobile`, `flutter analyze --no-pub` passed, `flutter test --no-pub` passed 19 tests with libsodium configured, and `flutter build apk --no-pub --debug` produced the debug APK.
- Chrome passed the double-confirm and offline reload scenario at 320 px in light mode and 1280 px in dark mode. Both runs also verified repeat warnings, preset edits, a backdated ₱25.51 contribution, a note and a reference. Flutter widget tests reopened the encrypted database and verified ₱600 after double confirmation.
- The full flow still needs physical Android testing and browser coverage beyond Chrome. This milestone does not establish production security approval.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
