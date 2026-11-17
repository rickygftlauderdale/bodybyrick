<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Assistant food/workout saves use server-only atomic RPCs and key-bound receipts. Why: prevent partial or cross-client logs.
- Diary is available on all hosts behind existing authenticated/access guards, owner RLS, Rick-only assignments and server-only USDA keys; portion metadata is nullable and conversions shared. Why: preserve live data without inferred density.
- Public home and sign-in screens resume a server-validated saved browser session through the existing /app or billing gates; use the generated persistent client and never store passwords or bypass access checks. Why: returning users should not re-enter credentials while auth and billing remain enforced.
- Home-screen installation uses a manifest and opaque app icons only, launching the existing /app role redirect; do not add an app-shell service worker or offline caching. Why: phone-style launch must preserve billing/auth guards and avoid stale previews.
- Data access goes through the browser client with RLS; privileged work (client invites) and AI calls live in `src/lib/coach.functions.ts` server functions. Why: RLS is the single source of client-data access control.
- Invite handlers grant clients only; trial auto-activates, pay-now needs approval. Why: no metadata privileges.
- Session/check-in ownership, submission locking and notifications are enforced in DB triggers (`guard_session`, `guard_checkin`). Why: clients and coaches can't tamper with each other's fields.
- Check-in screenshots live in the private `checkin-photos` bucket under `{client_id}/{checkin_id}/`. Why: storage policies key off the first folder.
- Payments run through built-in Stripe: `src/lib/payments.functions.ts` (checkout/cancel/switch), webhook at `src/routes/api/public/payments/webhook.ts` writes `subscriptions` and marks `payment_requests` paid. Why: the webhook is the only writer of billing state, so the app never trusts the browser about payments.
- Validated trial invite signup sets one bounded 14-day deadline server-side; no prior trial/subscription allowed. Legacy pending approval remains supported. Checkout keeps it only if >48 hours remain; pay-now stays immediate. Why: no backfill, repeat trial or browser-owned deadlines.
- Restrictive has_coaching_access RLS requires an active/unexpired leaving link plus an unexpired server-owned trial, verified live checkout or coach exception; billing/profile stay accessible. Only signed checkout webhooks mark checkout_verified; sandbox never unlocks access. Why: expiry preserves history and existing paid/card-backed access.
- Coach removal persists a leaving deadline and scheduled Stripe IDs; active/trialing/past_due cancel at period end, unpaid/incomplete/paused immediately. Only due leaving links are banned and deleted by webhook or authenticated self/coach load checks, and only the coach can undo. Why: paid access survives removal requests without allowing clients to reverse them.
- Every payment server function checks the authenticated client's link before Stripe calls; pending, declined, absent, expired and leaving links cannot initiate billing changes. Why: hidden UI is not authorization and client keep/portal actions must not override coach removal.
- Subscription rows are written only by the verified Stripe webhook; removal helpers never reconcile or mutate them. Why: payment state remains provider-authoritative.
- Exercise library records use created_by ownership and normalized alternate links; only coaches write, and library/storage reads require an active or unexpired leaving coach-client link. Why: future client-created exercises can be added without changing ownership columns or exposing another coach's data.
- Exercise videos are private, owner-prefixed files with video MIME enforcement and a bucket size cap; browser playback uses short-lived signed URLs and replaced files are cleaned up only after a successful save. Why: uploads remain access-controlled and failed edits preserve the existing demo.
- A coach-authorized server function applies fixed exercise-video bucket MIME/size settings before uploads; only that configuration uses privileged storage access, while all file operations use browser RLS. Why: bucket configuration requires elevated access and storage preflight inserts may have no MIME metadata yet.
- Session weights remain canonical kilograms; shared unit helpers convert input and viewer-specific output, half-unit display rounding never rewrites untouched canonical weights, and AI derives units from the authenticated viewer's profile. Why: unit preferences must not corrupt historical results or mix units across coaching views.
- Programs own weeks/days, blocks, library-linked name snapshots and per-set prescriptions; assignment uses one authenticated Postgres transaction to make independent client copies, with nullable SET NULL source references. Why: subsequent program/library edits or deletion must not rewrite scheduled workouts or logs.
- Workout editors compute row-id diffs and save them atomically through an RLS-enforced SQL function; unchanged rows and canonical targets are untouched. Why: saves retain identity and cannot partially replace a workout.
- The transitional logger reads client copies and stores nullable client-set links plus timed results; legacy tables remain deprecated and preserved. Why: P2 must work with the existing logger and review without implementing later phases.
- P2 database regression tests run the actual migrations in isolated PGlite, never against production client data. Why: assignment/deletion isolation and permission rules can be tested without modifying existing clients.
- Clients change only scheduled_date and assigned/skipped status on their own copies, enforced by `guard_client_workout_edit`; original_date keeps the first date and started copies stay prescription-locked. Why: moving or skipping must never alter targets or logs.

- Client chrome uses AppShell tokens including portals; logger state preserves canonical saves. Ricardo-only self view keeps coach identity and RLS, defaults /app to coach. Why: presentation never grants access.
