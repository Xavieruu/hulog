# Hulog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a private Android and web savings tracker where a ₱500 entry survives offline restart and reaches authorized collaborators exactly once.

**Architecture:** Flutter and React read local encrypted stores and replay signed events through equivalent Dart and TypeScript reducers. A Fastify modular monolith coordinates identities, access, ordered ciphertext and notifications on Supabase. Shared contracts and fixture results keep the two clients interoperable.

**Tech Stack:** Flutter/Dart, Drift, React/Next.js, TypeScript, Fastify, PostgreSQL, Supabase Auth/Realtime/Storage, IndexedDB, pnpm and Turborepo.

**Spec:** [docs/superpowers/specs/2026-12-16-hulog-design.md](../specs/2026-12-16-hulog-design.md)

## Global Constraints

- Hulog tracks money manually in PHP. No money movement or transfers between jars.
- Android 10+ and responsive web from 320px first. Target current and previous major Chrome, Edge, Firefox and Safari. Native iOS later.
- English UI with Filipino terms “Maghulog” and “Ipon Jar”. Default to Asia/Manila and Monday–Sunday. Store instants in UTC.
- Accept ₱0.01 through ₱999,999,999.99 inclusive. Integer centavos only. No negative balances.
- Maximum 20 active members per space. Joining requires approval. Every approved member sees the entire space history.
- Local-first reads. End-to-end encryption for financial content. No server-side recovery secret, plaintext analytics or financial push payloads.
- Flutter with Dart for mobile. React with Next.js for web. Strict TypeScript for web and API. Private monorepo with pnpm, Turborepo and Flutter tooling. Verify package compatibility and pin the lockfile before feature work.
- Target WCAG 2.2 AA. Respect reduced motion, scaling, keyboard use and screen readers.
- Target ₱0/month in development and private testing. Require explicit approval for spending, production deployment and destructive database changes.
- Planning only until the user approves implementation. Present core prototypes before extensive UI work and demonstrate each milestone.

## Review Focus

- A retry after the server committed but the phone lost its response must return the same sequence number (T14).
- A member removed during offline capture retains only a rejected draft for private export after reconnect (T17).
- A backdated correction that makes an intermediate balance negative must fail even if today's total is positive (T20).
- A deposit at 16:00 UTC on December 31 belongs to January 1 in Manila on both platforms (T22).
- A stale encrypted backup must never resurrect deleted jars or revoked grants (T26).

---

## Decisions to review before coding

**Status** Documentation only. All implementation checkboxes are open. Each phase is a separately testable work package within this plan. Demonstrate its exit condition before moving on. Proposed parameters below implement gaps in the interview and can change at plan review.

