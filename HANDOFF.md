# Hand-off

_Last updated: 2026-12-29. Branch: `experimental-branch`. `main` is unchanged._

## Do this next
See [HANDOFF-2026-12-28.md](HANDOFF-2026-12-28.md) for the latest changes and next steps. Migrations 0016 and 0017 are already run.
Next: publish the new website version and try Pre-Registration on the live site (one tricycle, one pedicab).

On the **Payments** page, if it shows **Add … payments**, those holders have a complete receipt but no payment yet.
Check the count and total before confirming: payments can be edited or voided afterwards, but not deleted.

## Database: migrations 0010-0017 are applied

Run in Supabase by the owner on 2026-12-25 (reported by the owner):

- [x] `0010_simple_payments_users.sql`: simpler payments, Users page
- [x] `0011_pedicab_fields.sql`: sidecar color, busina, ilaw
- [x] `0012_full_activity_log.sql`: full activity log, Super Administrators only

Run by the owner (reported 2026-12-28):

- [x] `0013_pedicab_vehicle_type.sql`: "Pedicab" as a vehicle type
- [x] `0014_edit_payments.sql`: the encoder can edit a payment, and every edit is logged
- [x] `0015_offline_mtop.sql`: record MTOP numbers issued on paper; automatic numbering skips used numbers

Run by the owner (reported 2026-12-29):

- [x] `0016_offline_pre_registration.sql`: pre-registrations entered while offline can be uploaded
- [x] `0017_separate_mtop_numbering.sql`: separate MTOP numbers for tricycles and pedicabs. Do not run 0015 or 0016 again after it.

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
  A second receipt in the same year must use **+ Record payment**: changing the OR No. on the holder replaces the first one.
  Not added: a receipt with a missing OR No., date or amount, a voided OR No., or one already used by another holder.
- Raise `VER` in `js/auth.js` whenever a file in `js/` changes (now 19). This also renews the offline copy of the website.
- **Offline use (stages 1 and 2)**: records are view only; admins can pre-register offline and the number is assigned on reconnect.
  See README "Using the system without internet". Next stages: offline holder edits, offline payments.

- **Offline MTOP**: admins always get the number automatically. Only the encoder records a number issued on paper
  (Pre-Registration › Record offline MTOP). A number waiting in Pre-Registration cannot be typed on another holder.

## What is on `experimental-branch`
- `a0ada71` Holder profile page (`holder.html?id=`), global search (Ctrl+K), grouped menu,
  Report Builder with association summary, Users page, Activity Log filters and before/after details.
- `d37a881` Payments encoder-only in the database; wording fixes.
- `646fb2a` Pedicab Operator's Permit for PODA holders; `f6d17b1` fix for printing with an old cached stylesheet.
- `21b67c5` Full activity log.
- `e37d38c` Maroon and gold redesign of all pages for both roles, with browser zoom and phone layouts. The look lives in `css/ui.css`.
- `3f94465` Merge of the redesign with the December 25 work.
- `3641f5c` Payments from the franchise record, payment editing, "Pedicab" vehicle type.
- Details: README sections "Holder pages, search, report builder, users", "Pedicab Operator's Permit" and "Full activity log".

## Testing (2026-12-27)
- Passed with sample data in a Chromium browser: workflows for all roles, automatic payments, payment editing, and zoom and phone layouts.
- `0014` passed on a temporary test database (who can edit, what can change, void, delete, log entries).
- **Not tested:** the live Supabase database, `0013` against real data, photo upload, camera, CSV import, Firefox and Safari.

## Open decisions / notes
- **Void** on payments was kept so a wrong entry can be cancelled (payments can be edited since 0014, but not deleted). Remove it if not wanted.
- Public QR permit check (from the mockups) was **not** built.
- New logins are created in Supabase › Authentication › Users, then given a role on the Users page.
- Current mockup, sample data only (private to the account owner): https://claude.ai/artifact/TXfGEtH4JYJm41yFWyQyJs
- Earlier mockups (private to the account owner): https://claude.ai/artifact/M4dQg1QVYCiPGdNASdMKJ7
