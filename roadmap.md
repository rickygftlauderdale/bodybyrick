# Roadmap
- [x] Self-guided memberships: $29 workouts/logging without AI; $39.99 with AI, neither with personal coaching/check-ins. Test Stripe products verified; migration 0043 enforces workout, AI and check-in permissions without changing existing subscriptions. Full suite 694 passed plus 2 new chat access UI checks passed; automatic build OK; desktop/phone pricing cards verified. No publish; signed-in checkout/payment not exercised.
- [x] Coach voice notes (draft only, not published): microphone in the AI coach chat with editable transcript, dictated meals parsed with the meal scan parser into confirm cards, separate 40-a-day voice cap and 60-a-day read-aloud cap in coach_usage (additive migration 0041), optional Read replies aloud using the workspace speech model; no audio stored. Verified with a real voice note on a phone-sized screen.
- [x] Batch 1 frontend cleanup: removed hardcoded demo content; five client tabs and Community sub-navigation; Meetups naming and Prizes on Me; app-food-logging and your-coach wording, including legacy system-message display. Rank uses a friendly empty state because shared totals are not authorized. Preserved all cleanup changes after refresh, with the latest food logging fixes retained; roadmap.md hand-merge keeps both task entries. All 568 tests pass; automatic build OK. Phone landing previously verified; signed-in visual checks unavailable without choosing an account or creating data. No data or billing behavior changes; not published.
- [x] Food logging fixes: household defaults, shared decimal quantity editor, own-entry insert-first replacement edits, Open Food Facts fallback, camera gesture retry; signed-in phone add/edit/save/reload/delete and direct Lean Body barcode verified with no overflow/errors. Full test suite and automatic build pass; old date-sensitive PGlite fixture corrected without migrations. No schema/payment/publish changes.
- [x] Side Work Zo-parity bottom nav & tabs: 8-icon client bar (Home, Train, Food, Rank, Feed, Events, Prizes, Me), real Lovable Cloud Community Feed (gym check-in photo uploads to private `community-photos` bucket, verified badge, likes, comments, coach moderation) plus Rank, Events, and Prizes screens with clearly marked Demo data; History, Chat, and Exercise library kept accessible on Home & Me.
- [x] Client home dashboard in the Side Work demo look (client.home.tsx): real streak/weekly goal/nutrition/today's workout plus owner-approved demo sections (points, rank, events, feed, prizes, sponsor) marked "Demo" until wired to real data.
- [x] Coach-only free-trial QR card using the production invite URL, with copy/download and inactive-link handling; shared trial/pay-now links now use the same host. Focused QR/dashboard tests and automatic production build pass; full suite 497 passed with the same 2 pre-existing v2 template date failures. No food/payment/data changes or publishing; signed-in coach preview check unavailable.
- [x] Assigned-copy exercise swaps: narrow authenticated RPC, library/custom picker and review provenance; signed-in phone check verified assigned/in-progress swaps, preserved 25 kg × 9, save/reload/submit and client/coach history labels. Draft only, no payment changes; isolation and full-suite tests run.
- [x] Coach Clients-default/Inbox tabs, current-client board filter, due/overdue/nutrition lines, separate single-workout/date picker with duplicate confirmation, Today badge and read-only nutrition snapshot. Additive RPC 0035 applied; 410 tests/48 files passed, automatic build OK. Hosted signed-in flow blocked: self account not matched and temporary test-user approval unavailable. No publication/payment changes.
- [x] Logger timed-target fix: shared helpers keep reps/weight and optional time, collect partial/comment/extra sets, and surface submit errors in an open dialog. Full suite 397 tests/43 files passed; automatic build OK. Signed-in draft phone check verified invalid-time error, save/refresh and submit to history without overflow. Only invented draft data used; no live data, APIs, migrations or publishing changes.
- [x] Saved-workout API finished from 5083319: compilation fixed; 0034 repairs confirmed list/copy errors without replaying 0033. Full suite 380 tests/42 files, automatic production build OK; real draft POST/GET without trailing slash, copy, template plan, compose/save/replay verified assigned with zero sessions. Disposable keys confirmed revoked; no UI, production or publishing.
- [x] Draft-only Stan POST workout plan: 0032 atomic assigned copies/receipt RPC, scoped bounded parsing and letter/timed targets. Full suite 363 tests/42 files passed, automatic build OK; real local POST/replay confirmed assigned 2026-11-17 with no session; disposable key revoked. Training browser check blocked by absent Ricardo draft auth identity. No UI, production or other endpoint changes.

- [x] Assistant food logging only: diary:write, conservative USDA/custom resolution, validated portions, atomic receipts and isolation tests; unpublished draft, no workout planning or My Training changes.

