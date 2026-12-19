# Phase 4 · Shared spaces

[Roadmap](../../../README.md) · Previous [Phase 3](../phase-3/README.md) · Next [Phase 5](../phase-5/README.md)

**In progress** · T16 is implemented on [phase-4](https://github.com/Xavieruu/hulog/commit/80c9eb8). Shared-space invitations, join approvals, roles and member limits are enforced by the API.

## Implemented

- **T16** Single-use invitations expire after 24 hours, can be revoked, require approval and assign a unique color slot. Active spaces are capped at 20 members.

## Planned work

- **T16** Issue single-use invitations valid for 24 hours. Require approval, enforce roles and cap active membership at 20.
- **T17** Rotate keys after removal and preserve rejected offline drafts for private export.
- **T18** Support codes, QR links, unique member colors, delegated entries and former-member labels.

## How to verify completion

Race two approvals for the last slot. Only one should succeed. Remove a member while their phone is offline and confirm their pending contribution never reaches the shared balance.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
