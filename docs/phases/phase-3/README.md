# Phase 3 · Accounts and encrypted sync

[Roadmap](../../../README.md) · Previous [Phase 2](../phase-2/README.md) · Next [Phase 4](../phase-4/README.md)

**Verified locally** · [Phase 3 corrections](https://github.com/Xavieruu/hulog/commit/985807c). Guest savings stay on this device until you confirm a merge. Account jars are visible after unlocking with your recovery key.

Sign-out checks for unconfirmed uploads before clearing this account's local device credentials and sync cache. Cancel to retry, or explicitly discard the queued copy. Guest records remain on this device.

Revocation requires a recent login and confirmation of a new recovery key. Keep the replacement key offline. Hulog denies the old session and preserves historical keys inside the new recovery envelope. Other devices need the replacement key for new deposits. Previously downloaded records cannot be recalled.

## Implemented

- **T10** Isolate accounts and spaces with database policies.
- **T11** Validate Google and email OTP sessions and device proofs.
- **T12** Enroll trusted devices and verify recovery with a user-held key.
- **T13** Accept signed events against the latest sequence number.
- **T14** Retry queued changes safely after lost responses or reconnects.
- **T15** Preview, resume and verify encrypted guest migration before retiring the source.

## Run locally

Install workspace dependencies with `pnpm install --frozen-lockfile` and run `flutter pub get` in `apps/mobile`. Use Docker and the Supabase CLI. From the repository root on Linux, create the loopback network once, then start the local services.

```sh
docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 hulog-dev-local
supabase start --network-id hulog-dev-local -x realtime,imgproxy,postgres-meta,studio,logflare,vector,storage-api,edge-runtime,supavisor
supabase migration up
docker exec -i supabase_db_hulog psql -U postgres -v ON_ERROR_STOP=1 < infrastructure/verify.sql
```

Run each command below in its own terminal. The mobile helper needs a connected Android device with USB debugging enabled.

```sh
bash tooling/local-api.sh
bash tooling/local-web.sh
bash tooling/local-mobile.sh
```

1. Open [local Hulog](http://127.0.0.1:3298/), create a guest jar and record ₱500.
2. Select **Account**, enter a test email and get the code from [local Mailpit](http://127.0.0.1:55324/). Keep the recovery key somewhere private and enter it to confirm.
3. Review the jar count, deposit count and balance. Select **Confirm merge**. Use **Sync now** after an interruption. Confirm the remaining records if the transfer stopped partway through.
4. Sign in on another device. Check that savings remain locked until you supply the recovery key. Expand the account jar to check dates and amounts.
5. After verification, **Archive guest copy on this device** hides the original locally. **Restore guest copy** brings it back. To add further deposits, use the guest flow and confirm another merge. The account view is read-only.

## Verification

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run` (42 tests), `flutter analyze --no-pub`, `flutter test --no-pub` (22 tests) and `flutter build apk --debug --no-pub` passed locally. Run Flutter commands in `apps/mobile` with `HULOG_SODIUM` pointing to the host libsodium library. The production Next.js build and local database policy checks passed.
- Chrome and a Flutter host test used a local account with separate device keys. The browser dropped the response after a ₱500 deposit was accepted, retried, and restored the archived guest copy. Flutter read that deposit, submitted ₱500 in a second jar, discarded the acknowledgement and reopened the encrypted database. A fresh browser recovered both jars with exactly one deposit each. The second clients reused the local test session and supplied the recovery key separately.
- The clients check for changes every 30 seconds while the account view is unlocked. Web also refreshes on focus and reconnect. The local stack above omits Realtime. Live cursor delivery, large imports, Google OAuth, Android system authentication and physical phone interoperability still need testing. Configure Google in Supabase and enable `NEXT_PUBLIC_GOOGLE_AUTH=true` or `--dart-define=GOOGLE_AUTH=true` for provider testing. Builds without account configuration remain guest-only.
- The Android gate uses system authentication. Device enrollment uses the recovery key. Independent security review remains open before release.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