- [x] Add only completed-workout assistant logging: workouts:log, atomic submitted session/sets, duplicate request replay and isolated tests; draft-only, all other slice 3 items paused.

- [x] Slice 2: Ricardo-only hashed assistant keys, generate/revoke on Me, bounded diary/workout GET reads, atomic 60/10-minute limit and isolation tests in this draft only; no write APIs or slice 3.

- [x] Rosa status update: live Stripe has no charges or subscriptions; approved link remains active, no billing exception; no publication requested.

- [x] Require completed paid/card-backed trial checkout for client coaching access, with coach-controlled exceptions; 58 targeted tests passed, signed-in Rosa blocked with plans reachable, coach exception switch visible; accounts and history preserved. Not published.
- [ ] Verify hosted live checkout unlock after publication (blocked: new verified-checkout webhook is not yet published; no real client charged during testing).

- [x] Separate shareable trial/pay-now links and explicit monthly checkout choice; 44 targeted tests passed, coach sharing and Rosa’s test checkout opened without payment; not published, live purchase untested.
- [x] Current billing checked: Catharina/Pedro/Rosa active without subscriptions, P0 Tester pending without subscription; keep accounts, no re-adding needed.

- [x] Enable built-in test payments
- [x] Card-upfront 14-day trial + plan checkout (Plan tab)
- [x] Offers created: $100 / $200 / $600 monthly, $150 standard session
- [x] Plan switch at next renewal; cancel 30 days after notice, prorated
- [x] Billing audit + fixes + test-card steps
- [x] Coach-set custom session bundle offers, paid in app

