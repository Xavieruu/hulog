# Hulog product requirements and design

**Approved requirements · 16 December 2026**  
*Small contributions. Shared dreams.*

[Implementation plan](../plans/2026-12-16-hulog-implementation.md) · Approval covers documentation only. Q numbers refer to the interview. Later decisions govern earlier alternatives. Engineering defaults in the plan are proposals for review.

## Product contract

Someone saves ₱500 in a physical jar. They tap **Maghulog**, select ₱500 and confirm. A partner sees the contribution, contributor, recorder and exact time on another authorized device. Neither Hulog nor a group administrator handles the money. A solo user can do the same offline without registering.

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

## People and boundaries · Q1–Q10, Q130–Q134, Q145

Serve individuals, couples, families and friends. Launch privately, then consider public distribution. Free, ad-free and without subscriptions or artificial paywalls. One independent account per person. Personal and shared spaces contain multiple jars, each with an optional target and deadline. No shared credentials. No paluwagan, bank, wallet, crypto, loans, general budgeting, expense management, AI advice, public feeds or competitive rankings. No claim of custody, payment confirmation or legal entitlement.

**Success** means a guest can recover an offline contribution after restart, two authorized devices converge without duplicate entries, and a member can explain every peso in a period report. Distinguish pending, confirmed, rejected and disputed records.

## Access and onboarding · Q11–Q22, Q58–Q60, Q65–Q70, Q92–Q95, Q135–Q139

Guest data stays on device. Warn before the first jar that losing the device or clearing browser storage may lose everything. Offer manual encrypted backup. Get Started opens guest setup. Offer Google and email OTP, later Apple with iOS. Ask for nickname, account email only when registered, optional picture or initials. No location, legal name, bank data, contacts, phone or birthday. Create Personal automatically. Skip first jar or choose emergency, travel, gadget, wedding, Christmas or custom templates. Registered users can join instead. Target under one minute excluding authentication and recovery.

Require confirmation before merging guest records into an account. Preserve IDs, jars, dates and attribution. Verify decryption and totals after upload before retiring the guest copy. Retrying an interrupted import cannot double count it.

| Capability in a shared space | Owner | Admin | Member | Viewer |
|---|:---:|:---:|:---:|:---:|
| Read all jars, members, reports and history | Yes | Yes | Yes | Yes |
| Contribute or correct own entries | Yes | Yes | Yes | No |
| Credit others, correct others with reason, manage jars | Yes | Yes | No | No |
| Invite, approve, remove regular members or viewers | Yes | Yes | No | No |
| Record withdrawal | Yes | Yes | If enabled | No |
| Assign admin, control membership policy, transfer or delete space | Yes | No | No | No |
| Export shared reports | Full | Full | Own contributions | No |

Personal owner controls personal jars. No per-jar visibility. Use separate spaces for different audiences. Generate a revocable, replaceable, single-use eight-character random code valid 24 hours. Same invitation via QR or link. Rate-limit guesses. Confirm request and require owner/admin approval after full-history warning. No preview of financial information before approval. Assign a unique available color automatically, allow switching to an unused color. Repaint active history consistently. Retain former-member identity labels even if a color is reused. Never rely on color alone.

Leaving preserves contributions without recording a withdrawal. Reject pending uploads after removal, retain a private exportable copy of the rejected entry and explain why. Revoke future access and rotate keys. Historical downloads cannot be recalled. A populated space requires accepted ownership transfer before owner exit. Sole owners may archive or delete. Optional predesignated successor, waiting period, alerts and cancellation. Inactivity alone never changes ownership.

## Recording money · Q23–Q40, Q130–Q138

- Default quick amounts ₱20, ₱50, ₱100, ₱200, ₱500 and ₱1,000. Six personal presets, recent amounts, custom centavos, stack taps, undo and reset. Three hundreds plus two fifties yield one ₱400 entry with optional breakdown. Confirm destination and amount. Disable repeat submission. Warn for recent identical or unusually large entries and permit intentional repeats.
- Store credited member, recorder, effective instant and immutable recorded instant. Backdating allowed, future completed entries forbidden. Notes and reference optional. Notify on delegated entries. Receipts and payment methods deferred.
- Opening balance at creation is separate from deposits. Balance equals opening plus valid contributions less posted withdrawals. Gross contributions survive withdrawals. Member percentage is gross member contributions divided by gross group contributions for the selected period. Zero denominator shows no share. Never infer remaining ownership.
- Standard withdrawal is immediate by default. Shared withdrawals require connectivity and reason. Optional per-jar approval needs two eligible people, a different approver, cancellation, rejection, notification and fresh balance checks. Pending amounts have no effect. Recheck permissions and balance when membership changes.
- Corrections keep originals, actor, timestamp and reasons. Notify affected members. Void with reason and allow authorized restoration. Exclude voids from totals. Reject any change causing a negative chronological balance, identify affected later entries. No silent history deletion. Credited users can flag a disputed entry with explanation. Notify recorder and managers, preserve amount until resolved and audit outcome.
- Flexible contributions by default. Optional equal or custom percentage suggestions create no debts. Daily, weekly and monthly target guidance uses remaining amount and deadline. Celebrate milestones, permit overfunding, increasing targets, completing, archiving and reopening. A missed deadline prompts extension or removal. Saving continues. Never mark a missed deadline as failure.
- Reminders require explicit confirmation to record money. No automatic deposits or transfers, including within one space.

