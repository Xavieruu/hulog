# Phase 6 · Dashboards and reports

[Roadmap](../../../README.md) · Previous [Phase 5](../phase-5/README.md) · Next [Phase 7](../phase-7/README.md)

**Locally verified** · Use the root page or open the Android app. The development-only `/home` route contains sample data.

## Personal jars

Home lists the first three active jars and the five latest activities. Use **See all** for older entries.

On Android, tap **Save to** to choose any active jar, then tap **Maghulog**. You can switch jars again on the amount screen without losing the amount. Check the jar name above **Confirm** before saving. The gear on each jar opens settings. Choose **Make default jar** to change the preferred destination. The history icon opens activity and jar stats.

<p>
  <img src="hulog-home.png" width="30%" alt="Home with Travel selected above Maghulog">
  <img src="hulog-picker.png" width="30%" alt="Jar picker with four active jars and a check beside Travel">
  <img src="hulog-deposit.png" width="30%" alt="Confirming a ₱100 contribution to Christmas">
</p>

On the web, choose **Jars → Jar settings → Pin first and use by default**. Tap **Maghulog**, a preset amount and **Confirm** to record a contribution.

Jar settings let you change a goal, extend or remove a deadline and archive a jar. Archived jars retain their history and balance. Reopen one from **Jars**. These settings and the preferred order stay on the device. Personal reports include entries saved offline.

## Reports

- **Stats** combines personal jars. **Jar stats** restricts the report to one jar. Select a day, week, month, year, all time or a custom range. Both dates in a custom range are included. Monday starts the week by default.
- Shared reports are under **Account → Shared spaces**. Open a jar and choose **Members** in its report. Withdrawals reduce the collective balance. The percentage beside a member measures their share of gross deposits, including credited entries. Departure preserves the member’s history.
- The report uses the latest accepted revision and skips voided entries. Opening balances affect the balance line only. **Exact values** lists deposits, withdrawals and closing balance for every chart interval. Active days count days with deposits.
- Shared dates use Asia/Manila. Personal reports offer six timezone choices. Period and timezone selections apply to the current report view.

## Verification

Phase 4 and Phase 5 were reviewed at [330d120](https://github.com/Xavieruu/hulog/commit/330d120) and [20b8d94](https://github.com/Xavieruu/hulog/commit/20b8d94). The follow-up fixes are in `a2ce65f`. Calendar arithmetic is in `4c439d0`, report calculations in `919f00c` and the dashboards in `e044bce`.

Run `corepack pnpm typecheck` and `corepack pnpm test` at the repository root. All 68 tests passed. The production web build passed with `corepack pnpm --dir apps/web exec next build --webpack`. Chrome at 360 px confirmed a ₱100 deposit and ₱20 withdrawal persisted across reload, with ₱80 net and no horizontal overflow. Archive and reopen also passed.

From `apps/mobile`, run `flutter analyze --no-pub` and `flutter test --no-pub` after installing the locked packages and configuring the host libsodium library. Flutter 3.50.4 with Dart 3.14.4 reported no analyzer issues and 44 passing tests, including reopening the vault after changing a deposit destination.

Both clients read [calendar fixtures](../../../contracts/period.json) and [ledger fixtures](../../../contracts/gross.json). Check that 16:00 UTC on December 31 falls on January 1 in Manila. After ₱6,000 and ₱4,000 in deposits and a ₱3,000 withdrawal, the balance should be ₱7,000 and the first contributor’s share should be 60%.

The Android debug build passed with `flutter build apk --debug --no-pub`. Flutter warned that future versions will require newer Android build tools and a replacement for the legacy Kotlin integration in `sodium_libs`.

Physical Android interaction and live two-device shared reporting remain unverified.

[Requirements](../../superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../superpowers/plans/2026-12-16-hulog-implementation.md)
