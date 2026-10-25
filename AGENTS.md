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
- Data access goes through the browser client with RLS; privileged work (client invites) and AI calls live in `src/lib/coach.functions.ts` server functions. Why: RLS is the single source of client-data access control.
- Self sign-ups get the coach role via the `handle_new_user` trigger (invited users don't); invited clients get role + coach link from the invite server function. Why: roles never come from user-editable metadata.
- Session/check-in ownership, submission locking and notifications are enforced in DB triggers (`guard_session`, `guard_checkin`). Why: clients and coaches can't tamper with each other's fields.
- Check-in screenshots live in the private `checkin-photos` bucket under `{client_id}/{checkin_id}/`. Why: storage policies key off the first folder.