## What users see · Q41–Q57, Q75–Q91, Q101–Q105

**Home** leads with one selected figure. Personal balance, my gross shared contributions and collective shared balances stay separate. Show monthly change, quick actions, spaces, up to three pinned jars and five recent activities with See all. Allow reordering, default destination, preferred space, last reporting period and eye toggle. Keep detailed charts off Home.

**Space → Jar** shows current balance, optional progress and remaining target, deadline, contribution action, secondary withdrawal, overview, history, members and settings. Use one chart at a time. Reports support today, week by day, month by day, year by month, all time by month/year and custom adaptive ranges. Navigate earlier/later periods. Reports use effective time in the space timezone. Activity shows recording time. Personal timezone configurable, shared timezone consistent across members. Offer Sunday week start.

Filter by all, self, one, multiple or former members, type and date. Update relevant charts together. Member filters describe contributions and recorded withdrawals, never an individual's share of a balance. Search locally by note, member, amount and reference. Sort and page results. Distinguish transaction revisions from the activity log of membership, settings, approvals and corrections.

Show gross deposits, withdrawals, net flow, count, average, largest, active days and equivalent-period change. Compare elapsed days of incomplete months, avoid dividing by zero. Bar totals, balance line, member donut, stacked bars, progress and calendar intensity with withdrawal markers. Tap or hover for exact values. Selected calendar day shows each member, amount, time and totals. Provide accessible text equivalents. Neutral breakdowns, scheduled consistency and local deterministic insights with clearly labeled estimates only when evidence suffices. No competitive streak pressure.

CSV/PDF exports warn about plaintext and enforce scope in the UI. Encrypted backups are separate. Authorized readers can still copy visible information.

### Interface system

Use calm neutral surfaces and whitespace. Background #FAFAFA, surface #FFFFFF, text #18181B, secondary #62626B, primary #F26FA4 with #47132D labels, accent #A12960, soft accent #FFF0F6, divider #E4E4E7, withdrawal/error #B91C1C. Test contrast per use in light and soft charcoal dark themes. Follow system by default and persist overrides. Inter with tabular amounts, balance 36–40, titles 24–28, headings 18–20, body 16, secondary 14, labels 12–13 scalable logical pixels. Outline icons and simple coin/H mark. Custom icons or optional emoji confined to user-created jars and spaces. Avoid decorative gradients, nested cards and unnecessary shadows.

Home, Spaces, Stats, Me bottom navigation on phones. Adaptive tablet rail and collapsible desktop sidebar with pinned shortcuts. One primary action. Preferred jar → amount → confirm in three taps including Maghulog. Bottom sheet on phone, dialog on desktop. Collapse optional fields. Pull to refresh, period swipes, jar long press, dismissible sheets and keyboard shortcuts all have visible alternatives. No destructive swipe. Empty state offers a single next action. Keep exact details, optional zero-centavo suppression and compact figures only in constrained areas. Remember visibility and offer hide-on-open.

Use short 150–250 ms transitions, subtle haptics, sound off by default. Optional coin animation on success, milestone or explicit view. Progress bar by default. No fabricated percentage for open-ended jars. Avoid continuous animation.

## Privacy and failure recovery · Q58–Q74, Q95, Q108, Q135, Q139

Authenticate identities separately from unlocking financial data. Verify user-held recovery key at setup. Restore via trusted device or recovery key. Loss of both requires verified, explicitly confirmed reset with clear data loss warning. Reinvite to groups without reassigning historical credits automatically. Show devices, last use and new device alerts. Revoke future access. Optional mobile PIN, biometrics and inactivity lock. No plaintext secrets in logs. Document exposed account, device, traffic and membership metadata, risks of a compromised client and limits of remote deletion.

| Connectivity | Allowed |
|---|---|
| Offline personal | Read downloaded data and reports, create jars, contribute, withdraw within balance |
| Offline shared | Read cached data and reports, queue contributions |
| Online shared | Membership, administration, corrections, withdrawals, approvals and deletion |

