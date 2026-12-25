# Hand-off

_Last updated: 2026-12-20. Branch: `experimental-branch` (pushed to GitHub). `main` is unchanged._

## ⚠ PENDING: run migration 0010 in Supabase

**Not done yet.** The developer was out when this work was pushed, so nobody has run the SQL.

1. Open Supabase › SQL Editor for the project.
2. Make sure `0001`–`0009` are already applied (`0009` created `holder_payments` / `holder_violations`).
3. Paste and run all of `supabase/migrations/0010_simple_payments_users.sql`, in one go.
4. Tick this box and update the date above when done: `[ ] 0010 applied`

It is safe to run 0010 while `main` is still the live site: it only adds columns and functions, makes
`holder_payments.purpose` optional, and narrows who can touch payments (see below).

### Until 0010 is run
- **Do not deploy `experimental-branch` to the live site.**
- On this branch, saving a payment and opening the **Users** page show
  "The database needs an update first (run 0010)". Every other page works.
- The database still lets the cashier side (`admin`) write payments directly (old 0009 policy);
  0010 closes that.

### After running 0010, check
- As the encoder (Super Administrator): open a holder › Payments › **+ Record payment**, save one.
  The permit tab should show its OR No., date and amount.
- **Users** page lists the logins from Supabase › Authentication › Users.
- Log in as a cashier account (Administrator): menu shows only Dashboard, Franchise Holders,
  Pre-Registration; no Payments anywhere.

## ⚠ PENDING: run migration 0011 in Supabase (after 0010)

For the Pedicab Operator's Permit (branch `feature/pedicab-permit`, 2026-12-25).

1. Run 0010 first (above), then paste and run all of `supabase/migrations/0011_pedicab_fields.sql`.
2. Tick when done: `[ ] 0011 applied`
3. Refresh the app, open a PODA holder › Edit, fill in Sidecar color, Busina and Ilaw, then check the Permit tab.
4. Set the MPODA route on the **Associations** page (there is no built-in one).

It only adds three optional columns, so it is safe while the live site is in use.

## ⚠ PENDING: run migration 0012 in Supabase (after 0011)

For the full activity log (branch `feature/activity-log`, 2026-12-25).

1. Run 0010 and 0011 first (above), then paste and run all of `supabase/migrations/0012_full_activity_log.sql`.
2. Tick when done: `[ ] 0012 applied`
3. Give every person their own login with a full name (Users page). Shared logins make the log useless.
4. Check: sign in as a cashier, pre-register someone, then open Activity Logs as Super Administrator.

## Rules (keep them)
- **Cashier side = `admin` role**: Pre-Registration with the automatic MTOP No., and viewing holders. Nothing else.
- **Encoder = `super_admin` role**: records payments, completes holder records, everything else.
- The cashier issues receipts in their own system. A payment in MTPFMS is only: who paid, amount,
  MTOP No. (copied from the holder), OR No. and date paid. The newest one feeds the permit.

## What is on `experimental-branch`
- `a0ada71` Holder profile page (`holder.html?id=`), global search (Ctrl+K), grouped menu,
  Report Builder with association summary, Users page, Activity Log filters and before/after details.
- `d37a881` Payments encoder-only in the database; wording fixes.
- Details: README section "Holder pages, search, report builder, users".

## Open decisions / notes
- **Void** on payments was kept so a typo can be corrected (payments cannot be edited). Remove it if not wanted.
- Public QR permit check (from the mockups) was **not** built.
- New logins are created in Supabase › Authentication › Users, then given a role on the Users page.
- Mockups (private to the account owner): https://claude.ai/artifact/M4dQg1QVYCiPGdNASdMKJ7
