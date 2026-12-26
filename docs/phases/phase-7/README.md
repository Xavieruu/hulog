# Phase 7 · Data lifecycle and notifications

[Roadmap](../../../README.md) · Previous [Phase 6](../phase-6/README.md) · Next [Phase 8](../phase-8/README.md)

**In progress** · Local implementation and tests on `phase-7`. No changes to the public Android release or live data.

## Try it locally

- Open the gear on Home. Settings includes appearance, balance visibility, reminders, encrypted guest export and searchable offline help.
- Choose **Notifications → 15th and 30th**, set the time and save. Check the bell while Hulog is open. Snooze, skip or review the jar and amount. Only confirming a deposit changes savings. Dates use Manila time by default.
- In **Data & Storage**, export a guest backup. Save the text outside Hulog and keep the separate key safe. Use **Restore backup** on the welcome screen of an empty installation. Keep the original installation intact until you have compared balances and history. Guest backups are independent of account recovery keys.
- With a configured account, open **Shared spaces → Inbox · Ownership & Trash**. An owner can offer ownership to an active admin immediately or with a seven-day delay. The admin must accept. An owner with no other members can archive a space and move it to Trash for 30 days. Permanent deletion requires recent sign-in.
- On Android, long-press the shared jar name to move it to Trash. On web, expand the jar. Deletion markers hide the jar and its activity. Existing downloads and signed encrypted history may still contain prior records.
- If an upload is unconfirmed, cancel sign-out to retry. The alternative exports the encrypted queue for manual recovery and asks for confirmation before clearing the account copy. Save the account recovery key too. The guest importer does not accept upload queues.

## Local verification

Apply migrations 013 through 015 after the Phase 6 schema in an isolated environment. The API tests load migrations into disposable PGlite databases and use synthetic accounts. They do not need deployment credentials.

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm --dir apps/web exec next build --webpack
cd apps/mobile
flutter analyze --no-pub
flutter test --no-pub --reporter expanded
flutter build apk --debug --no-pub
```

Use the pinned Flutter SDK and set HULOG_SODIUM to the local libsodium library for desktop tests. The APK built without account configuration uses local guest storage.

| Task | Evidence |
| --- | --- |
| T25 | succession covers early acceptance, cancellation, transfer, last-owner protection, Trash and expiry |
| T26 | stale_snapshot checks live access, hidden jars, suffix replay and digest mismatch. Guest restore rejects overwrites |
| T27 | retention exercises 31 daily runs, 30 references to one signed encrypted record, damaged backup refusal before pruning and a removed reader |
| T28 | private_push uses a test sender to check opaque hints and invalid token removal |
| T29 | payday checks leap and nonleap February, overlaps, quiet hours, skip and snooze |
| T30 | signout checks account isolation and export. The 320-pixel Flutter test opens reminders and searches the packaged help content |

## Before private beta

- Provision and monitor the UTC job described in [schedule.yaml](../../../infrastructure/schedule.yaml). It needs DATABASE_URL and SUPABASE_URL. It purges expired spaces, inbox entries and feedback, then writes per-space snapshots. The scheduler must implement retry and failure alerts. The local ciphertext chunks and manifests use the same PostgreSQL database. They do not protect against losing that database.
- Verify the migration owner can perform account erasure in isolated Supabase staging. The deletion endpoint keeps the signing identity for shared verification. Prior downloads and identifying free text can remain. Account deletion is API-only. Client-assisted compaction and separate disaster-recovery storage are outstanding.
- Exercise real-device recovery with fresh grants, stale backups, revoked devices and actual key rotation. Shared restore loads the latest snapshot into memory, verifies signed events, replays later events, reapplies current markers and checks current membership before displaying it. Balance comparison against the previous view requires an unchanged head and policy. Personal snapshot recovery from the UI and automated queue reimport are outstanding.
- Connect the delivery worker to push providers, request permission in context and test real-device delivery. Currently reminders appear in app, with no background OS alerts. Per-jar muting, granular notification preferences and reset controls still need work. Free-text feedback is voluntary and may include personal details. The optional diagnostics field only accepts a platform name.
- Follow [Phase 8](../phase-8/README.md) for signed builds, staging, accessibility, performance, privacy and rollback checks.

[Requirements](../../superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../superpowers/plans/2026-12-16-hulog-implementation.md)
