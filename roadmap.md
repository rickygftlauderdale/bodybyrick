# Roadmap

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
- [ ] Rebrand "Liftbook" -> "Body By Rick" everywhere (titles, copy, join page, sign-in)
- [ ] New visual look: colors + graphics (Ricardo to pick a palette)
- [x] Rebrand "Liftbook" -> "Body By Rick" everywhere (titles, copy, join page, sign-in)
- [x] New visual look: dark Lakers purple + championship gold, gold dumbbell logo + app icon
- [x] Republish so the live site carries the new look
- [x] Whole app unified to purple/gold (landing hero now matches the rest)

## TrainHeroic-style upgrade (see approved plan)
- [x] P0 loose ends: deferred removal + undo + expiry safety net; server payment link guards; all subscription removal statuses; regression tests
- [ ] P0 signed-in removal/undo end-to-end preview check (blocked: coach test session could not be authorized; existing clients were not modified)
- [x] P0 Access fixes: coach lock, pending approval for link sign-ups, remove = plan ends at month end + offers withdrawn
- [ ] P1 Exercise library (links + private uploads), access policies, lb/kg preference and conversion tests; verify without touching existing clients
- [ ] P2 Programs → weeks → days, blocks, copy-on-assign
- [ ] P3 Training tab (week strip, move session)
- [ ] P4 One-exercise-per-screen logger, timers, PRs
- [ ] P5 Session overview, summary, History/PRs
- [ ] P6 Notifications + settings (needs: sender domain for email, reminder timing)
- [ ] P7 Chat
