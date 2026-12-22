# Hulog

*Small contributions. Shared dreams.*

Hulog is a personal and shared savings tracker for Philippine pesos. Record money you set aside, see who contributed and follow progress toward a goal. Hulog does not hold or transfer money.

## Try Hulog on Android

**[Download Hulog 0.1.1 for Android](https://github.com/Xavieruu/hulog/releases/download/phase-6-android-2/Hulog-0.1.1.apk)** · Android 10 or newer · 193 MB · [Release notes](https://github.com/Xavieruu/hulog/releases/tag/phase-6-android-2)

**Already using Hulog?** Open the APK and choose **Update**. Keep the existing app installed. Uninstalling Hulog or clearing its data deletes your offline records.

1. Open the download link on your phone. Tap the APK in Downloads. If Android asks, allow installation from your browser for this update.
2. On Home, tap **Save to** and choose any active jar. Tap **Maghulog** and pick an amount.
3. Check the jar name above **Confirm**. You can change jars without losing the amount you entered.

Use the gear on a jar to change your default jar, edit its target or archive it. [Preview the new screens](https://github.com/Xavieruu/hulog/blob/phase-6/docs/phases/phase-6/README.md#personal-jars).

This debug build is for testing with sample data. Personal jars stay on this device. Sign-in, sync and shared spaces are disabled in this APK.

See the [Phase 6 source and current roadmap](https://github.com/Xavieruu/hulog/tree/phase-6) for dashboards, reports and verification results.

**Source on this branch** · [Phase 0](docs/phases/phase-0/README.md) passed 25 TypeScript and 9 Flutter host tests. The [prototype source](https://github.com/Xavieruu/hulog/tree/phase-0) is on `phase-0`. The user interface starts in Phase 1.

## Roadmap at Phase 0

| Milestone | Focus | Tasks | Status |
| --- | --- | --- | --- |
| [Phase 0](docs/phases/phase-0/README.md) | Interoperability | 1–3 | Host prototype verified |
| [Phase 1](docs/phases/phase-1/README.md) | Design system and navigation | 4–5 | Next |
| [Phase 2](docs/phases/phase-2/README.md) | Offline personal savings | 6–9 | Planned |
| [Phase 3](docs/phases/phase-3/README.md) | Accounts and encrypted sync | 10–15 | Planned |
| [Phase 4](docs/phases/phase-4/README.md) | Shared spaces | 16–18 | Planned |
| [Phase 5](docs/phases/phase-5/README.md) | Withdrawals and corrections | 19–21 | Planned |
| [Phase 6](docs/phases/phase-6/README.md) | Dashboards and reports | 22–24 | Planned |
| [Phase 7](docs/phases/phase-7/README.md) | Data lifecycle and notifications | 25–30 | Planned |
| [Phase 8](docs/phases/phase-8/README.md) | Private beta verification | 31–32 | Planned |
| [Release 1.1](docs/phases/v1-1/README.md) | Advanced reporting | 33–35 | Planned |
| [Release 1.2](docs/phases/v1-2/README.md) | Savings insights and motion | 36 | Planned |
| [Public readiness](docs/phases/public-readiness/README.md) | Production approval | 37 | Planned |

## Architecture

Flutter and Dart power the Android client. React and Next.js are the web stack. The two clients share wire formats and test vectors. The planned Fastify API and Supabase services will coordinate accounts, permissions and encrypted records.

## Project references

- [Product requirements and design](docs/superpowers/specs/2026-12-16-hulog-design.md) covers savings rules, privacy and the interface.
- [Implementation plan](docs/superpowers/plans/2026-12-16-hulog-implementation.md) defines the architecture, task order and release checks.

## Updating a milestone

When a phase ships, update its README and the roadmap in the same change. Link the reviewed commit, record the commands and results, and state what remains unverified. Keep the guide useful to someone joining the project after the phase ends.
