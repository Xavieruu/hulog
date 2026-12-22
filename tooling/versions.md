# Hulog development toolchain

- Node.js 24.19.0 and pnpm 10.34.10
- Turbo 2.11.15 and TypeScript 6.0.3
- Flutter 3.50.4 stable with Dart 3.14.4
- JDK 21, Gradle 9.3.1, Android Gradle Plugin 9.1.1 and Kotlin 2.4.10
- Android compile and target SDK 36, minimum SDK 29

Run pnpm install --frozen-lockfile from the root and flutter pub get
from apps/mobile. Commit both lockfiles on dependency changes.

## T01 scaffold inventory on 2026-12-16

- The root runs Vitest 4.1.12 and strict TypeScript. Ajv 8.20.0 validates the event schema. Playwright specs are outside the Vitest include pattern.
- apps/web pins Next 16.5.2 and React/React DOM 19.3.1 through the lockfile. apps/api resolves Fastify 5.12.10. Both depend on packages/core. These three packages contain manifests only.
- apps/mobile contains a blank Flutter entry point, Dart models and an Android host using Gradle 9.1.0, Android Gradle Plugin 9.0.1 and Kotlin 2.3.20. The generated release configuration uses debug signing and is unsuitable for distribution.
- Type checks, canonical tests and Flutter analysis passed. No APK, running web app, API server or browser compatibility checks were attempted at T01.

## Host observations

Flutter doctor on Windows 10 Pro 22H2 detected Android SDK 36.1.0 and emulator 36.3.10.0. Android command-line tools were missing and SDK license status was unknown. No Android device was connected. The Windows desktop C++ workload was incomplete. Network checks passed.

Doctor reported Chrome 158.0.8127.36 and Edge 159.0.4402.55. Installed executable metadata reported Chrome 159.0.8154.58 and the same Edge version. Firefox, Safari and previous major browser versions remain unverified.

Direct external npm package manifests declared MIT except TypeScript (Apache-2.0). The private core package has no license field. Transitive dependencies and Flutter licenses have not been audited.

## T01 lockfile SHA-256 (LF)

- pnpm-lock.yaml `940FBCEC5149CF28D8FC57FEE4C22FEA28658F667C20FAC6B59656EA97B816A7`
- apps/mobile/pubspec.lock `57695CA2AA9DD934621CE6601EEB9DD85208B9B25CF8F7D42D9DE7791BE284B6`

## Tracked Flutter scaffold files

Clean Linux and Windows CI runs are deferred to T05. T01 has no CI configuration and was checked locally on Windows.

Output of `git ls-files apps/mobile` at T01

```text
apps/mobile/.gitignore
apps/mobile/.metadata
apps/mobile/README.md
apps/mobile/analysis_options.yaml
apps/mobile/android/.gitignore
apps/mobile/android/app/build.gradle.kts
apps/mobile/android/app/src/debug/AndroidManifest.xml
apps/mobile/android/app/src/main/AndroidManifest.xml
apps/mobile/android/app/src/main/kotlin/app/hulog/hulog/MainActivity.kt
apps/mobile/android/app/src/main/res/drawable-v21/launch_background.xml
apps/mobile/android/app/src/main/res/drawable/launch_background.xml
apps/mobile/android/app/src/main/res/mipmap-hdpi/ic_launcher.png
apps/mobile/android/app/src/main/res/mipmap-mdpi/ic_launcher.png
apps/mobile/android/app/src/main/res/mipmap-xhdpi/ic_launcher.png
apps/mobile/android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png
apps/mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
apps/mobile/android/app/src/main/res/values-night/styles.xml
apps/mobile/android/app/src/main/res/values/styles.xml
apps/mobile/android/app/src/profile/AndroidManifest.xml
apps/mobile/android/build.gradle.kts
apps/mobile/android/gradle.properties
apps/mobile/android/gradle/wrapper/gradle-wrapper.properties
apps/mobile/android/settings.gradle.kts
apps/mobile/lib/main.dart
apps/mobile/lib/models.dart
apps/mobile/pubspec.lock
apps/mobile/pubspec.yaml
```
