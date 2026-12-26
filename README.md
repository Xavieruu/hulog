# Hulog

*Small contributions. Shared dreams.*

Hulog is a personal and shared savings tracker for Philippine pesos. Record money you set aside, see who contributed and follow progress toward a goal. Hulog does not hold or transfer money.

## Try Hulog on Android

**[Download Hulog 0.1.1 for Android](https://github.com/Xavieruu/hulog/releases/download/phase-6-android-2/Hulog-0.1.1.apk)** · Android 10 or newer · 193 MB · [Release notes](https://github.com/Xavieruu/hulog/releases/tag/phase-6-android-2)

**Already using Hulog?** Open the APK and choose **Update**. Keep the existing app installed. Uninstalling Hulog or clearing its data deletes your offline records.

1. Open the download link on your phone. Tap the APK in Downloads. If Android asks, allow installation from your browser for this update.
2. On Home, tap **Save to** and choose any active jar. Tap **Maghulog** and pick an amount.
3. Check the jar name above **Confirm**. You can change jars without losing the amount you entered.

Use the gear on a jar to change your default jar, edit its target or archive it. [Preview the new screens](docs/phases/phase-6/README.md#personal-jars).

This debug build is for testing with sample data. Personal jars stay on this device. Sign-in, sync and shared spaces are disabled in this APK.

**Current development** · [Phase 8 verification](docs/phases/phase-8/README.md) is underway. Private beta remains blocked pending signed device evidence and [Phase 7 follow-up](docs/phases/phase-7/README.md#before-private-beta). The download above is the [Phase 6 build](docs/phases/phase-6/README.md).

## Roadmap

| Milestone | Focus | Tasks | Status |
| --- | --- | --- | --- |
| [Phase 0](docs/phases/phase-0/README.md) | Interoperability | 1–3 | Host prototype verified |
| [Phase 1](docs/phases/phase-1/README.md) | Design system and navigation | 4–5 | Design review |
| [Phase 2](docs/phases/phase-2/README.md) | Offline personal savings | 6–9 | Offline flow verified locally |
| [Phase 3](docs/phases/phase-3/README.md) | Accounts and encrypted sync | 10–15 | Local interoperability verified |
| [Phase 4](docs/phases/phase-4/README.md) | Shared spaces | 16–18 | Locally verified |
| [Phase 5](docs/phases/phase-5/README.md) | Withdrawals and corrections | 19–21 | Reviewed with offline withdrawals |
| [Phase 6](docs/phases/phase-6/README.md) | Dashboards and reports | 22–24 | Locally verified |
| [Phase 7](docs/phases/phase-7/README.md) | Data lifecycle and notifications | 25–30 | In progress · local checks passed |
| [Phase 8](docs/phases/phase-8/README.md) | Private beta verification | 31–32 | In progress · beta blocked |
| [Release 1.1](docs/phases/v1-1/README.md) | Advanced reporting | 33–35 | Planned |
| [Release 1.2](docs/phases/v1-2/README.md) | Savings insights and motion | 36 | Planned |
| [Public readiness](docs/phases/public-readiness/README.md) | Production approval | 37 | Planned |

## Architecture

Flutter and Dart power the Android client. React and Next.js are the web stack. The two clients share wire formats and test vectors. The Fastify API and Supabase services coordinate accounts, permissions and encrypted records.

## Project references

- [Beta runbook](docs/runbook.md) covers staging, device checks, release evidence and rollback.
- [Product requirements and design](docs/superpowers/specs/2026-12-16-hulog-design.md) covers savings rules, privacy and the interface.
- [Implementation plan](docs/superpowers/plans/2026-12-16-hulog-implementation.md) defines the architecture, task order and release checks.

## Development workflow

Work directly on `main`. Test, commit and push each feature separately so it can be reviewed or reverted on its own. Reserve branches for experiments.

## Updating a milestone

When a phase ships, update its README and the roadmap in the same change. Link the reviewed commit, record the commands and results, and state what remains unverified. Keep the guide useful to someone joining the project after the phase ends.
