# Body By Rick — TrainHeroic-style upgrade plan

Keeps: purple + gold branding, coach/client roles, Stripe plans/trial/session offers, nutrition check-ins, all existing data (1 coach, 3 clients, 0 templates, 0 sessions — so the migration risk is low).

## Recommended order (each phase can be published on its own)

```text
P0 Access fixes ─► P1 Exercise library + units ─► P2 Programs & copy-on-assign
   ─► P3 Training tab ─► P4 New logger ─► P5 Overview/summary + History/PRs
   ─► P6 Notifications+settings ─► P7 Chat
```
You can publish P0, P1, P6 and P7 independently. P2–P5 build on each other: publish each one only after the one before it is live. P3 and P4 can be done in either order once P2 is live.

---

## Phase 0 — Access & safety fixes (S, ~3–5 messages)
**You:** you're the only coach. New people from the share link show as "Pending" with Approve / Decline buttons. Removing a client also cancels their plan and withdraws their open session offers.
**Clients:** after joining from the link they see a "Waiting for Coach Rick to approve you" screen. Their 14-day trial starts when you approve.
- Screens: the sign-in page loses "I'm a coach — sign up". The dashboard gets a "Pending requests" section. The client's pending screen is shown from `/app`.
- Data: add `coach_clients.status` (`pending|active|declined`, default `active` so the 3 existing clients stay active). `joinByInvite` creates new links as `pending`.
- Triggers/RLS: change `handle_new_user` so it never gives the coach role. The coach role becomes an allow-list (your user id only, kept in a `coach_allowlist` table). Clients can't change `status`. Data access for pending clients only lets them read their own profile.
- Remove flow: the server function checks the coach, cancels the Stripe subscription right away (no prorated refund unless you say so), deletes pending `payment_requests`, then unlinks and bans as today.
- Risks: someone mid-checkout during approval. Fix: hide the Plan tab until they're approved.

