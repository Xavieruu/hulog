# Hulog development toolchain

- Node.js 24.19.0 and pnpm 10.34.10
- Turbo 2.11.15 and TypeScript 6.0.3
- Flutter 3.44.7 stable with Dart 3.12.2
- Temurin JDK 21.0.10+7
- Android compile and target SDK 36, minimum SDK 29

Run pnpm install --frozen-lockfile from the root and flutter pub get
from apps/mobile. Commit both lockfiles on dependency changes.
