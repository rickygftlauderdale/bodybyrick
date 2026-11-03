# Plan: template seed, rest/range targets, P3 Training tab

Three steps, built one at a time with a stop after each. No publishing. No P4–P7 work.

## Step 1 — Save program templates into code (data only)

- Copy the uploaded `0015_seed_program_templates.sql` byte-for-byte as the next migration (`0015_seed_program_templates`), with its journal entry, via the migration tool (file copy, never retyped).
- After applying, verify counts unchanged: 76 exercises, 54 alternates, 21 programs, 336 workouts, 2,040 blocks, 3,008 exercise rows, 7,402 sets.
- Verify `seed_program_templates` has RLS on, no anon/authenticated grants, and the seed function is not executable by public/anon/authenticated.
- Add 0015 to the PGlite test migration list (it references `user_roles`/`profiles`; fixture stubs those already) and add one test: granting coach to a test email seeds nothing.
- Estimate: ~3–5 messages of work, low credits (mostly verification).

## Step 2 — Rest and range fields on set targets

Migration `0016_set_target_ranges` (both `program_sets` and `client_sets`, all nullable):
- `rest_sec int` (>=0), `rest_max_sec int` (>= rest_sec), `rpe_max numeric` (0–10, >= rpe), `rir_max numeric` (>= rir), `duration_max_sec int` (>= duration_sec), `per_side text` in ('leg','side','arm').
- Recreate `copy_program_workout`, `assign_program` (calls copy), `duplicate_program`, `duplicate_program_workout`, `save_workout_changes` column lists, editor row validation (0013) and the started-copy guard (0014) to include the new columns.

Then `0017_normalize_template_set_targets.sql` added unchanged from your Step 2 attachment.

App:
- Shared formatter `formatTarget(set, unit)` → "8–10 reps /leg · RIR 2–3 · Rest 60–90 s", "30–45 s", "RPE 7.5–8"; parser for rest/time accepting seconds, `m:ss`, or ranges.
- Workout editor: rest (value or range), RPE range, RIR range, time range, per-side selector (none/leg/side/arm).
- Current logger and coach client-workout view show the compact target; "Last: …" hints untouched.
- Tests: parser/formatter unit tests; PGlite tests for CHECK rejections, assign/duplicate/save carrying the new fields.
- Estimate: ~8–12 messages, medium credits (largest SQL rewrite of the three).

## Step 3 — P3 Training tab

Migration `0018_p3_client_move_skip`:
- Client may UPDATE their own `client_workouts` only while link active/unexpired-leaving; trigger allows clients to change only `scheduled_date` and `status` (to/from `skipped`); sets `original_date` on first move; everything else rejected.
- Loosen the 0014 started-copy guard so `scheduled_date`/`original_date`/`status` changes pass after a session starts; all targets (blocks/exercises/sets, title, instructions) stay locked.
- PGlite tests for allowed move/skip, rejected field edits, ineligible-link denial, post-start move allowed.

Client UI:
- Training (replaces Today): header with month label ("NOV '26") + month picker, TODAY button, bell placeholder; week strip with up to 2 dots per day; tap a day to list session cards.
- Session card: program cover/name, workout title, "Moved from <date>", ••• menu (Move to another day, Skip/Unskip), Start Session (existing logger), Coach Instructions box, exercises grouped by block/section ("C1 Romanian Deadlift 3 x 10–12 · RIR 2").
- Comment on Session: stored in the existing `workout_sessions.client_comment` (creates/opens the session's comment). No new comments table.
- Bottom nav: Training / History / Chat / Library / Me. History keeps the existing history pages (already built, not a placeholder). Chat = "Coming soon". Library = existing read-only library. Me holds units, Plan, Check-ins, sign out. Coach nav unchanged.
- Estimate: ~10–15 messages, medium-high credits.

## Risks

- Step 1: the 1.5 MB SQL must pass through the migration tool intact; if the tool rejects the size, I'll stop and report rather than split or edit the file. It also contains data inserts into its own new table, which is intentional here.
- Step 2: rewriting copy/save functions risks breaking assignment — covered by PGlite tests before applying. 0017 is applied as-is; if it conflicts with 0016 column names, I stop and report.
- Step 3: loosening the started-copy guard must not reopen target edits; dates are UTC-only (no timezone shifts).
- Signed-in browser checks remain blocked unless preview sign-in is available; I'll report what wasn't checked.

## Decisions needed

1. Comment on Session: OK to reuse the existing session comment (proposed), or a placeholder?
2. Should a skipped workout still show on the strip (greyed) or disappear? Proposed: greyed with "Skipped" and Unskip.
3. Can clients move a workout into the past, or only to today/future? Proposed: any date.
