# Hand-off

_Last updated: 2026-12-25. Branch: `experimental-branch` (pushed to GitHub). `main` is unchanged._

## Database: migrations 0010-0012 are applied

Run in Supabase by the owner on 2026-12-25 (reported by the owner):

- [x] `0010_simple_payments_users.sql`: simpler payments, Users page
- [x] `0011_pedicab_fields.sql`: sidecar color, busina, ilaw
- [x] `0012_full_activity_log.sql`: full activity log, Super Administrators only

### Pending: run migrations 0013 and 0014
- [ ] `0013_pedicab_vehicle_type.sql`: lets the database accept "Pedicab" as a vehicle type. Paste it into Supabase › SQL Editor and run it.
- [ ] `0014_edit_payments.sql`: lets the encoder edit a payment. Run it the same way.
      Until then, saving a holder with vehicle type Pedicab fails with a message. Everything else works.

### Setup still to do in the app
- [ ] Give each cashier (MTO) person their own login with a full name (Users page). Shared logins make the log useless.
- [ ] Set the MPODA route on the **Associations** page (there is no built-in one).
- [ ] Fill in sidecar color, busina and ilaw for existing PODA holders.

## Rules (keep them)
- **Cashier side = `admin` role**: Pre-Registration with the automatic MTOP No., and viewing holders. Nothing else.
- **Encoder = `super_admin` role**: records payments, completes holder records, everything else.
- The cashier issues receipts in their own system. A payment in MTPFMS is only: who paid, amount,
  MTOP No. (copied from the holder), OR No. and date paid. The newest one feeds the permit.

- A payment is added automatically from the franchise record (OR No., OR date issued, Amount) when the encoder saves a holder.
  Correcting the receipt updates that payment; a new OR No. dated in another year adds a new one.
  **+ Record payment** stays for anything else.

## What is on `experimental-branch`
- `a0ada71` Holder profile page (`holder.html?id=`), global search (Ctrl+K), grouped menu,
  Report Builder with association summary, Users page, Activity Log filters and before/after details.
- `d37a881` Payments encoder-only in the database; wording fixes.
- `646fb2a` Pedicab Operator's Permit for PODA holders; `f6d17b1` fix for printing with an old cached stylesheet.
- `21b67c5` Full activity log.
- Details: README sections "Holder pages, search, report builder, users", "Pedicab Operator's Permit" and "Full activity log".

## Open decisions / notes
- **Void** on payments was kept so a wrong entry can be cancelled (payments can be edited since 0014, but not deleted). Remove it if not wanted.
- Public QR permit check (from the mockups) was **not** built.
- New logins are created in Supabase › Authentication › Users, then given a role on the Users page.
- Mockups (private to the account owner): https://claude.ai/artifact/M4dQg1QVYCiPGdNASdMKJ7