Commit locally before success. Persistent idempotent retry across restarts. Show discreet offline, pending and actionable failure states with manual retry and details. Merge independent contributions. Preserve conflicting financial attempts, offer explicit resolution. Check membership, permissions and key generation at reconnect. Clients validate encrypted financial outcomes against ordered history. Server cannot enforce hidden balances. Preserve rejected local records privately.

Archive first. Trash for 30 days, restore, offer encrypted export, require owner confirmation and fresh authentication for permanent shared-space deletion. Registered daily encrypted snapshots retained 30 days plus manual encrypted backup and last successful date. Guest backups manual. Restore must respect subsequent deletion and access changes. Explain retention and prior downloads. Account deletion removes personal records, sessions and identifiers after ownership transfer. Retain pseudonymous historical shared entries, strip identifying profile references where possible. Free text and prior copies can identify people. Never promise universal erasure.

Before sign-out, drain pending writes or offer explicit safe choices. Wipe accessible account keys and caches only after safe resolution. Keep guest data separate. No advertising trackers or sale of data. Crash reporting opt-in and sanitized. Define minimal operational retention. Keep source private during development. Reconsider open client code after stabilization.

## Notifications and support · Q39–Q40, Q96–Q108

Default on for shared deposits, withdrawals, approvals, join decisions, authorized join requests, credited corrections/voids, milestones, configured deadlines and security events. Weekly/monthly summaries off. No marketing. Request OS permission in context. Private previews by default. Optional local details on unlocked supported devices only. Group frequent events. Jar/space mute, important-only and quiet hours preserve required in-app security and approval notices. Bell with dot, deep links, read and mark-all-read.

Personal reminders opt-in with time, snooze, skip and confirm. Daily, weekly, fortnightly, monthly, custom recurring dates, 15th/30th or 15th/month end. Clamp missing day to last day, deduplicate coincident dates. Widgets later with hidden balances and unlock required.

Settings groups Account, Appearance, Notifications, Privacy & Security, Data & Storage, Help & About plus sign-out. Offline searchable help covers jars, joining, transactions, balances, withdrawals, sync, recovery, privacy, exports, leaving and deletion. Voluntary feature, bug or general feedback with optional contact and sanitized diagnostics. No automatic attachments.

## Engineering decisions · Q109–Q129, Q140–Q144, Q147–Q148

The subsequent Flutter and React request supersedes the original mobile stack and all-TypeScript assumption. Use Dart and Flutter tooling on Android and later iOS. React via Next.js for web including installable PWA. Share schemas, design token values, API descriptions and test vectors across languages. Require identical money, time, event, cryptographic and report outcomes. No native bridge to a second business-logic runtime.

Fastify modular monolith with REST/OpenAPI, Supabase Auth, PostgreSQL, private Realtime and encrypted object storage. Encrypted SQLite on mobile and encrypted IndexedDB on web. Signed, ordered events, durable queue, versioned encryption, device key protection and independent review before public release. Use local development, separate staging and production, CI on GitHub Actions. Verify dependencies, quotas and terms. Provider URLs first, custom domain later. Distribute signed APK privately before Play testing. Project root G:\VS Code\hulog. Keep foodie independent.

### Acceptance targets

Local confirmation ≤300 ms, cached dashboard ≤1 second, online shared propagation ≤3 seconds under normal conditions, local search ≤500 ms, cold start ≤3 seconds. Benchmark 10,000 transactions per jar, 20 active members. Zero duplicate postings in retry tests and zero monetary rounding errors for supported operations. Both platforms must pass real cross-device tests. Reject unsupported encryption configurations. Security review covers access isolation, revocation, recovery, deletion, backup restoration, conflicts, secrets and dependencies.

## Delivery boundaries · Q128, Q141, Q145–Q148

| Release | Demonstrable outcome |
|---|---|
| Private MVP | Both clients, design system, guest and account flows, encrypted recovery, shared tracking, approval, edits, local search, core reports and filters, basic reminders, milestones, backups and security |
| 1.1 | Calendar, stacked/advanced charts, comparisons, readable exports, consistency, expanded personalization, contribution arrangements and dispute management |
| 1.2 | Animated jar, enhanced milestones, deterministic insights, suggested contributions and more personalization |
| Public readiness | Hosting validation, independent review, release drills, explicit approval |
| Future, separate approval | iOS with Apple login, widgets, full Filipino translation, currencies, attachments, payment method labels, custom domain and possible source publication |

Demonstrate phases independently. No real users in development fixtures. Require separate authorization before implementation. [Review the delivery tasks](../plans/2026-12-16-hulog-implementation.md).
