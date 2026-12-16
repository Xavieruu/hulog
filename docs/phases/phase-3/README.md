# Phase 3 · Accounts and encrypted sync

[Roadmap](../../../README.md) · Previous [Phase 2](../phase-2/README.md) · Next [Phase 4](../phase-4/README.md)

**Planned** · Move guest records into a registered account and synchronize them across trusted devices.

## Planned work

- **T10** Isolate accounts and spaces with database policies.
- **T11** Validate Google and email OTP sessions and device proofs.
- **T12** Enroll trusted devices and verify recovery with a user-held key.
- **T13** Accept signed events against the latest sequence number.
- **T14** Retry queued changes safely after lost responses or reconnects.
- **T15** Preview, resume and verify encrypted guest migration before retiring the source.

## How to verify completion

Disconnect after the server accepts a ₱500 deposit but before the phone receives confirmation. Reconnect and retry. Verify one posting on both devices. Confirm that login alone cannot decrypt the account.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
