# Phase 1 · Design system and navigation

[Roadmap](../../../README.md) · Previous [Phase 0](../phase-0/README.md) · Next [Phase 2](../phase-2/README.md)

**Design review requested** · The Flutter and React previews show how to open a jar and record a practice contribution. They use sample data in debug or development builds. No authentication, payments or account records are involved.

## Review the flow

1. Select **Get started** on Welcome. Home shows ₱24,500 across two jars.
2. Select **Emergency fund**. Its starting balance is ₱16,500.
3. Select **Maghulog**, tap **₱500** and confirm. The jar should show ₱17,000. Back on Home, the total should read ₱25,000.
4. Hide the amounts with the eye control. Open **Me** to switch between system, light and dark appearances.
5. Reload to reset the sample contributions. The theme and amount visibility preference stay on this device.

## Web preview

[Welcome](welcome.png) · [Desktop Home](desktop.png) · [320 px Home](compact.png) · [Dark mode](dark.png)

![Hulog desktop Home with a personal balance, two pinned jars and recent activity](desktop.png)

| Home | Jar | Maghulog |
| --- | --- | --- |
| ![Personal savings on a phone](phone.png) | ![Emergency fund with contribution history](jar.png) | ![Amount picker on a 320 px phone](deposit.png) |

These images show the responsive React preview. Flutter has separate widget tests. Review the layout, labels and contribution flow before expanding the screens.

## Run locally

Use the [Phase 0 prerequisites](../phase-0/README.md) at [the Phase 1 checkpoint](https://github.com/Xavieruu/hulog/tree/ed6e08298b317432b126e4750e5feafe851b26ae). From the repository root, run the following commands.

```powershell
pnpm install --frozen-lockfile
pnpm --filter @hulog/web exec next dev -H 127.0.0.1 -p 3198
```

Open [Welcome](http://127.0.0.1:3198/) or [Home](http://127.0.0.1:3198/home). Direct preview links include `/jar/emergency` and `/jar/travel`. Use the in-app back arrow. This prototype changes views in memory, so browser or Android Back may exit the preview.

For Flutter, connect an Android test device or start an emulator. In a separate terminal run the following from the root.

```powershell
cd apps/mobile
flutter pub get --enforce-lockfile
flutter run --debug
```

Use `flutter build apk --debug` to build without a connected device. The release build intentionally blocks access to preview data.

## T04 · Verification

[Reviewed prototype](https://github.com/Xavieruu/hulog/commit/f5d37194266e4afb1186647cbe10d82f2130edf1) · 30 Vitest and 13 Flutter tests passed. TypeScript, Flutter analysis, the production web build and Android debug build passed locally.

Chrome checks covered 320 px, 390 px and desktop widths, light and dark appearance, focus return after Escape, and a 200% root font size. Automated axe checks reported no violations in nine sampled states. Manual screen reader and physical Android checks remain open.

The shared source for colors and sizes is [tokens.json](../../../contracts/tokens.json). After changing it run `node tooling/tokens.mjs` and check both clients. CSS media queries still need manual review if the breakpoints change.

## T05 · Continuous checks

From the repository root in PowerShell 7 run `./tooling/check.ps1 -Build`. Set `HULOG_SODIUM` as described in [Phase 0](../phase-0/README.md) for Windows tests. Omit `-Build` to skip the build step.

The [GitHub workflow](../../../.github/workflows/check.yml) runs on pushes and pull requests. Windows and Linux run the core checks. Linux also scans Git history and builds the Android debug APK and web app. The API check compiles and starts Fastify in memory until the backend has an entry point.

**Local results** · 31 Vitest and 13 Flutter tests passed. The pipeline test deliberately generates a TypeScript error and verifies that the check succeeds only after correction. Type checking, linting, Dart analysis, package audit, secret scan and local builds passed. Prettier currently checks the pipeline files. Git checks source whitespace and Dart checks formatting in lib and test.

[View current main checks](https://github.com/Xavieruu/hulog/actions?query=branch%3Amain). Design approval is still required before Phase 2.

[Requirements](../../superpowers/specs/2026-12-16-hulog-design.md) · [Implementation plan](../../superpowers/plans/2026-12-16-hulog-implementation.md)