- [x] Shareable sign-up link coach can text to clients (join page + share dialog)
- [x] Publish with Lovable URL slug "bodybyrick" -> https://bodybyrick.lovable.app
- [x] Verify published app: coach dashboard loads, Share link dialog copies the real link, join page opens signed-out
- [x] Remove demo accounts (coach/maya/jordan/sam) and their sample data
- [x] Diagnose Ricardo's sign-in trouble: preview URL is Lovable-login-gated; publish gave a real public link
- [x] Remove client button: takes them off the coach's list and blocks their sign-in (tested end to end)
- [x] Invited clients no longer get the coach permission by mistake (invite metadata flag + Catharina's stray coach role removed)
- [x] Sign-in page: demo buttons removed (accounts deleted), banned message reads "This account is no longer active. Ask your coach."
- [x] Republish so https://bodybyrick.lovable.app carries the Remove button and the sign-in page tidy-up (verified on the live site)
- [x] Rebrand "Liftbook" -> "Body By Rick" everywhere (titles, copy, join page, sign-in)
- [x] New visual look: dark Lakers purple + championship gold, gold dumbbell logo + app icon
- [x] Republish so the live site carries the new look
- [x] Whole app unified to purple/gold (landing hero now matches the rest)

## TrainHeroic-style upgrade (see approved plan)
- [x] P0 loose ends: deferred removal + undo + expiry safety net; server payment link guards; all subscription removal statuses; regression tests
- [ ] P0 signed-in removal/undo end-to-end preview check (blocked: coach test session could not be authorized; existing clients were not modified)
- [x] P0 Access fixes: coach lock, pending approval for link sign-ups, remove = plan ends at month end + offers withdrawn
- [x] P1 Exercise library: coach Create/Edit, search/Recent/All/My, videos/cues/alternates/tracking; client read-only policies; private 50 MB videos; lb default/kg preference across logger/history/review/AI; 56 tests passing; three active links unchanged
- [ ] P1 signed-in end-to-end and mobile checks: create/edit/alternates, video upload/replace/delete/playback, client access matrix, persisted unit toggle and AI draft (blocked: coach browser session authorization unavailable)
- [ ] P1 confirm bucket-level video MIME settings after first authorized upload preparation (blocked: signed-in coach session unavailable; private bucket and 50 MB cap confirmed, video MIME RLS installed)
- [x] P2 ONLY: programs/weeks/days and covers, blocks/library snapshots/per-set prescriptions, duplicates, atomic row-id saves and copy-on-assign, client-copy editing, legacy backfill and current logger/review compatibility; isolated database permission/isolation tests; existing clients untouched; not published
- [ ] P2 signed-in desktop/mobile end-to-end: builder → assign → edit client copy → log/submit → coach review (blocked: coach preview session authorization unavailable); real non-empty legacy backfill and cover image URLs remain unverified
- [x] Step 1: starter template seed functions + repo JSON + coach Restore button (live no-op run unverified: no signed-in coach session)
- [x] Step 2: rest/range/per-side set targets, editor inputs, compact target text, starter templates normalized (signed-in editor/logger view unverified)
- [x] P3 Training tab: month/Today/week strip/dots, session cards, move/skip with original date, comments, new client nav + Me hub (signed-in click-through unverified)
- [ ] P4 One-exercise-per-screen logger, timers, PRs
- [ ] P5 Session overview, summary, History/PRs
- [ ] P6 Notifications + settings (needs: sender domain for email, reminder timing)
- [ ] P7 Chat

## New asks
- [x] Replace the dumbbell with the owner-supplied purple-and-gold SW bottle logo across app screens, default program covers, favicon and all home-screen icons; black screenshot borders removed. Home/sign-in phone preview and all icon responses verified, automatic build OK; full suite 497 passed with the same 2 pre-existing v2 template failures. No publishing.
- [x] Rebrand visible app name "Body By Rick" -> "Side Work" across landing, sign-in, join, set-password, page titles, home-screen name and manifest; 497 tests passed with the same 2 pre-existing v2 template failures, automatic build OK, home/sign-in preview checked showing "SIDE WORK" and no old wording. Domain, prices, Stripe, access rules and existing clients untouched; not published.
- [x] Slice 1: Ricardo-only My Training/Coach with coach identity/default retained; 0028 self role/link/exception and self-notification suppression applied only locally. 306 tests/37 files passed; automatic build OK. Draft-only example account verified mobile switch/refresh, own diary save/readback/delete and own logger save/readback. Existing coach assignment/read privileges retained, own-only diary/session writes unchanged. No API/personal program, acceptance or publication.
- [x] Production-merge prep only: deleted db/seed.sql; whole-repo audit found no other preview-data creation paths, real-database fixtures, or draft migration changes. Retained environment-generated config 2.27.1; 296 tests/35 files passed and automatic production build OK. Isolated database untouched; no acceptance or publication.
- [x] Client-only dark redesign: charcoal/blue tokens and portal styles, Training layout, paged logger with existing saves, isolated examples without targets. 296 tests/35 files passed; automatic production build/type checks OK. Signed-in 390px/desktop save-refresh, duration/add/remove/timer/submit, diary and other client pages checked without overflow; coach remains unthemed. No publishing.
- [x] Copy-only trial card audit: banner/buttons, plan wording, approval notification and test-payment banner reworded; hosted notification function audit found no card-required text, so no migration. Full suite 291 tests/34 files passed; automatic build OK. No logic, prices, Stripe, records or publishing changes.
- [x] Auto-approved trial signup: migration 0027 bounded one-time deadline guard, pay-now remains pending, notification/copy/app navigation updated. 291 tests/34 files passed, automatic build OK; isolated authenticated-role revocation/history and mocked signup/removal handlers verified. Real signup/removal not run against shared client data. No publishing.
- [x] No-card 14-day trial on eligible pending approval: additive 0026 server-owned deadline/mode, expiry RLS/banner/badges, checkout remainder only above 48 hours; pay-now and existing records unchanged. 274 tests/32 files passed; automatic compilation OK, real join checked desktop/mobile. Hosted approval/Stripe end-to-end not run to avoid real-client changes. Not published.
- [x] Exact v2 imported: 6 programs/84 workouts, 22 archived trees, 25 missing exercises; two approved links restored, five futures atomically remapped (11/11/11/11/14). Session ids and protected-history/nutrition/targets/billing/check-in hashes unchanged. 246 tests passed; automatic compilation OK; publishing requested for bodybyrickfitness.com (deployment completion unverified).
- [x] Nutrition release prep: removed nutrition-only UI/server host gates and labels; authentication/access/RLS, private response caching and server-only USDA key preserved. Full suite: 239 tests across 29 files passed; automatic type/build OK. No deployment, migrations or data changes; hosted production checks await owner deployment.
- [x] Preview-only custom foods: required serving descriptions, fractional quantities, shared client/server per-serving validation, existing favorites/recent; 224 tests pass across 28 files including no-results search/barcode UI and isolated authenticated-role custom RLS. No migrations, real data changes or publication; hosted signed-in refresh not repeated.
- [x] Preview-only USDA portions/ounces and quantity labels; additive 0023 metadata verified; 208 tests pass across 26 files, including 22 isolated authenticated/anon-role database checks and two mocked picker flows. Hosted policies/grants inspected; no authorization gap found. Actual-user end-to-end and physical camera not repeated; no real data changes or publication.
- [x] Preview-only shared calorie/macro cards: remaining/overage, zero/unset/missing handling, native accessible progress; 189 tests pass (7 new), automatic build OK, isolated desktop/320/390px rendering checked; no publication or data changes, signed-in flow not repeated.
- [x] Small preview-only assigned-coach daily calorie/macro editor: secure save/load/clear, zero grams vs unset, cache refresh; 182 tests pass across 23 files, automatic type/build OK. No migrations, publication or real-client target assignments; signed-in editor checks not run.
- [x] Preview-only diary, manual entries, USDA search/detail plumbing, exact UPC/EAN matching, ZXing camera, recent/favorites/copy meal and Rick-only active assigned-client history; additive 0022 applied; existing workouts/checkins/programs/subscriptions counts unchanged; 150 tests passing. No publication.
- [x] USDA real search/detail/exact barcode requests verified previously; owner confirmed Tester Lopez save/refresh, phone gummies barcode and matching coach totals.
- [ ] Physical iPhone camera verification by agent remains unavailable; owner reported successful phone barcode use.
- [ ] Start Instagram-only Stories: all three finished videos approved; daily at 9 a.m. Chicago time, first today as soon as ready. Blocked: no organic Instagram publishing connection verified; nothing posted or scheduled.
- [x] Send Ricardo the app link while the three Story videos render: https://bodybyrick.lovable.app.
- [x] Create and inspect two purple-and-gold “BBR” mamba snake logos; owner selected Snake through BBR for Stories. App logo unchanged.
- [x] Create three purple-and-gold Instagram Stories (nutrition 13s, workouts 13.5s, trial 13s) with selected snake logo and instrumental music; agent checked all scenes, outputs confirmed 1080×1920 with audio and grouped in launch collection. Illustrative phone graphics, app logo unchanged.
- [x] Owner approved all three finished Story videos and daily 9 a.m. Chicago posting, with first today as soon as ready. Nothing posted or scheduled; no Facebook promotion.
- [x] Set up manifest-only Add to Home Screen with branded phone icons, full-screen /app launch and safe-area spacing; phone launch, manifest and icons verified, no service worker; not published.
- [x] Create short branded launch video for LinkedIn, X, Product Hunt and Instagram: generated presenter from uploaded photos, verified script captions, wide 19.8s and vertical 21.1s exports, both around -14 LUFS; publishing requested.
- [x] Provide current trial sign-up link for Ricardo's Instagram story; published join page responds 200.
- [x] Fix blank-screen "Importing a module script failed": transient script-import failure; added one-time auto-reload on failed script import in __root.tsx (build OK; published site needs republish to carry it)
- [x] Beginner programs simplified: all 7 "– Beginner" starter programs got simpler exercise names (e.g. Trap Bar Deadlift → Hex Bar Deadlift) and a plain "How to do it:" line above each coach note; migration 0020 + seed JSON updated in sync; live DB verified (744/744 rows, 144 renames, library links intact); 113 tests pass. Rosa's already-assigned copies intentionally unchanged (copy-on-assign isolation).
- [ ] Offer: also simplify the workouts already assigned to clients (Rosa's current Training tab) — not done, needs owner decision since it rewrites client copies
- [x] Publish so the new check-in form goes live to clients (requested now; security scan clean, site responds 200)
- [ ] App Store question: how Ricardo can get Body By Rick onto the iPhone App Store (needs answer + owner decision on route)

- [x] Review the supplied Side Work demo: loaded home screen shows sponsor recognition, workout goals/streaks, points/rank, nutrition, workout start and event RSVP plus eight navigation sections. Other screens and real account/data behavior not tested; no app changes or publication requested.

- [x] Published the renamed Side Work app: live at https://bodybyrickfitness.com (200) with the public trial join link verified signed-out ("SIDE WORK", "Start your 14-day free trial now. No card needed."), home/sign-in/join titles and the SW mark checked on the live site, and the last dumbbell glyph on the home Plans card replaced with the SW mark. Security scan clean. The hospitality command center is a separate site outside this app (rickyland.zo.space/hospitality) and was not changed by this publish.

- [x] AI coach chat (draft only, not published): additive migration 0040 (profile, memories, threads/messages, action log, usage with 60/day cap, member-scoped workout log/plan routines), `coachChat` server function on openai/gpt-6-luna with ten tools and confirm cards, Chat tab + "What my coach remembers" screen. 604 tests/69 files pass; build OK; checked in a phone-sized browser as a test member (food log confirm, memory save/edit/delete, workout log and plan, medication reply).
- [ ] AI coach follow-ups awaiting owner decision: replacing an AI-planned workout instead of adding beside it; a form to edit coach profile settings (day cutoff, timezone) outside chat; example data file for future drafts.

- [x] Live "Talk to coach" calls (draft only, not published): GPT Live voice with the typed coach's model and tools behind it, confirm cards during calls, captions saved to chat history, no audio stored, server-checked access, 15 min/day and 10 min/call limits (migration 0042), call ends on leaving the app. 674 tests/75 files pass; production build OK. Sandbox browser opened a real session but call sound can't travel there.
- [ ] Owner to try the audible back-and-forth on his iPhone (Safari and home-screen app): greeting, interruption, food proposal + Confirm, leaving the app, microphone blocked.
