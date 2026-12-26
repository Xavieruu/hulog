# Phase 4 · Shared spaces

[Roadmap](../../../README.md) · Previous [Phase 3](../phase-3/README.md) · Next [Phase 5](../phase-5/README.md)

**Locally verified** · [Invitation controls](https://github.com/Xavieruu/hulog/commit/1b14342), [member removal](https://github.com/Xavieruu/hulog/commit/373d2ec) and [web collaboration](https://github.com/Xavieruu/hulog/commit/20dc7b8) are included in `main`.

## Implemented

- **T16** Only shared spaces accept invitations. Codes expire within 24 hours. Approval checks the code again and reserves a color under the space lock. Owners alone assign admins. Each account and IP address gets five failed attempts per 15 minutes.
- **Device revocation** requires a replacement recovery key. Hulog rejects the revoked session and advances affected key versions. Shared writes pause until the owner opens the account and publishes signed, encrypted keys for all remaining devices. If a member has no available device, that member needs to enroll one before the shared space can resume.
- **Verification** · Run `pnpm exec vitest run tests/join_race.test.ts tests/identity.test.ts tests/rotation.test.ts tests/signout.test.ts`. The tests cover two applicants competing for slot 20, pending access, expired and revoked codes, duplicate approvals, color collisions, device revocation, key distribution and account cleanup. Run `flutter test` from `apps/mobile` with the host libsodium path configured.
- **Upgrade** · Apply migrations through 012. Migration 009 retires old-format invitation codes and pending requests. Migration 011 records departures and 012 stores encrypted recovery copies of shared keys.
- **T17** Owners can remove members. Admins can remove members and viewers. Non-owners can leave. Departure preserves contributions and triggers key rotation. Each device can hold one pending shared entry at a time. Rejected entries stay private for download on web or copying on Android.
- **T18** Open Account and unlock Shared spaces. Create a space and a jar. Share an invitation by code, QR or link. Compare the fingerprint with the applicant before granting full history. Owners and admins can credit a deposit to another member. Activity shows both people.

## How to verify

1. Use separate browser profiles at the root page and sign in with different accounts. Add ₱500 before inviting the second account. Confirm the applicant sees no jars until approved.
2. Credit ₱20 to the new member. Check the notification and ₱520 balance. Take the member offline with the jar open and submit ₱100. Remove the member from the owner profile. Reconnect and verify the private export, former-member label and unchanged ₱520.
3. For a separate cross-platform check, approve a Flutter account into a jar containing ₱500. Add ₱25 in Flutter and refresh the web owner view. Both should show ₱525.

## Follow-up review

The Phase 6 branch combines departures during a pending key rotation, supports replay of older emoji titles and flags rejected browser drafts instead of confirming a deposit. Run the join race and invite tests to check repeated removals and title replay.

## Local results

Both scenarios passed against local Supabase with Chrome and the host Flutter test runtime. `pnpm exec vitest run` passed 47 tests. In `apps/mobile`, `flutter analyze --no-pub`, 24 Flutter tests and `flutter build apk --debug --no-pub` passed. Physical Android interaction and camera scanning remain unverified. Use the code across devices during local development. QR links require a reachable web origin. Set `HULOG_WEB_URL` via Flutter's `--dart-define` for a deployed web origin.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
