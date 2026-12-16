# Phase 2 · Offline personal savings

[Roadmap](../../../README.md) · Previous [Phase 1](../phase-1/README.md) · Next [Phase 3](../phase-3/README.md)

**Planned** · Let a guest create a jar and save money without creating an account or connecting to the internet.

## Planned work

- **T06** Parse exact centavos between ₱0.01 and ₱999,999,999.99. Reject negative amounts and excess decimal places.
- **T07** Protect local records in encrypted SQLite and IndexedDB. Recover cleanly after interrupted writes.
- **T08** Create a Personal space, explain guest data loss risks and offer optional jar templates.
- **T09** Add stackable presets, custom amounts, undo, backdating and confirmation.

## How to verify completion

Start with ₱200. Tap ₱100 three times and ₱50 twice. Double-tap Confirm and restart offline. The jar should show ₱600 with exactly one ₱400 contribution.

[Requirements](../../../docs/superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../../docs/superpowers/plans/2026-12-16-hulog-implementation.md)