1. Use React through [Next.js App Router](https://nextjs.org/docs/app). The server delivers a public shell. Decryption and private UI run on the client. Use Tailwind, shadcn/ui, Lucide, Inter, Motion, Recharts, React Hook Form, Zod and Zustand for transient UI only. No plaintext in server rendering, URLs or persisted state middleware.
2. Use Flutter Material 3 with custom tokens, Riverpod controllers, go_router, native Flutter forms and animations, fl_chart and matching outline icons. Drift over encrypted SQLite. Dart owns all mobile code. Flutter builds use pub and Gradle directly. Node tasks run via pnpm/Turbo. No shared JavaScript runtime on Android.
3. Proposed warnings for ≥₱100,000 or same jar, contributor and amount within 60 seconds. Cap each running or reported sum at 9,007,199,254,740,991 centavos for exact cross-client conversion. Use arbitrary precision intermediates. Fail loudly before overflow. Custom splits sum to 10,000 basis points. Allocate remainder by largest fractional share then stable member ID. Round displayed averages half up. Round suggested installments up and trim last installment.
4. Shared reports follow one space calendar. Periods are half-open local intervals converted to UTC. Use elapsed calendar days for comparisons, cap at prior period end. Effective time then accepted sequence breaks ties. Backdated entries before opening require moving the opening date explicitly or rejection. No carrying approval over to changed amounts. A correction touching an approved withdrawal requires fresh approval.
5. Propose 14-day succession delay after designated successor requests transfer, with owner notification, cancellation and fresh authentication. Freeze new succession during disputes. Ownership confers no decryption ability by itself. If no authorized key holder remains, history is unrecoverable. Owner reset must first offer transfer or successor recovery.
6. Daily server snapshots copy encrypted streams, signed checkpoints and wrapped keys only. Offline unsent changes cannot be backed up remotely. No background-device guarantee. For reliable automatic snapshots require a scheduled backend job and verified storage budget.

## Ownership and file map

Paths are relative to G:\VS Code\hulog. T01 starts from the two planning documents in an otherwise empty repository. Each task lists its feature files. Test fixtures contain synthetic data only.

| Path | Responsibility |
|---|---|
| contracts/ | OpenAPI, JSON Schemas, token definitions and cross-runtime fixtures |
| packages/core/src/ | TypeScript deterministic ledger, reporting, crypto and sync adapters |
| apps/mobile/lib/ | Flutter controllers, routes, Dart parity modules and secure adapters |
| apps/web/src/ | Next layout, client screens, encrypted browser store and service worker |
| apps/api/src/ | Fastify feature plugins, authentication, policies, scheduling and notifications |
| infrastructure/ | Ordered SQL migrations, storage policies and environment manifests |
| tests/ and tooling/ | Integration, browser, device and performance runners |
| docs/ | Protocol decisions, user help, operations, evidence and approvals |

## Data and protocol contracts

### PostgreSQL

Migrations in T10 onward. UUID primary keys unless composite shown. Required by default, ? nullable, timestamps timestamptz. FK suffixes user, space, device, member and event target their matching table. Scope child references with composite (space,id) to prevent cross-space substitution. Use restricted schema, deny direct writes, scoped service roles and row-level policies for exposed tables. Use restrictive deletes and explicit purge jobs.

| Relation | Keys, columns and invariants |
|---|---|
| accounts | id references auth.users, recovery_box bytea, root_public bytea, version int, status, deleted_at? |
| devices | id, user, signing_public, box_public, certificate, last_seen, revoked_at?, encrypted_push_token?. Index user + revoked_at. Retain public signing evidence after revocation |
| spaces | id, kind personal/shared, head bigint, epoch int, policy_version, owner_member, trashed_at?, purge_at?. One personal per account via unique owner link. Defer owner FK until membership exists |
| memberships | id, space, user?, role, color_slot 0..19, state, joined_seq, left_seq?. Unique active space/user and space/color, one active owner. Lock space for transitions and count. Former IDs stable |
| invitations | id, space, creator, code_hmac unique, expires_at, consumed_at?, revoked_at?. Index expiry |
| join_requests | id, invitation unique, user, state, decided_by?, created_at. One pending per user/space |
| grants | (space,epoch,member,key_version), sealed_key, sender_device, signature. Never store unwrapped keys |
| transfers_of_ownership | id, space, nominee, kind, starts_at, eligible_at, state, accepted_at?. One active proposal per kind |
| events | (space,seq), event unique, device, actor_member, epoch, policy_version, base_head, nonce, ciphertext, signature, digest, received_at. Unique space/epoch/nonce. Immutable. Cursor index space/seq |
| policy_events | (space,seq), signed_action, policy_version, effective_role, member, device. Share sequence allocator with events. Persist role and grant history for replay |
| receipts | (device,request_id), request_digest, space, seq, response_code. Durable uniqueness of event IDs survives retry cleanup |
| notifications | id, user, opaque_pointer, class, created_at, read_at?. Index user/created_at. No amount or note |
| snapshots | id, space, head, epoch, object_key unique, digest, created_at, expires_at. Unique space/head/day via UTC date bucket |
| tombstones | (scope,opaque_id), deletion_seq, deleted_at, purge_after. Enforce against imports and old snapshots |
| feedback | id, category, encrypted_message, opt_in_contact?, created_at. No joins to financial streams |

### Decrypted client model

Keep these projections inside the protected local store. Server never receives plaintext jar or transaction tables. Android uses encrypted relational tables. Browser uses opaque keys and separately encrypted values, in-memory search indexes and an authenticated checkpoint. Persist drafts and outbox in the same transaction.

| Entity | Fields and relationships |
|---|---|
| SpaceView | id, label, zone, weekStart, memberWithdrawal, epoch, appliedSeq |
| Jar | id, spaceId, name, icon, currency=PHP, targetMinor?, deadlineLocal?, approvalMode, state, openingAt, split?, revision |
| Entry | id, jarId, type opening/deposit/withdrawal, amountMinor, contributorId?, recorderId, effectiveAt, recordedAt, note?, reference?, denominations?, status, revision |
| Revision | eventId, entryId, previousRevision, actorId, reason, patch, recordedAt. Retain originals |
| Approval | id, entryId, revision, requesterId, decisionBy?, state, decidedAt? |
| Activity | eventId, spaceId, actorId, subjectId, action, recordedAt, seq |
| Outbox | eventId, spaceId, basis, sealedDraft, attempts, nextAttempt, state, rejection?. Index state/nextAttempt |
| Schedule | id, jarId, userId, localRule, zone, nextInstant, snoozeUntil?, enabled |
| Preferences | userId, pinnedOrder, defaultJar?, lastPeriod, presets, theme, privacy, muteRules, notificationFlags |
| Dispute | id, entryId, authorId, reason, resolution?, state, resolver? |

Index entries by jar/effectiveAt/id and contributor/effectiveAt, revisions by entry/revision. Unique opening per jar. No zero opening event. Separate signed event variants JarCreated, JarChanged, Posted, Requested, Approved, Declined, Cancelled, Corrected, Voided, Restored, Flagged and Resolved. Corrections replace effective values for financial reports and append audit rows. Replay from earliest changed effective time. Net = deposits − posted withdrawals. Opening excluded from net. Never add a pending optimistic row twice.

### Wire contract and replay

Use UTF-8 JSON, lowercase UUID strings, decimal integer strings for centavos and sequence numbers, UTC millisecond ISO instants and unpadded base64url bytes. Reject noncanonical integers, duplicate keys, invalid UTF-8 and unknown versions before applying. Sign a fixed ordered array of version, space, event, device, actor, epoch, policyVersion, baseHead, nonce and ciphertext. Bind the same header through baseHead as authenticated data. Publish exact byte fixtures before building clients.

Candidate suite v1 for review uses random 32-byte space keys, XChaCha20-Poly1305 with unique random 24-byte nonces, Ed25519 device signatures, signed sealed boxes for member key delivery and independent key purposes. Use reviewed libsodium bindings. Verify keys and certificate fingerprints via trusted device or QR before approving grants. Recovery secret is random 256-bit material with checksum and saved offline. It wraps account key material locally. Never derive keys from email, OTP or a short PIN. New device creates its own signing key. Existing device or recovery unlock must certify it. Keep root identity and box keys separate. Never copy private device signing keys in backups.

Revoke device sessions, invalidate certificates for future events, rotate compromised member wrapping keys and affected space epochs. On leave block writes until remaining authorized client publishes fresh grants. Admit new members only with approved historical grants. Decrypt history under its original epoch. Do not give removed devices new keys. Cache last signed head and compare peer checkpoints to detect rollback where possible. A malicious web origin, compromised device or authorized reader can expose plaintext. Server metadata includes IDs, membership, timing, sizes, sequence, delivery and role changes. No claim to hide these or prevent all server forks.

1. Client stores provisional encrypted change and outbox atomically. Guest has no network queue. Serialize sends per space. Retry transient errors with full jitter from 1 s to 5 min, honor Retry-After and provide manual retry.
2. Authenticate and authorize before returning any receipt. Lock space row, check request digest and event uniqueness before stale-head checks. Identical retry returns original receipt. Different payload with same ID fails. Validate role, epoch, signature, bounds and base head. Allocate one sequence per accepted event or policy transition. Commit receipt and event together.
3. Realtime transmits only a private cursor hint. Fetch ordered pages after durable cursor on reconnect, focus, hint or detected gap. Verify, decrypt, enforce historical authorization and replay. Checkpoint atomically. No client trusts a claimed action until decoded. Quarantine invalid signed content deterministically without altering money. Preserve reason and advance past invalid known events. Pause on missing keys, gaps or unsupported versions.
4. On stale head, pull and recompute. Re-sign safe independent deposits with fresh nonce only after confirming no prior acceptance. Surface conflicting revisions with both attempts. Revalidate approvals and all affected running balances. Removed members receive no new data. Put rejected drafts under a personal key. An offline personal withdrawal losing a race becomes a rejected draft.

## HTTP and authentication

Supabase Auth via client SDK for Google OAuth with PKCE, email signInWithOtp and verifyOtp, refresh and sign-out. Allowlist exact web and mobile callbacks per environment. Store sessions separately from decryption keys. Fastify verifies bearer token signature, issuer, audience, expiry, active account and device proof. Bind fresh challenges to method, path, body digest and unique request ID. Reject replay. Bootstrap routes accept verified identity before trusted device enrollment, with no space data. Require fresh reauthentication within five minutes for destructive and succession operations. No elevated secrets in apps.

Paths below start with /v1. Body fields in parentheses. Arrays use {items,nextCursor}, page default 50 max 200. Mutation success 201 for creation, 200 for decision or receipt, 204 for empty result. Require Idempotency-Key on mutations. O = owner, A = admin, W = non-viewer writer, R = active reader, U = authenticated self. Enforce the spec role table again in clients for encrypted actions.

| Method and route | Input → response and access |
|---|---|
| POST /accounts/bootstrap, GET /accounts/me | U (rootPublic,recoveryBox,certificate) → account or self recovery envelope |
| POST /devices/challenge, POST /devices | U (publicKeys) → challenge, (proof,certificate) → device |
| GET /devices, DELETE /devices/{id} | U → own devices, revoke own device and rotate |
| POST /accounts/reset, DELETE /accounts/me | U fresh (confirmation,ownershipResolution) → reset or deletion receipt |
| GET /spaces, POST /spaces | U → memberships, (kind,selfGrant,initialEvent) → space and owner |
| GET /spaces/{s}/members, PATCH /spaces/{s}/members/{m} | R → directory, self color or O role change (version,slot?,role?) → membership |
| DELETE /spaces/{s}/members/{m}, POST /spaces/{s}/grants | self leave or permitted O/A removal → rotation needed, authorized key holder (epoch,boxes,signature) → new policy version |
| POST /spaces/{s}/invites, DELETE /invites/{id} | O/A → one-time code or revocation |
| POST /join-requests, GET /spaces/{s}/join-requests | U (code,confirm) → pending request ID, O/A → list |
| POST /join-requests/{id}/decision | O/A (accept,role,grants,verifiedKey) → membership or denial |
| POST /spaces/{s}/ownership | O proposes or cancels, nominee accepts or starts designated succession (action,nominee,version) → state |
| POST /spaces/{s}/lifecycle | O (archive,trash,restore or purge,version,confirmation) → state |
| POST /spaces/{s}/events, GET /spaces/{s}/events?after=0 | W (signed envelope) → {seq,event,receivedAt}, R → ciphertext and policy pages with head |
| GET /spaces/{s}/grants | R → own sealed grants and signing directory only |
| GET /notifications, PATCH /notifications, PUT /devices/{id}/push | U → inbox, (ids or throughCursor) → read state, (token,enabled) → registration |
| POST /spaces/{s}/snapshots, GET /spaces/{s}/snapshots, GET /snapshots/{id} | O/A manual checkpoint, R list and current-authorized encrypted download. Restore locally through validation |
| POST /feedback | U or rate-limited guest (category,sealedMessage,optionalContact) → receipt |

No plaintext financial CRUD or analytics endpoints. Withdrawal, jar, edit, reminder and disputed records use encrypted events or private preferences. Use generic sync notices where server cannot distinguish encrypted actions. Route clients by locally decoded subject. Check access before opening a deep link.

Error body {code,requestId,retryable,currentHead?}. 400 invalid input, 401 refresh once then login, 403 revoked or denied, 404 opaque missing or invalid invite, 409 stale version or reused ID, 410 expired resource for authorized readers, 413 over 64 KiB event, 422 invalid envelope, 429 backoff, 5xx retry. Never echo sensitive payloads. Proposed invite limit five attempts per account and IP per 15 minutes. Expire codes after 24h, HMAC with server-held pepper, normalize uppercase and remove separator. Use URL fragment for link code and remove before telemetry. Redact logs, default retention 14 days. Restrict origins and content security policy. Disable third-party scripts on private views.

## Pages and components

| Web URL and matching Flutter route | Components and states |
|---|---|
| /welcome, /auth, /recover | Welcome, GuestWarning, OtpForm, DeviceApproval, RecoveryCheck, MergePreview |
| /home | BalanceSwitcher, PinnedJars, ActivityList, SyncBadge, AddSheet, empty/create and locked states |
| /spaces, /spaces/:id | SpaceSwitcher, JoinCode, ApprovalQueue, MemberList, InviteSheet, JarList |
| /jars/:id | JarHeader, GoalProgress, Tabs, WithdrawalSheet, ApprovalCard, RevisionDrawer |
| /stats, /history | PeriodPicker, MemberFilter, ReportChart, Calendar, SearchResults, ExportDialog |
| /inbox | Bell, InboxList, PendingRequest, revoked link fallback |
| /me, /settings/:section | Profile, Devices, Preferences, ReminderEditor, BackupRestore, Help, Trash, SignOutGuard |

Use client route guards checking unlocked state and membership, restore focus after dialogs, show one primary action and never show sample money as user data. Generate tokens from contracts/tokens.json into typed client constants. Distinct loading, empty, stale, error, offline, pending, denied and retry states. Test phone, tablet, desktop, keyboard and assistive technology.

## Execution conventions

T01 setup before red: initialize Git in the Hulog root, verify no tracked secrets, pin the tools, install the minimal manifests with Vitest and flutter_test and commit the two reviewed Markdown files with the first task. Include packages/core/package.json, vitest.config.ts and apps/mobile/lib/models.dart. Configure test discovery to exclude Playwright. Record all generated Flutter platform scaffold paths in tooling/versions.md and stage only reviewed nonsecret sources. Configure Android in T07 by editing the generated Gradle file. For later tasks edit the existing routes, dependency manifests, lockfiles, server plugin registry and OpenAPI as required, stage those named changes alongside each feature. Never commit keystores or local environment files.

Each task consumes the preceding committed workspace plus named contracts. Run from repo root. Commit only listed paths after green tests and review generated diffs. In PowerShell run Flutter commands inside apps/mobile with Push-Location and Pop-Location. Use real synthetic test fixtures. Scenario calls below are **test-only** contracts. In each test file define run(caseId) to exercise that task's named interface with the fixture inputs described, returning the asserted JSON array. Tests must invoke production code or mounted UI and never return precomputed expectations. Dart tests use flutter_test, TypeScript uses Vitest. Run mobile and web independently. A missing executable is an environment failure, not a red test.

Types in task signatures use language-neutral notation. Id, Instant and Minor are wire strings. JSON is a JSON value. Async<T> means Dart Future<T> or TS Promise<T>. View is a Flutter Widget or React element. Model names refer to the tables above. Context carries injected clock, active identity, keys, local repository and API. Result<T> is a discriminated success or typed failure. Plugin is a Fastify plugin. Each task's test fixture is private to its test unless listed under contracts. Review each phase's exit evidence with the user.

## 0 · Prove interoperability

### Task 1: Bootstrap contracts

**Files**
- Create `contracts/wire.ts`, `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `pnpm-lock.yaml`, `tsconfig.json`, `apps/mobile/pubspec.yaml`, `apps/mobile/pubspec.lock`, `apps/web/package.json`, `apps/api/package.json`, `contracts/event.schema.json`, `contracts/models.ts`, `tooling/versions.md`, `.gitignore`, `packages/core/package.json`, `vitest.config.ts`, `apps/mobile/lib/models.dart`
- Test `tests/canonical.test.ts`

**Interfaces**
- Consumes Approved spec and toolchain register.
- Produces `decodeEvent(raw:string):Result<Envelope>`

- [ ] **1. Write the failing test** named `canonical`. `expect(await run("canonical")).toEqual(["100","INVALID_INTEGER"])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/canonical.test.ts`. Expect failure for missing `decodeEvent` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Define envelopes, fixtures and global model types. Accept '100', reject '01' and unsafe numeric JSON.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- contracts/wire.ts package.json pnpm-workspace.yaml turbo.json pnpm-lock.yaml tsconfig.json apps/mobile/pubspec.yaml apps/mobile/pubspec.lock apps/web/package.json apps/api/package.json contracts/event.schema.json contracts/models.ts tooling/versions.md .gitignore packages/core/package.json vitest.config.ts apps/mobile/lib/models.dart tests/canonical.test.ts` then `git commit -m "Hulog 1 Bootstrap contracts"`.

### Task 2: Cipher compatibility

**Files**
- Create `packages/core/src/crypto.ts`, `apps/mobile/lib/crypto.dart`, `contracts/crypto.json`, `docs/protocol.md`
- Test `tests/cross_open.test.ts`, `apps/mobile/test/cross_open_test.dart`

**Interfaces**
- Consumes decodeEvent.
- Produces `openEvent(box:Envelope,keys:Keys):Result<Event>`

- [ ] **1. Write the failing test** named `cross_open`. `expect(await run("cross_open")).toEqual(["50000","BAD_TAG","BAD_SIGNATURE"])` Dart `expect(await run("cross_open"), equals(["50000","BAD_TAG","BAD_SIGNATURE"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/cross_open.test.ts` · in apps/mobile run `flutter test test/cross_open_test.dart`. Expect failure for missing `openEvent` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Generate v1 signed test vectors in both directions using fixed test-only nonces. Verify ₱500 plaintext, changed tag with valid test signature, then wrong signer. Require byte parity and unique production nonces. Stop on unsupported binding. Export sealEvent(event:Event,keys:Keys):Envelope as the inverse.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/crypto.ts apps/mobile/lib/crypto.dart contracts/crypto.json docs/protocol.md tests/cross_open.test.ts apps/mobile/test/cross_open_test.dart` then `git commit -m "Hulog 2 Cipher compatibility"`.

### Task 3: Event ordering prototype

**Files**
- Create `packages/core/src/replay.ts`, `apps/mobile/lib/replay.dart`, `contracts/replay.json`
- Test `tests/gap.test.ts`, `apps/mobile/test/gap_test.dart`

**Interfaces**
- Consumes openEvent.
- Produces `replay(events:Envelope[],cursor:Id):Result<SpaceView>`

- [ ] **1. Write the failing test** named `gap`. `expect(await run("gap")).toEqual(["WAIT_FOR_2","50000"])` Dart `expect(await run("gap"), equals(["WAIT_FOR_2","50000"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/gap.test.ts` · in apps/mobile run `flutter test test/gap_test.dart`. Expect failure for missing `replay` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Feed sequence 1,3 then 2 and duplicate 3. Buffer gaps, verify historical device, grant and policy. Include invalid signed amount and unknown version cases. Demonstrate both clients produce same digest.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/replay.ts apps/mobile/lib/replay.dart contracts/replay.json tests/gap.test.ts apps/mobile/test/gap_test.dart` then `git commit -m "Hulog 3 Event ordering prototype"`.

## 1 · Foundation and design approval

### Task 4: Accessible shell

**Files**
- Create `apps/web/src/shell.tsx`, `apps/mobile/lib/shell.dart`, `contracts/tokens.json`, `apps/mobile/lib/main.dart`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/[[...route]]/page.tsx`, `apps/mobile/lib/routes.dart`
- Test `tests/shell.test.tsx`, `apps/mobile/test/shell_test.dart`

**Interfaces**
- Consumes decodeEvent and the UI brief.
- Produces `Shell(ctx:Context):View`

- [ ] **1. Write the failing test** named `shell`. `expect(await run("shell")).toEqual(["Home","Spaces","Stats","Me"])` Dart `expect(await run("shell"), equals(["Home","Spaces","Stats","Me"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/shell.test.tsx` · in apps/mobile run `flutter test test/shell_test.dart`. Expect failure for missing `Shell` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Build approved tokens, system themes, responsive navigation and client guards. Render welcome, Home, jar and Maghulog prototypes with fake data in development only. Demonstrate 320px and desktop, obtain design approval before extensive UI. Provide Context and token generation to both test harnesses.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/shell.tsx apps/mobile/lib/shell.dart contracts/tokens.json apps/mobile/lib/main.dart apps/web/src/app/layout.tsx 'apps/web/src/app/[[...route]]/page.tsx' apps/mobile/lib/routes.dart tests/shell.test.tsx apps/mobile/test/shell_test.dart` then `git commit -m "Hulog 4 Accessible shell"`.

### Task 5: Continuous checks

**Files**
- Create `tooling/check.ts`, `.github/workflows/check.yml`, `tooling/check.ps1`
- Test `tests/pipeline.test.ts`

**Interfaces**
- Consumes Shell and both manifests.
- Produces `check(scope:string):Async<number>`

- [ ] **1. Write the failing test** named `pipeline`. `expect(await run("pipeline")).toEqual([1,0])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/pipeline.test.ts`. Expect failure for missing `check` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Inject type failure then clean fixture. Wire GitHub Actions to lint, format, typecheck, analyze Dart, run both suites, audit dependencies, scan secrets, build web/API/APK. Deny production secrets to pull requests and disable sensitive build caches.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- tooling/check.ts .github/workflows/check.yml tooling/check.ps1 tests/pipeline.test.ts` then `git commit -m "Hulog 5 Continuous checks"`.

## 2 · Offline personal tracker

### Task 6: Amount parsing

**Files**
- Create `packages/core/src/money.ts`, `apps/mobile/lib/money.dart`, `contracts/money.json`
- Test `tests/bounds.test.ts`, `apps/mobile/test/bounds_test.dart`

**Interfaces**
- Consumes decodeEvent and money limits.
- Produces `parseMinor(text:string):Result<Minor>`

- [ ] **1. Write the failing test** named `bounds`. `expect(await run("bounds")).toEqual(["1","99999999999","INVALID","INVALID","INVALID"])` Dart `expect(await run("bounds"), equals(["1","99999999999","INVALID","INVALID","INVALID"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/bounds.test.ts` · in apps/mobile run `flutter test test/bounds_test.dart`. Expect failure for missing `parseMinor` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Use exact decimal parsing for 0.01, 999999999.99, 0, 1.005 and -1. Reject scientific notation and over-limit values. Add formatting, large warning and safe aggregate checks.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/money.ts apps/mobile/lib/money.dart contracts/money.json tests/bounds.test.ts apps/mobile/test/bounds_test.dart` then `git commit -m "Hulog 6 Amount parsing"`.

### Task 7: Encrypted storage

**Files**
- Create `apps/web/src/vault.ts`, `apps/mobile/lib/vault.dart`, `apps/web/public/sw.js`, `apps/web/src/app/manifest.ts`
- Test `tests/restart.test.ts`, `apps/mobile/test/restart_test.dart`

**Interfaces**
- Consumes openEvent and native key providers.
- Produces `commitDraft(ctx:Context,draft:Entry):Async<Result<Id>>`

- [ ] **1. Write the failing test** named `restart`. `expect(await run("restart")).toEqual([1,0,"LOCKED"])` Dart `expect(await run("restart"), equals([1,0,"LOCKED"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/restart.test.ts` · in apps/mobile run `flutter test test/restart_test.dart`. Expect failure for missing `commitDraft` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Open encrypted Drift on Android and encrypted IndexedDB on web. Write one draft, crash a second before commit and reopen. Expect one row, zero orphan writes and wrong-key denial. Verify cipher in binary and fail closed. Protect guest keys locally. Cache only public PWA shell.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/vault.ts apps/mobile/lib/vault.dart apps/web/public/sw.js apps/web/src/app/manifest.ts tests/restart.test.ts apps/mobile/test/restart_test.dart` then `git commit -m "Hulog 7 Encrypted storage"`.

### Task 8: Guest and jars

**Files**
- Create `apps/web/src/welcome.tsx`, `apps/mobile/lib/welcome.dart`
- Test `tests/guest.test.tsx`, `apps/mobile/test/guest_test.dart`

**Interfaces**
- Consumes Shell, commitDraft.
- Produces `Welcome(ctx:Context):View`

- [ ] **1. Write the failing test** named `guest`. `expect(await run("guest")).toEqual(["Personal","PHP",0])` Dart `expect(await run("guest"), equals(["Personal","PHP",0]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/guest.test.tsx` · in apps/mobile run `flutter test test/guest_test.dart`. Expect failure for missing `Welcome` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Mount guest warning and nickname setup, skip template, create open-ended personal jar with no transactions. Test optional goal, deadline, opening date and all templates. Never send guest records to API.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/welcome.tsx apps/mobile/lib/welcome.dart tests/guest.test.tsx apps/mobile/test/guest_test.dart` then `git commit -m "Hulog 8 Guest and jars"`.

### Task 9: Quick entry and balance

**Files**
- Create `apps/web/src/deposit.tsx`, `apps/mobile/lib/deposit.dart`
- Test `tests/stack.test.tsx`, `apps/mobile/test/stack_test.dart`

**Interfaces**
- Consumes Welcome, parseMinor, commitDraft.
- Produces `Deposit(ctx:Context,jar:Jar):View`

- [ ] **1. Write the failing test** named `stack`. `expect(await run("stack")).toEqual(["40000",1,"60000"])` Dart `expect(await run("stack"), equals(["40000",1,"60000"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/stack.test.tsx` · in apps/mobile run `flutter test test/stack_test.dart`. Expect failure for missing `Deposit` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. From ₱200 opening press ₱100 three times and ₱50 twice. Confirm twice rapidly. Persist one ₱400 entry and render ₱600 after restart. Implement undo, reset, custom presets, recent, private notes, reference, backdating, future rejection and optional warning override. Demonstrate offline save.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/deposit.tsx apps/mobile/lib/deposit.dart tests/stack.test.tsx apps/mobile/test/stack_test.dart` then `git commit -m "Hulog 9 Quick entry and balance"`.

## 3 · Accounts and encrypted sync

### Task 10: Database isolation

**Files**
- Create `apps/api/src/schema.ts`, `infrastructure/001_identity.sql`, `infrastructure/002_stream.sql`, `infrastructure/local.toml`, `apps/api/src/server.ts`
- Test `tests/rls.test.ts`

**Interfaces**
- Consumes decodeEvent and local PostgreSQL.
- Produces `registerSchema():Plugin`

- [ ] **1. Write the failing test** named `rls`. `expect(await run("rls")).toEqual([403,403,200])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/rls.test.ts`. Expect failure for missing `registerSchema` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Create core account, space, membership, grant, device, policy and receipt tables with tested keys and restricted policies. Try anonymous and unrelated reads then authorized self. Exercise direct database denial in local Supabase. Expose only readiness via plugin.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/schema.ts infrastructure/001_identity.sql infrastructure/002_stream.sql infrastructure/local.toml apps/api/src/server.ts tests/rls.test.ts` then `git commit -m "Hulog 10 Database isolation"`.

### Task 11: Identity and authorization

**Files**
- Create `apps/api/src/auth.ts`, `contracts/openapi.yaml`, `apps/api/src/policy.ts`
- Test `tests/identity.test.ts`

**Interfaces**
- Consumes registerSchema.
- Produces `registerAuth():Plugin`

- [ ] **1. Write the failing test** named `identity`. `expect(await run("identity")).toEqual([401,401,403,200])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/identity.test.ts`. Expect failure for missing `registerAuth` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Test expired token, wrong issuer, revoked device and valid self. Implement bootstrap, new-device proof, reset guards, session list, reauth and device revocation, checking scoped role and fresh nonce. Bind OpenAPI to route validation.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/auth.ts contracts/openapi.yaml apps/api/src/policy.ts tests/identity.test.ts` then `git commit -m "Hulog 11 Identity and authorization"`.

### Task 12: Device trust and recovery

**Files**
- Create `apps/web/src/recovery.tsx`, `apps/mobile/lib/recovery.dart`, `apps/mobile/lib/device_keys.dart`, `apps/web/src/deviceKeys.ts`
- Test `tests/lost_device.test.tsx`, `apps/mobile/test/lost_device_test.dart`

**Interfaces**
- Consumes registerAuth, openEvent, Shell.
- Produces `Recovery(ctx:Context):View`

- [ ] **1. Write the failing test** named `lost_device`. `expect(await run("lost_device")).toEqual(["LOCKED","RESTORED","BAD_KEY"])` Dart `expect(await run("lost_device"), equals(["LOCKED","RESTORED","BAD_KEY"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/lost_device.test.tsx` · in apps/mobile run `flutter test test/lost_device_test.dart`. Expect failure for missing `Recovery` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Implement Google/OTP callback, checksum key verification, trusted-device certification, recovery, rotation, optional biometrics, retry-limited local PIN gate and auto-lock. OTP alone stays locked. Verify recovery opens prior data and wrong key never resets it. Add separate session storage.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/recovery.tsx apps/mobile/lib/recovery.dart apps/mobile/lib/device_keys.dart apps/web/src/deviceKeys.ts tests/lost_device.test.tsx apps/mobile/test/lost_device_test.dart` then `git commit -m "Hulog 12 Device trust and recovery"`.

### Task 13: Ordered event API

**Files**
- Create `apps/api/src/events.ts`, `infrastructure/003_realtime.sql`
- Test `tests/compare_swap.test.ts`

**Interfaces**
- Consumes registerAuth, replay.
- Produces `registerEvents():Plugin`

- [ ] **1. Write the failing test** named `compare_swap`. `expect(await run("compare_swap")).toEqual([201,409,403])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/compare_swap.test.ts`. Expect failure for missing `registerEvents` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Implement space create/list, events and grant routes. Test two writes with identical head, one winner, stale conflict and viewer denial. Lock membership and space in consistent order, cap bytes, verify signer and enforce immutable receipts. Publish private cursor after commit.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/events.ts infrastructure/003_realtime.sql tests/compare_swap.test.ts` then `git commit -m "Hulog 13 Ordered event API"`.

### Task 14: Reliable delivery

**Files**
- Create `packages/core/src/sync.ts`, `apps/mobile/lib/sync.dart`, `contracts/sync.json`
- Test `tests/lost_ack.test.ts`, `apps/mobile/test/lost_ack_test.dart`

**Interfaces**
- Consumes registerEvents, commitDraft, replay.
- Produces `flush(ctx:Context,space:Id):Async<Result<SpaceView>>`

- [ ] **1. Write the failing test** named `lost_ack`. `expect(await run("lost_ack")).toEqual(["7","7",1])` Dart `expect(await run("lost_ack"), equals(["7","7",1]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/lost_ack.test.ts` · in apps/mobile run `flutter test test/lost_ack_test.dart`. Expect failure for missing `flush` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. From head 6 simulate lost response after commit. Retry same ID and digest, expect identical seq and single posting. Detect changed digest, missing hints, duplicate delivery, clock skew, invalid ciphertext, stale approval and pending restart. Persist cursor with projection.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/sync.ts apps/mobile/lib/sync.dart contracts/sync.json tests/lost_ack.test.ts apps/mobile/test/lost_ack_test.dart` then `git commit -m "Hulog 14 Reliable delivery"`.

### Task 15: Guest migration

**Files**
- Create `apps/web/src/migration.tsx`, `apps/mobile/lib/migration.dart`
- Test `tests/resume_merge.test.tsx`, `apps/mobile/test/resume_merge_test.dart`

**Interfaces**
- Consumes flush, Recovery, Welcome.
- Produces `Migration(ctx:Context):View`

- [ ] **1. Write the failing test** named `resume_merge`. `expect(await run("resume_merge")).toEqual([1,"50000",true])` Dart `expect(await run("resume_merge"), equals([1,"50000",true]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/resume_merge.test.tsx` · in apps/mobile run `flutter test test/resume_merge_test.dart`. Expect failure for missing `Migration` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Show merge preview, stage re-encryption and stable import IDs, interrupt upload and resume. Compare decrypted count, effective dates and total before offering guest retirement. Verify failure leaves original intact. Demonstrate phone to browser recovery.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/migration.tsx apps/mobile/lib/migration.dart tests/resume_merge.test.tsx apps/mobile/test/resume_merge_test.dart` then `git commit -m "Hulog 15 Guest migration"`.

## 4 · Shared spaces

### Task 16: Invitations and roles

**Files**
- Create `apps/api/src/members.ts`, `infrastructure/004_members.sql`
- Test `tests/join_race.test.ts`

**Interfaces**
- Consumes registerAuth, registerEvents.
- Produces `registerMembers():Plugin`

- [ ] **1. Write the failing test** named `join_race`. `expect(await run("join_race")).toEqual([1,20,0])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/join_race.test.ts`. Expect failure for missing `registerMembers` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Create invite, request, approval and member endpoints. Race requests for slot 20. Assert one success, 20 distinct active colors and no pending reader access. Test expired, guessed, revoked and reused code, unauthorized promotions, same-slot race and scoped role matrix.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/members.ts infrastructure/004_members.sql tests/join_race.test.ts` then `git commit -m "Hulog 16 Invitations and roles"`.

### Task 17: Membership key changes

**Files**
- Create `packages/core/src/rotation.ts`, `apps/mobile/lib/rotation.dart`
- Test `tests/removed.test.ts`, `apps/mobile/test/removed_test.dart`

**Interfaces**
- Consumes registerMembers, flush.
- Produces `rotate(ctx:Context,space:Id):Async<Result<Id>>`

- [ ] **1. Write the failing test** named `removed`. `expect(await run("removed")).toEqual(["REJECTED",true,0])` Dart `expect(await run("removed"), equals(["REJECTED",true,0]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/removed.test.ts` · in apps/mobile run `flutter test test/removed_test.dart`. Expect failure for missing `rotate` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Queue offline, remove actor then reconnect. Preserve personal exportable draft and zero new grants. Rotate after revocation, certify replacements, enforce epoch transition and historical access only to approved joiners. Verify former private key fails against new record.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/rotation.ts apps/mobile/lib/rotation.dart tests/removed.test.ts apps/mobile/test/removed_test.dart` then `git commit -m "Hulog 17 Membership key changes"`.

### Task 18: Space management

**Files**
- Create `apps/web/src/spaces.tsx`, `apps/mobile/lib/spaces.dart`
- Test `tests/invite.test.tsx`, `apps/mobile/test/invite_test.dart`

**Interfaces**
- Consumes rotate, registerMembers, Deposit.
- Produces `Spaces(ctx:Context):View`

- [ ] **1. Write the failing test** named `invite`. `expect(await run("invite")).toEqual(["PENDING","FULL_HISTORY","FORMER"])` Dart `expect(await run("invite"), equals(["PENDING","FULL_HISTORY","FORMER"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/invite.test.tsx` · in apps/mobile run `flutter test test/invite_test.dart`. Expect failure for missing `Spaces` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Build code, QR, link, approval warning, fingerprint confirmation, member colors and roles, jar controls, on-behalf picker and credited notification. Verify no history until approved and original totals on departure. Demonstrate two-account collaboration.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/spaces.tsx apps/mobile/lib/spaces.dart tests/invite.test.tsx apps/mobile/test/invite_test.dart` then `git commit -m "Hulog 18 Space management"`.

## 5 · Ledger integrity

### Task 19: Withdrawals

**Files**
- Create `packages/core/src/withdrawal.ts`, `apps/mobile/lib/withdrawal.dart`
- Test `tests/approval.test.ts`, `apps/mobile/test/approval_test.dart`

**Interfaces**
- Consumes replay, flush, parseMinor.
- Produces `decide(ctx:Context,request:Approval):Result<Entry>`

- [ ] **1. Write the failing test** named `approval`. `expect(await run("approval")).toEqual(["SELF_DENIED","STALE","POSTED"])` Dart `expect(await run("approval"), equals(["SELF_DENIED","STALE","POSTED"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/approval.test.ts` · in apps/mobile run `flutter test test/approval_test.dart`. Expect failure for missing `decide` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Implement standard and opt-in modes, minimum two approvers, distinct authorized decision, online balance confirmation, required shared reason, cancellation and rejection. Test stale balance then separate valid approval. Allow offline personal withdrawal.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/withdrawal.ts apps/mobile/lib/withdrawal.dart tests/approval.test.ts apps/mobile/test/approval_test.dart` then `git commit -m "Hulog 19 Withdrawals"`.

### Task 20: Immutable corrections

**Files**
- Create `packages/core/src/ledger.ts`, `apps/mobile/lib/ledger.dart`, `contracts/ledger.json`
- Test `tests/intermediate_negative.test.ts`, `apps/mobile/test/intermediate_negative_test.dart`

**Interfaces**
- Consumes decide, replay.
- Produces `project(events:Event[]):Result<Entry[]>`

- [ ] **1. Write the failing test** named `intermediate_negative`. `expect(await run("intermediate_negative")).toEqual(["NEGATIVE_AT_WITHDRAWAL","100000"])` Dart `expect(await run("intermediate_negative"), equals(["NEGATIVE_AT_WITHDRAWAL","100000"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/intermediate_negative.test.ts` · in apps/mobile run `flutter test test/intermediate_negative_test.dart`. Expect failure for missing `project` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Post ₱1,000, withdraw ₱800, later add ₱500. Reject revising first to ₱500 despite final positive sum. Preserve original. Add authorized void, restore, correction reason, actor, previous revision, delegated credit and simultaneous edit conflict fixtures.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/ledger.ts apps/mobile/lib/ledger.dart contracts/ledger.json tests/intermediate_negative.test.ts apps/mobile/test/intermediate_negative_test.dart` then `git commit -m "Hulog 20 Immutable corrections"`.

### Task 21: History and reconciliation

**Files**
- Create `apps/web/src/history.tsx`, `apps/mobile/lib/history.dart`
- Test `tests/conflict.test.tsx`, `apps/mobile/test/conflict_test.dart`

**Interfaces**
- Consumes project, Spaces.
- Produces `History(ctx:Context,jar:Jar):View`

- [ ] **1. Write the failing test** named `conflict`. `expect(await run("conflict")).toEqual(["ORIGINAL","LOCAL","REMOTE"])` Dart `expect(await run("conflict"), equals(["ORIGINAL","LOCAL","REMOTE"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/conflict.test.tsx` · in apps/mobile run `flutter test test/conflict_test.dart`. Expect failure for missing `History` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Render both conflict candidates and original, require explicit resolution. Add approval queue, denial and offline states, reapproval, separate activity, local search, filters and stable pagination. Cover member correction denial on another's entry.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/history.tsx apps/mobile/lib/history.dart tests/conflict.test.tsx apps/mobile/test/conflict_test.dart` then `git commit -m "Hulog 21 History and reconciliation"`.

## 6 · Essential reporting

### Task 22: Calendar arithmetic

**Files**
- Create `packages/core/src/period.ts`, `apps/mobile/lib/period.dart`, `contracts/period.json`
- Test `tests/manila.test.ts`, `apps/mobile/test/manila_test.dart`

**Interfaces**
- Consumes approved calendar rules.
- Produces `period(at:Instant,zone:string,kind:string):Interval`

- [ ] **1. Write the failing test** named `manila`. `expect(await run("manila")).toEqual(["2027-01-01","2026-12-31"])` Dart `expect(await run("manila"), equals(["2027-01-01","2026-12-31"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/manila.test.ts` · in apps/mobile run `flutter test test/manila_test.dart`. Expect failure for missing `period` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Compare 2026-12-31T16:00:00Z and one millisecond earlier in Asia/Manila. Add Sunday or Monday weeks, DST, leap day, custom, month, year and all-time buckets. Use same timezone data and boundaries.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/period.ts apps/mobile/lib/period.dart contracts/period.json tests/manila.test.ts apps/mobile/test/manila_test.dart` then `git commit -m "Hulog 22 Calendar arithmetic"`.

### Task 23: Report math

**Files**
- Create `packages/core/src/report.ts`, `apps/mobile/lib/report.dart`
- Test `tests/gross.test.ts`, `apps/mobile/test/gross_test.dart`

**Interfaces**
- Consumes period, project.
- Produces `summarize(entries:Entry[],filter:Filter):Report`

- [ ] **1. Write the failing test** named `gross`. `expect(await run("gross")).toEqual(["1000000","300000","700000",60])` Dart `expect(await run("gross"), equals(["1000000","300000","700000",60]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/gross.test.ts` · in apps/mobile run `flutter test test/gross_test.dart`. Expect failure for missing `summarize` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. ₱6,000 and ₱4,000 less ₱3,000 yields gross, out, net and first share. Include empty, former member, zero denominator, all metrics, filtering and opening exclusion. Never represent pooled money as personal.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/report.ts apps/mobile/lib/report.dart tests/gross.test.ts apps/mobile/test/gross_test.dart` then `git commit -m "Hulog 23 Report math"`.

### Task 24: Minimal dashboards

**Files**
- Create `apps/web/src/dashboard.tsx`, `apps/mobile/lib/dashboard.dart`
- Test `tests/home.test.tsx`, `apps/mobile/test/home_test.dart`

**Interfaces**
- Consumes summarize, History, Deposit.
- Produces `Dashboard(ctx:Context):View`

- [ ] **1. Write the failing test** named `home`. `expect(await run("home")).toEqual([3,5,1])` Dart `expect(await run("home"), equals([3,5,1]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/home.test.tsx` · in apps/mobile run `flutter test test/home_test.dart`. Expect failure for missing `Dashboard` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Mount four pins and six activities. Assert three visible pins, five activities, one primary action. Implement Home, jar and Stats, period navigation, bars, balance line, member donut, accessible values, milestone, target edit, reopen, archive and missed dates. Verify preferred jar in three taps.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/dashboard.tsx apps/mobile/lib/dashboard.dart tests/home.test.tsx apps/mobile/test/home_test.dart` then `git commit -m "Hulog 24 Minimal dashboards"`.

## 7 · Data lifecycle and notifications

### Task 25: Ownership and deletion

**Files**
- Create `apps/api/src/lifecycle.ts`, `infrastructure/005_lifecycle.sql`
- Test `tests/succession.test.ts`

**Interfaces**
- Consumes registerMembers, rotate.
- Produces `registerLifecycle():Plugin`

- [ ] **1. Write the failing test** named `succession`. `expect(await run("succession")).toEqual(["BLOCKED","CANCELLED","TRANSFERRED"])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/succession.test.ts`. Expect failure for missing `registerLifecycle` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Require eligible successor, delay, acceptance, cancellation and explicit sole-owner action. Implement archive, trash, restore, 30-day purge, account deletion and anonymization. For hidden jars use opaque deletion markers and compact encrypted snapshots with authorized clients. Test no last-owner deletion.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/lifecycle.ts infrastructure/005_lifecycle.sql tests/succession.test.ts` then `git commit -m "Hulog 25 Ownership and deletion"`.

### Task 26: Validated restore

**Files**
- Create `packages/core/src/restore.ts`, `apps/mobile/lib/restore.dart`
- Test `tests/stale_snapshot.test.ts`, `apps/mobile/test/stale_snapshot_test.dart`

**Interfaces**
- Consumes replay, registerLifecycle.
- Produces `restore(ctx:Context,archive:Bytes):Async<Result<SpaceView>>`

- [ ] **1. Write the failing test** named `stale_snapshot`. `expect(await run("stale_snapshot")).toEqual([0,0,"BAD_DIGEST"])` Dart `expect(await run("stale_snapshot"), equals([0,0,"BAD_DIGEST"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/stale_snapshot.test.ts` · in apps/mobile run `flutter test test/stale_snapshot_test.dart`. Expect failure for missing `restore` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Stage import in isolated database, validate hashes, signatures, account and current grants, apply tombstones, replay suffix and compare totals before atomic swap. Verify zero resurrected jars and grants. Require online check for registered restores. Guest manual backup uses independent recovery key.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/restore.ts apps/mobile/lib/restore.dart tests/stale_snapshot.test.ts apps/mobile/test/stale_snapshot_test.dart` then `git commit -m "Hulog 26 Validated restore"`.

### Task 27: Daily snapshots

**Files**
- Create `apps/api/src/snapshots.ts`, `infrastructure/006_snapshots.sql`, `infrastructure/schedule.yaml`
- Test `tests/retention.test.ts`

**Interfaces**
- Consumes registerLifecycle, restore.
- Produces `registerSnapshots():Plugin`

- [ ] **1. Write the failing test** named `retention`. `expect(await run("retention")).toEqual([30,403])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/retention.test.ts`. Expect failure for missing `registerSnapshots` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Schedule UTC daily immutable encrypted object manifests, signed checkpoint references, retention and retry alert. After 31 daily runs retain 30, reject revoked reader. Deduplicate encrypted chunks with per-space keys and reference counts. Validate surviving manifests before expiry. Add test restore from empty client.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/snapshots.ts infrastructure/006_snapshots.sql infrastructure/schedule.yaml tests/retention.test.ts` then `git commit -m "Hulog 27 Daily snapshots"`.

### Task 28: Private delivery

**Files**
- Create `apps/api/src/notifications.ts`, `infrastructure/007_inbox.sql`
- Test `tests/private_push.test.ts`

**Interfaces**
- Consumes registerAuth, registerEvents.
- Produces `registerNotifications():Plugin`

- [ ] **1. Write the failing test** named `private_push`. `expect(await run("private_push")).toEqual([0,1])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/private_push.test.ts`. Expect failure for missing `registerNotifications` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Implement inbox, device tokens, feedback and delivery queue. Inspect payload for zero financial fields and one deduplicated opaque hint. Support FCM and browser push where permitted. Remove invalid tokens, throttle guests, redact diagnostics and enforce log expiry.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/api/src/notifications.ts infrastructure/007_inbox.sql tests/private_push.test.ts` then `git commit -m "Hulog 28 Private delivery"`.

### Task 29: Reminder rules

**Files**
- Create `packages/core/src/schedule.ts`, `apps/mobile/lib/schedule.dart`
- Test `tests/payday.test.ts`, `apps/mobile/test/payday_test.dart`

**Interfaces**
- Consumes period.
- Produces `nextDates(rule:Schedule,after:Instant):Instant[]`

- [ ] **1. Write the failing test** named `payday`. `expect(await run("payday")).toEqual(["2028-02-15","2028-02-29"])` Dart `expect(await run("payday"), equals(["2028-02-15","2028-02-29"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/payday.test.ts` · in apps/mobile run `flutter test test/payday_test.dart`. Expect failure for missing `nextDates` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Test local February 2028 schedule 15/30, then nonleap February and coincident rules. Cover every spec recurrence, snooze, skip, quiet hours and timezone changes. No balance mutation without confirm.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- packages/core/src/schedule.ts apps/mobile/lib/schedule.dart tests/payday.test.ts apps/mobile/test/payday_test.dart` then `git commit -m "Hulog 29 Reminder rules"`.

### Task 30: Settings and inbox

**Files**
- Create `apps/web/src/settings.tsx`, `apps/mobile/lib/settings.dart`, `contracts/help.en.json`
- Test `tests/signout.test.tsx`, `apps/mobile/test/signout_test.dart`

**Interfaces**
- Consumes nextDates, registerNotifications, registerSnapshots, Recovery.
- Produces `Settings(ctx:Context):View`

- [ ] **1. Write the failing test** named `signout`. `expect(await run("signout")).toEqual(["BLOCKED","EXPORTED","LOCKED"])` Dart `expect(await run("signout"), equals(["BLOCKED","EXPORTED","LOCKED"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/signout.test.tsx` · in apps/mobile run `flutter test test/signout_test.dart`. Expect failure for missing `Settings` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Exercise pending sign-out with personal encrypted export and explicit confirmation, account wipe and unrelated guest retention. Build all six sections, device list, lock, succession, Trash, reset, backup status, restore, sync retry, balance display, reminders, notification defaults, restricted previews, mute, inbox deep links, offline FAQ and opt-in feedback.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/settings.tsx apps/mobile/lib/settings.dart contracts/help.en.json tests/signout.test.tsx apps/mobile/test/signout_test.dart` then `git commit -m "Hulog 30 Settings and inbox"`.

## 8 · Private beta verification

### Task 31: Device journey

**Files**
- Create `tests/journey.ts`, `tests/web.spec.ts`, `apps/mobile/integration_test/journey_test.dart`, `tooling/journey.ps1`
- Test `tests/two_clients.test.ts`

**Interfaces**
- Consumes Settings, Dashboard, flush.
- Produces `journey(env:string):Async<Result<Id>>`

- [ ] **1. Write the failing test** named `two_clients`. `expect(await run("two_clients")).toEqual([1,"50000",403])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/two_clients.test.ts`. Expect failure for missing `journey` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Wire Playwright and Flutter integration_test against synthetic staging. Insert ₱500 offline on Android, restart, sync to React once, authorize third device, revoke it and deny download. Reverse direction. Exercise installable web offline and keyboard navigation. Capture sanitized timings.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- tests/journey.ts tests/web.spec.ts apps/mobile/integration_test/journey_test.dart tooling/journey.ps1 tests/two_clients.test.ts` then `git commit -m "Hulog 31 Device journey"`.

### Task 32: Beta release gate

**Files**
- Create `tooling/release.ts`, `infrastructure/environments.yaml`, `.github/workflows/staging.yml`, `docs/runbook.md`, `README.md`
- Test `tests/beta_gate.test.ts`

**Interfaces**
- Consumes journey, check.
- Produces `evaluate(evidence:JSON):Result<string>`

- [ ] **1. Write the failing test** named `beta_gate`. `expect(await run("beta_gate")).toEqual(["FAIL","PASS"])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/beta_gate.test.ts`. Expect failure for missing `evaluate` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Test missing evidence then passing synthetic evidence. Require signed APK install, encrypted storage, benchmark, privacy and rollback evidence below. Implement environment isolation, runbooks and staging workflow. Demonstrate on actual hardware before beta.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- tooling/release.ts infrastructure/environments.yaml .github/workflows/staging.yml docs/runbook.md README.md tests/beta_gate.test.ts` then `git commit -m "Hulog 32 Beta release gate"`.

## 1.1 · Advanced reports

### Task 33: Advanced reporting

**Files**
- Create `apps/web/src/analytics.tsx`, `apps/mobile/lib/analytics.dart`
- Test `tests/comparison.test.tsx`, `apps/mobile/test/comparison_test.dart`

**Interfaces**
- Consumes Dashboard, summarize.
- Produces `Analytics(ctx:Context):View`

- [ ] **1. Write the failing test** named `comparison`. `expect(await run("comparison")).toEqual(["41.67",null,75])` Dart `expect(await run("comparison"), equals(["41.67",null,75]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/comparison.test.tsx` · in apps/mobile run `flutter test test/comparison_test.dart`. Expect failure for missing `Analytics` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Test ₱8,500 versus ₱6,000, zero prior, three of four scheduled. Add partial comparisons, interactive calendar, stacked bars, date details, accessible tables, pin ordering and personal period memory.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/analytics.tsx apps/mobile/lib/analytics.dart tests/comparison.test.tsx apps/mobile/test/comparison_test.dart` then `git commit -m "Hulog 33 Advanced reporting"`.

### Task 34: Readable exports

**Files**
- Create `apps/web/src/exports.tsx`, `apps/mobile/lib/exports.dart`
- Test `tests/member_scope.test.tsx`, `apps/mobile/test/member_scope_test.dart`

**Interfaces**
- Consumes Analytics, project.
- Produces `Exports(ctx:Context):View`

- [ ] **1. Write the failing test** named `member_scope`. `expect(await run("member_scope")).toEqual([1,0])` Dart `expect(await run("member_scope"), equals([1,0]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/member_scope.test.tsx` · in apps/mobile run `flutter test test/member_scope_test.dart`. Expect failure for missing `Exports` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Member exports one own contribution and zero other people's records. Verify both CSV and PDF content, spreadsheet formula escaping, UTF-8 ₱, plaintext warning, temporary file removal and viewer denial. Owner and admin full scope.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/exports.tsx apps/mobile/lib/exports.dart tests/member_scope.test.tsx apps/mobile/test/member_scope_test.dart` then `git commit -m "Hulog 34 Readable exports"`.

### Task 35: Arrangements and disputes

**Files**
- Create `apps/web/src/disputes.tsx`, `apps/mobile/lib/disputes.dart`
- Test `tests/flag.test.tsx`, `apps/mobile/test/flag_test.dart`

**Interfaces**
- Consumes History, registerNotifications.
- Produces `Disputes(ctx:Context):View`

- [ ] **1. Write the failing test** named `flag`. `expect(await run("flag")).toEqual(["DISPUTED","50000","RESOLVED"])` Dart `expect(await run("flag"), equals(["DISPUTED","50000","RESOLVED"]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/flag.test.tsx` · in apps/mobile run `flutter test test/flag_test.dart`. Expect failure for missing `Disputes` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Preserve disputed ₱500 balance until recorded outcome. Test authorized flag, reason, resolution and notifications. Add flexible, equal and custom targets, exact cent conservation and no obligation.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/disputes.tsx apps/mobile/lib/disputes.dart tests/flag.test.tsx apps/mobile/test/flag_test.dart` then `git commit -m "Hulog 35 Arrangements and disputes"`.

## 1.2 · Motivation

### Task 36: Forecasts and motion

**Files**
- Create `apps/web/src/insights.tsx`, `apps/mobile/lib/insights.dart`
- Test `tests/milestone.test.tsx`, `apps/mobile/test/milestone_test.dart`

**Interfaces**
- Consumes Disputes, Analytics.
- Produces `Insights(ctx:Context):View`

- [ ] **1. Write the failing test** named `milestone`. `expect(await run("milestone")).toEqual([true,0,null])` Dart `expect(await run("milestone"), equals([true,0,null]))`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/milestone.test.tsx` · in apps/mobile run `flutter test test/milestone_test.dart`. Expect failure for missing `Insights` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Reach target once with reduced motion and insufficient history. Assert achieved, zero animations, no forecast. Add optional coin drop, haptics and sound, suggestions, member splits, overfunding and local forecasts after three complete positive-net months using mean monthly net. Label estimates.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass on both runtimes.
- [ ] **5. Commit** with `git --literal-pathspecs add -- apps/web/src/insights.tsx apps/mobile/lib/insights.dart tests/milestone.test.tsx apps/mobile/test/milestone_test.dart` then `git commit -m "Hulog 36 Forecasts and motion"`.

## Public readiness

### Task 37: Production gate

**Files**
- Create `tooling/production.ts`, `.github/workflows/production.yml`, `docs/public-release.md`
- Test `tests/approval.test.ts`

**Interfaces**
- Consumes evaluate, Insights.
- Produces `authorizeRelease(evidence:JSON):Result<string>`

- [ ] **1. Write the failing test** named `approval`. `expect(await run("approval")).toEqual(["DENIED","ELIGIBLE"])`
- [ ] **2. Verify red** with `pnpm exec vitest run tests/approval.test.ts`. Expect failure for missing `authorizeRelease` or unmet assertion.
- [ ] **3. Implement** the declared interface in the listed files. Require signed independent review, restored backup drill, host and cost validation, store/privacy review, name availability and explicit production approval. Verify pipeline refuses missing evidence. Eligibility never deploys automatically.
- [ ] **4. Verify green** by repeating step 2. Require all assertions to pass.
- [ ] **5. Commit** with `git --literal-pathspecs add -- tooling/production.ts .github/workflows/production.yml docs/public-release.md tests/approval.test.ts` then `git commit -m "Hulog 37 Production gate"`.

## Release evidence and operations

### Before beta

**Compatibility register.** Resolve exact versions at T01 against a clean Windows machine and Linux CI. Record flutter doctor -v, dart --version, node --version, pnpm --version, Java, minSdk 29, compile SDK, browser builds, lock hashes and license outcome. Check [Flutter deployment support](https://docs.flutter.dev/reference/supported-platforms) and the actual plugin minimums. Keep Android 10 as a gate. Run native integration tests using [Flutter integration_test](https://docs.flutter.dev/testing/integration-tests) with a signed test build, widget tests with flutter_test, web components with Testing Library and browser tests with Playwright and axe. Use Maestro for external OS prompt journeys. Test [Flutter FCM](https://firebase.google.com/docs/cloud-messaging/flutter/client) on a physical Android device.

**Data protection proof.** Prototype [Drift encrypted native database](https://drift.simonbinder.eu/platforms/encryption/) with sqlite3mc. Verify cipher availability, wrong-key refusal and absence of fixture plaintext in DB, journal, logs and crash output. Protect wrapping keys with Android Keystore and non-exportable browser keys where supported. Never silently downgrade to unencrypted storage. Request persistent browser storage and present backup guidance on denial or quota failure per [browser storage behavior](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Guest backup key must be exported separately. Browser sign-out clears the account partition, memory, worker caches and pending notification content.

Validate [Dart sodium](https://pub.dev/packages/sodium) and [libsodium.js](https://github.com/jedisct1/libsodium.js) bindings with [XChaCha20-Poly1305](https://doc.libsodium.org/secret-key_cryptography/aead/chacha20-poly1305/xchacha20-poly1305_construction), [sealed boxes](https://doc.libsodium.org/public-key_cryptography/sealed_boxes) and [signatures](https://doc.libsodium.org/public-key_cryptography/public-key_signatures). Authenticate the sender independently of the sealed box. Use [Argon2id](https://doc.libsodium.org/password_hashing/default_phf) for passphrase-based local export protection if offered. Benchmark memory settings on minimum hardware. Review key handling against [OWASP cryptographic storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html). Independent reviewer must assess key substitution, rollback, lost device, backup and web supply-chain risk before public use.

**Security tests.** For each route run missing, expired, wrong audience, wrong space, revoked, Viewer, Member, Admin and Owner cases where relevant. Validate schema and unique keys against real local PostgreSQL, including two concurrent approvals at capacity. Reconcile OpenAPI against registered Fastify routes. Deny cross-space reads through database, storage, stale devices and [private Realtime channels](https://supabase.com/docs/guides/realtime/authorization). Audit [row security](https://supabase.com/docs/guides/database/postgres/row-level-security) and disconnect or rotate channel identifiers on member changes. Never rely on hiding a UI control. Test XSS-safe note rendering, URL redaction, logout, recovery reset and access after deletion.

**Privacy during deletion.** Opaque jar content cannot be selectively removed from a shared encrypted event by the server. To purge, authorized clients create a signed replacement checkpoint excluding trashed data, validate every remaining projection and retire the old segment and old grants. Carry permanent opaque tombstones into subsequent checkpoints. Hold expired records inaccessible while awaiting compaction and disclose that delay. Expire backup copies after 30 days. Refuse stale imports even beyond retention using minimum accepted generation. Previously exported plaintext and offline copies remain outside server control.

**Regression commands** after all relevant files exist, from repository root. Stop on nonzero exit. The first command must run the checked-in script from T05.

```powershell
./tooling/check.ps1
pnpm exec vitest run
pnpm exec playwright test tests/web.spec.ts
Push-Location apps/mobile
flutter analyze
flutter test
flutter test integration_test/journey_test.dart
flutter build apk --release
Pop-Location
./tooling/journey.ps1 -Environment staging
```

T31 orchestrates simultaneous Android and browser sessions. Capture pseudonymous event IDs, elapsed milliseconds and assertions only. Include guest → personal → joint journey, denied access before joining, offline kill and retry, lost ACK, dual withdrawal race, correction, color reuse, recovery and screen lock. Confirm no push content exposed when locked. Test server unavailable, timeout after commit, storage full, bad key, SMTP failure and disabled notifications. Each must preserve recoverable state and show the next action.

**Performance gate.** Proposed baseline physical Android 10 phone with 4 GB RAM and 4-core laptop with 8 GB RAM. Record exact models, OS and browser versions. Use release builds, 20 members, 10,000 events per jar and 30 samples per metric. Report p50, p95 and worst. Proposed p95 gate under 80 ms RTT, 10 Mbps and warm backend. Measure confirmation to durable local acknowledgement ≤300 ms, unlocked cached screen to interactive dashboard ≤1 s, accepted submit to peer paint ≤3 s, query to complete results ≤500 ms and cold launch to usable first screen ≤3 s. Report cold API wake separately. Zero lost or duplicate valid events, exact centavo parity and matching end-state digests across runs. Use keyset pagination, virtual lists, cached rollups invalidated from earliest affected day and background isolates/workers for large replay.

**Accessibility gate.** Test 320, 768 and 1440 px, dark/light modes, 200% text, screen reader labels, keyboard-only submit, focus return, monetary pronunciation, contrast, no color-only meaning, reduced motion and chart table parity against [WCAG 2.2](https://www.w3.org/TR/WCAG22/). Verify on real Safari and Android as well as automation. No horizontal overflow on core screens. Confirm Home shows no more than three pinned jars, five activities and one primary action.

### Environment and release sequence

1. **Development** uses local Supabase, local API, local mail capture, fake push and synthetic accounts. The Flutter app receives public origins through build configuration. Browser gets public origins and publishable client key only. API holds database credentials, invite pepper, push credentials and scheduler secrets in environment secret storage. No shared secrets between environments.
2. **Staging** uses an isolated project, private buckets, signed private Android APK, provider URL, restricted OAuth callbacks, HTTPS, custom SMTP and test push project. Keep upload signing keys backed up separately. Run additive migrations, verify policies and fixtures, deploy compatible API first, then web in preview and APK to approved testers. Verify upgrade from previous schema and recovery on clean devices.
3. **Cost gate** checks [Supabase quotas](https://supabase.com/pricing) including inactivity pauses, storage, egress and active projects. Default [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp) restricts recipients to project team addresses. Test custom delivery before inviting external users. [Render free services](https://render.com/docs/free) can sleep after 15 idle minutes. Verify cold start and schedule snapshots independently of a sleeping process. Check [Vercel Hobby eligibility](https://vercel.com/docs/plans/hobby) before choosing web hosting. Estimate monthly bytes as daily changed encrypted chunks × 30 plus retained live data and manifests. Measure email, object and sync usage at pilot scale. Alert at 70% and 90% of each quota. If infeasible, present costed alternatives and wait for spending approval. Never disable encryption, backups or recovery to fit the budget.
4. **Production** requires independent crypto review, documented incident contacts, tested restoration, store privacy declarations, explicit human approval and a separate project. Verify domain, Hulog name availability and permitted hosting use. Use immutable artifacts from tested commit. Roll out to internal Play track, then closed cohort, then staged public release with explicit authorization. Keep API compatible with prior mobile release. Stop on cross-account exposure, monetary mismatch, failed recovery or duplicate posting.
5. **Rollback** pause affected writes and keep encrypted local queues. Disable faulty feature, roll web/API to last compatible artifacts and halt Play rollout. Ship a higher-version mobile fix. Preserve server receipts and event sequences. Restore database and object manifests into isolated infrastructure first, reconcile encrypted suffixes with authorized clients, verify hashes and scope, then seek approval before any destructive repair. Never restore revoked grants. Record recovery time and unconfirmed data window in the runbook.

## Requirements coverage and review

| Interview decisions | Owning tasks and acceptance evidence |
|---|---|
| Q1–Q10 | T04, T08–09, T19, T24, T32, T36–37. Personal and shared manual saving, free and private |
| Q11–Q22 | T02–04, T07–18, T30. Guest isolation, enrollment, roles and colors |
| Q23–Q40 | T06, T09, T18–24, T29, T35–36. Entry integrity, approvals, goals, reminders and no transfers |
| Q41–Q57 | T21–24, T33–36. Separate balances, calendar, reporting, exports and motivation |
| Q58–Q74 | T02–03, T07, T10–17, T25–32, T37. Keys, history, offline, succession, deletion and recovery |
| Q75–Q91 | T04, T07–09, T18, T21, T24, T31–33, T36. Responsive and accessible minimalist design |
| Q92–Q108 | T08, T12, T15, T22, T25–31. Guest migration, reminders, settings, safe sign-out |
| Q109–Q129 with Flutter amendment | T01–07, T10–14, T27–32, T37. Contracts, two clients, API and environments |
| Q130–Q144 | T06, T09, T17, T19–20, T24–26, T31–32, T35–37. Edge cases, releases and performance |
| Q145–Q148 | T01, T04, T32–37 and release gates. Scope, exclusions, approvals and documentation |

**Review outcome.** No transfer endpoint, payment handling, automatic deposits or implied ownership. Public launch and later platforms are separate gates. Future iOS, widgets, translation and currency work requires a new compatibility and scope review. No implementation, deployment or purchased infrastructure is authorized by this document.
