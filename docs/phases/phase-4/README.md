# Phase 4 · Shared spaces

[Roadmap](../../../README.md) · Previous [Phase 3](../phase-3/README.md) · Next [Phase 5](../phase-5/README.md)

**In progress** · [T16 corrections](https://github.com/Xavieruu/hulog/commit/1b14342) cover the API. Shared-space screens are still planned.

## Implemented

- **T16** Only shared spaces accept invitations. Codes expire within 24 hours. Approval checks the code again and reserves a color under the space lock. Owners alone assign admins. Each account and IP address gets five failed attempts per 15 minutes.
- **Device revocation** requires a replacement recovery key. Hulog rejects the revoked session and advances affected key versions. Shared writes pause until the owner opens the account and publishes signed, encrypted keys for all remaining devices. If a member has no available device, that member needs to enroll one before the shared space can resume.
- **Verification** · Run `pnpm exec vitest run tests/join_race.test.ts tests/identity.test.ts tests/rotation.test.ts tests/signout.test.ts`. The tests cover two applicants competing for slot 20, pending access, expired and revoked codes, duplicate approvals, color collisions, device revocation, key distribution and account cleanup. Run `flutter test` from `apps/mobile` with the host libsodium path configured.
- **Upgrade** · Apply migrations through 010. Migration 007 narrows the grants in 006. Migration 009 retires old-format invitation codes and their pending requests. Issue new codes after upgrading.

## Planned work

- **T17** Rotate keys after removal and preserve rejected offline drafts for private export.
- **T18** Support codes, QR links, unique member colors, delegated entries and former-member labels.

## How to verify completion

Race two approvals for the last slot. Only one should succeed. Remove a member while their phone is offline and confirm their pending contribution never reaches the shared balance.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