## Phase 1 — Exercise library + lb/kg (M, ~5–8)
**You:** a Library tab with search, Recent, All / My Exercises, and Create New Exercise (name, video link from YouTube/Vimeo or an upload, cues, alternate exercises, how it's tracked: reps/weight, time, or reps only).
**Clients:** pounds by default, with a kg switch on the Me screen.
- Data: `exercises` (coach_id, name, video_url, video_path, instructions, tracking_type, created_at, last_used_at). `exercise_alternates` (exercise_id, alternate_id). `profiles.unit` (`lb|kg`, default `lb`). Weights are stored in kg; the app converts them for display (1 lb = 0.45359237 kg), rounded to 0.5.
- Storage: a private `exercise-videos` bucket. Signed-in clients of the coach can read it.
- RLS: the coach manages their own exercises. Clients can read their coach's exercises (`coach_of(auth.uid())`).
- Tests: lb↔kg conversion and rounding.

## Phase 2 — Programs → Weeks → Days, blocks, copy-on-assign (L, ~10–15)
**You:** build a Program (e.g. "Physique") with weeks and days, labelled "Week N Day N". Each workout has its own coach instructions. Exercises sit in lettered blocks (A, B, C1/C2 superset) with a section type (Strength/Power, Hypertrophy, Conditioning, Warm-up, Mobility). Each exercise has per-set prescriptions. "Assign to client" asks for a start date. You can edit one client's copy of a workout without changing the program.
**Clients:** nothing visible until P3/P4. The current logger keeps working on the new data.
- Data (new):
  - `programs` (coach_id, name, description, avatar).
  - `program_workouts` (program_id, week, day, title, instructions).
  - `program_blocks` (workout_id, position, label like "C", section_type, kind straight|superset|circuit).
  - `program_exercises` (block_id, position, exercise_id, name snapshot, notes).
  - `program_sets` (exercise_id, set_number, reps_min, reps_max, duration_sec, target_weight_kg, pct_1rm, rpe, rir, note).
  - Client copies in the same shape: `client_workouts` (client_id, coach_id, source_program_workout_id nullable, scheduled_date, original_date, title, instructions, status), `client_blocks`, `client_exercises`, `client_sets`.
- Existing tables: `workout_templates` and `template_exercises` become single-week, single-day programs. "8-10" is read as reps_min 8 / reps_max 10; anything that can't be read goes into a note. `assignments` become `client_workouts`. `workout_sessions` gains `client_workout_id`, and `session_sets` gains `client_set_id` (nullable). The old tables are marked deprecated, not dropped. There are 0 templates and 0 sessions now, so the backfill is close to empty.
- Copying: one server-side database function `assign_program(program, client, start_date)` writes every copy in a single step. Logs only point at client copies, so editing or deleting a program never touches anything already scheduled or logged. The ON DELETE CASCADE from template to assignments is no longer used.
- RLS: the coach has full access to programs and to copies for their own clients. Clients can read their own copies and update only `scheduled_date` (via P3).
- Template editor: saving edits rows in place by id instead of deleting and re-inserting everything.
- Risks: this is the biggest UI piece (a builder that has to work on a phone). Re-assigning a program to the same client makes new copies; the existing ones stay.
- Tests: reading "4-7", "12", "00:21"; dates from start_date + week/day.

## Phase 3 — Training tab (M, ~5–7)
**Clients:** a header with month ("NOV '26" + month picker), a TODAY button and a bell with an unread count. Below it a week strip with dots (one per session, up to 2). Tap a day to see its session cards: program avatar and name, workout title, "Moved from <date>", a ••• menu (Move to another day, Skip), Start Session, Comment on Session, a Coach Instructions box, and the exercise list grouped by block and section ("C1 Romanian Deadlift 3 x 13", "E Vacuum 5 x 00:21").
- Bottom nav: Training, History, Chat (P7; hidden until then), Library (read-only for clients), Me (units, plan, check-ins, sign out). The Plan and Check-ins pages move under Me.
- Moving a session: the client changes `scheduled_date`, and `original_date` is set on the first move. A trigger stops clients from changing any other field.
- Client "Add Exercise" and the floating + (an extra exercise added to today's session) need a decision — see Q4.

## Phase 4 — New logger (L, ~10–14)
- One exercise per screen with progress dots, Back / Next, a session clock (from `started_at`), and live total reps and total weight lifted.
- Each exercise shows: the video thumbnail, the target, Working Max (estimated 1-rep max with the Epley formula: weight × (1 + reps/30), best from the last 90 days), and Last time (tap for full history). Your note is highlighted, followed by the instructions and alternate exercises (the client can swap to one; the swap is recorded on the log).
- Set table: Set | Reps (target shown faintly) | Weight | check mark. "Check all" button, − Set / + Set, an exercise note, and timed sets with a stopwatch. A rest timer (preset times, vibrates on phones that support it).
- PR trophies: a trophy when the weight beats the best ever for that rep count (e.g. "15RM"), worked out from the client's earlier logs. Stored in `personal_records` (client_id, exercise_id, reps, weight_kg, session_id, achieved_at), filled in by a trigger when the session is submitted, so records only become official on submit.
- Data: `workout_sessions` gains `started_at`, `finished_at`, `intensity` (1–10). `session_sets` gains `completed`, `duration_sec`, `client_exercise_id`, `swapped_exercise_id`. Saving keeps the current upsert-as-you-go approach, keyed by `client_set_id`.
- Tests: Epley, PR detection, totals, lb/kg.

## Phase 5 — Overview card, summary, History (M, ~6–8)
- Session card in progress or done: blocks x/y, minutes, intensity /10, total lb, and "View Summary & Insights". When done it shows target (struck through) vs actual, e.g. "15,15,10,7,7 @ 27.5…lb".
- After Finish: you rate intensity, then see a summary (time, total weight, sets, new PRs). You still get a notification, and your feedback plus AI draft works as it does now.
- History tab: past sessions, history for each exercise (best set and estimated max over time as a simple chart), and the PR list. Check-ins stay next to the history on your client page.

## Phase 6 — Notifications + settings (M, ~4–6)
- New messages: "Coach Rick programmed a new session for you!" (when you assign or edit); "Finish logging your session?" (started more than 3 hours ago and not submitted, or a session from yesterday not started). Mark All As Read. A Notification Settings screen with an on/off switch per type.
- Data: `notification_preferences` (user_id, type, in_app, email). Reminders run on a scheduled job every hour that calls a protected app endpoint, with a check so nobody gets the same reminder twice.
- Feasibility: **in-app works now. Email works** with the built-in app emails (they need a sender domain you own, e.g. bodybyrick.com). **Push notifications** on iPhone only work if the client adds the app to their home screen (iOS 16.4+), and setup is more involved. I'd leave push for later and use in-app + email.

## Phase 7 — Chat (M, ~5–7)
- 1:1 chat between you and each client, with live updates, an unread badge on the Chat tab, and a list of all clients' chats for you. Text first; photos optional (private storage).
- Data: `messages` (coach_id, client_id, sender_id, body, created_at, read_at). Live updates are on, and RLS lets only the two people in the chat read it. Only you and active clients can send.

---

## Rough total
About 50–70 messages. The large phases (P2, P4) may each need a few follow-up rounds after you test them.

## Decisions I need from you
1. Coach lock: allow only your account, or keep a hidden way to add an assistant coach later?
2. Declined sign-ups: just block them, or also delete their account?
3. Removing a client: cancel the plan immediately with no refund, or let it run to the end of the paid month?
4. Can clients add their own exercises to a session (the + button), or only log what you programmed?
5. Videos: links only (YouTube/Vimeo, simpler) or uploads too (uses storage)?
6. Do you want % of max / RPE / RIR as fields, or just a free-text note per set?
7. Email notifications: do you own a domain (e.g. bodybyrick.com) to send from?
8. Reminder timing: how long after a missed or unfinished session should the "Finish logging" reminder go out?
