# MTPFMS: multi-page demo

The original single-file demo (`spec/ui-demo.html`) split into one HTML file per page,
with shared `css/` and `js/app.js`. Data is still the demo's browser `localStorage`
(Supabase comes next), so this is a structural step only.

## Run it
Serve the folder (opening files directly can break URL/localStorage handling in some browsers):

    python3 -m http.server 8000     # then open http://localhost:8000

Or push it to GitHub Pages as-is.

## What changed from the demo
- Each menu item is its own file and URL (`dashboard.html`, `toda.html`, `holders.html`, ...). Refreshing stays on the same page.
- Search, filters, sort and page number are kept in the URL query string, so a refresh keeps your filtered view.
- The demo role (Super Admin / Admin / Viewer) is remembered across pages. A role that can't see a page is sent to its first allowed page.
- Logo moved to `assets/logo.jpg`; styles to `css/`; all logic to `js/app.js`.
- Register, Edit, Import and the profile are still pop-ups (they become pages in the rebuild; see `spec/PAGE-MAP.md`).
- Vehicle Registry and Associations have no page: they were not in any role's menu in the demo.
"# toda-sb"

## Payments, violations, associations
**Run `supabase/migrations/0009_payments_violations_associations.sql` in the Supabase SQL editor first** (after 0001-0008).
Until it is run, the app still loads, but the new pages stay empty and saving a payment or violation fails.

- **Payments** (`payments.html`): every receipt (date, OR No., purpose, amount, franchise year). Record one from a holder's page with **+ Record payment**. Collections report by month, purpose and association, plus a list of operators with no franchise/renewal fee recorded for the year. Mistakes are voided with a reason, never deleted.
- **Violations** (`violations.html`): record from a holder's page with **+ Record violation**. Settling asks for the fine's OR No. and adds a "Violation fine" payment. **Open violations block renewal.**
- **Associations** (`associations.html`): president, contact, officers and authorized route. The permit's route now comes from here (falls back to the old hard-coded list). Only a Super Administrator can add or rename one.
- **Dashboard**: "Collected this month" and "Open violations" cards, and 12-month trend charts (collections, renewals, violations).
- **Permanent delete** is refused for a holder with any payment or violation (0009 replaces `delete_holder`).
- Menu: Super Administrator only, like the other management pages on this branch. The database (RLS) allows admin and super_admin.
- Code: `js/features.js`, loaded between `js/db.js` and `js/app.js`. These writes go straight to the database, which writes the Activity Log entries.

## Holder pages, search, report builder, users (experimental branch)
**Run `supabase/migrations/0010_simple_payments_users.sql` in the Supabase SQL editor first** (after 0001-0009).
Until it is run, recording a payment and the Users page show "The database needs an update first".

- **Holder profile page** (`holder.html?id=…`): each holder has their own page instead of a pop-up, with tabs:
  Overview, Permit, Payments, Violations and History. The tab is in the URL, so a link or a refresh opens the same tab.
  Renew, Transfer, Archive and the payment/violation forms open at the top of the page. **Print permit** still prints two copies.
- **Payments are simpler**: the encoder (Super Administrator) records each payment; the cashier side (Administrator) only does
  pre-registration and gets the automatic MTOP No. MTPFMS records only who paid,
  the amount, the MTOP No. (copied from the holder) and the OR No. / date. The newest payment's OR No., date and amount
  go on the permit. Voiding a wrong entry is still possible (it stays on record, marked voided).
- **Payments come from the franchise record**: when a holder is saved with an OR No., OR date issued and Amount, the payment is added
  automatically (payer, MTOP No., amount, OR No., date). It is added once per OR No. Correcting the receipt on the holder
  updates that same payment. Only a new OR No. dated in another year (a renewal) adds a new payment. Not added: a voided OR No.,
  one already used by another holder, or an incomplete receipt. For holders saved earlier or imported by CSV, use **Add payments** on the
  Payments page.
- **Edit a payment** from the holder's Payments tab (**Edit**): payer, amount, MTOP No., OR No. and date. When it is the receipt on the
  permit, the permit changes too. The Activity Log keeps the old and new values. A voided payment cannot be edited.
  Needs `supabase/migrations/0014_edit_payments.sql`; until it is run, editing shows a message and the payment does not change.
- **Global search** in the header (Ctrl+K or /): holders by name, MTOP, plate or OR No., payments by OR No. or payer,
  and page names. Arrow keys and Enter open the result.
- **Menu groups**: Overview, Registry, Monitoring, Finance, Reports, Administration. Click a group name to fold it;
  the browser remembers. The group of the open page always shows.
- **Report Builder** (`report-builder.html`): pick the data (association summary, franchise holders, payments,
  violations, renewals), the period, filters and columns; print / save as PDF or export CSV. Presets are saved in the browser.
  The association summary shows operators, drivers, total paid, renewed-on-time rate and open violations per association.
- **Users** (`users.html`, Super Administrator): create the login in Supabase › Authentication › Users, then give it a role
  here. Roles can be changed and access turned off (the account stays, its log entries stay). Nobody can change their own role,
  and at least one active Super Administrator always remains (the database enforces both).
- **Activity Logs**: filter by type, person and dates; "What changed" shows the old and new values. "Load older entries"
  reads 500 more at a time.
- Code: `js/pages.js` (loaded between `js/features.js` and `js/app.js`).

## Design system
- `css/themes.css` holds the colours. The default theme (`maroon-gold`) is deep maroon, burgundy, champagne, warm ivory and restrained gold.
- `css/ui.css` holds the shared tokens (radius, shadows, glass, neumorphic surfaces) and the look of every component. Change the look there, not page by page.
- `css/ui.css` is loaded with `media="screen"`, so printed permits, notices and reports are not affected by it.
- The sidebar is drawn by `mtNav` in `js/auth.js` for every page. The other themes and dark mode in Customization still work.
- Charts use `--series-a` (TODA) and `--series-b` (PODA). The gold is deeper than the accent gold so thin lines stay readable; keep the same colour for the same group in every chart.
- Page titles get their round icon from `mtPageIcon` in `js/auth.js`, which reuses the menu icon.
- Browser zoom: section 15 of `css/ui.css`. Wide pages (zoomed out, large monitors) get more columns and a gentle enlargement; 761-1100px starts with the icon-only sidebar; 760px and below uses the drawer.

## Pedicab Operator's Permit (PODA)
**Run `supabase/migrations/0011_pedicab_fields.sql` in the Supabase SQL editor** (after 0001-0010).
Until it is run, everything else works; only Sidecar color, Busina and Ilaw cannot be filled in, and the permit shows "—" for them.

- PODA holders now show and print the **Pedicab Operator's Permit** (design: `spec/pedicab-permit.png`). TODA holders keep the tricycle permit.
- The permit prints Bike color (the existing Color field), Sidecar color, MTOP No., Busina and Ilaw.
- The add/edit form shows these fields for PODA and hides Plate, Chassis and Engine No. Values already saved in the hidden fields are kept.
- Vehicle type has a **Pedicab** option. It needs `supabase/migrations/0013_pedicab_vehicle_type.sql`; until that is run, saving a holder as Pedicab shows a message and nothing is saved.
- CSV import and export have three new optional columns at the end. Old import files still work.
- Data Quality no longer lists a missing plate for PODA holders.
- MPODA has no built-in route: set it on the **Associations** page, or its permits print "—".

## Full activity log
**Run `supabase/migrations/0012_full_activity_log.sql` in the Supabase SQL editor** (after 0001-0011).
Until it is run, the app works as before, but sign-ins, printing, exports, viewed records and pre-registrations are not saved in the log.

- Every account's activity is logged with the person's name, role, date and time: sign in/out, pre-registrations, holder changes,
  chassis number changes (not the number itself), payments, violations, associations, user access, printing, exports, imports,
  and records opened by cashier and viewer accounts.
- Only Super Administrators can read the log. The database refuses everyone else, not only the menu.
- Entries are written only by the database, under the signed-in account. No account can add a fake entry, or edit or delete one, through the app.
- Not covered: failed sign-ins (see Supabase › Logs), closing the browser without pressing Logout, and changes made in the Supabase dashboard
  (logged as "System"). "Printed" means the print window was opened.
- `VER` in `js/auth.js` must be raised when a file in `js/` changes, so browsers do not mix old and new files.

## Separate MTOP numbers for tricycles and pedicabs
**Run `supabase/migrations/0017_separate_mtop_numbering.sql` in the Supabase SQL editor** (after 0016), **before** publishing this version of the website.
The older website keeps working after 0017 (its numbers count as Tricycle). This version cannot pre-register until 0017 is run.
Do not run 0015 or 0016 again after 0017.

- Tricycles (TODA) and pedicabs (PODA) are numbered separately, each from 001 every year. The same number can exist once in each type.
- **Pre-Registration** shows two tables side by side (stacked on narrow screens). Admins type the name in the table of the right type.
- **Complete registration** opens the form with the type already set. **Record offline MTOP** asks for the type.
- The holder form, CSV import and Data Quality compare MTOP numbers within one type only. In a CSV, a driver whose operator is given by an
  MTOP No. that exists in both types also needs the Type of franchise.
- A transfer between TODA and PODA is refused while the other type already uses that number.
- An offline entry typed before this version has no type and is uploaded as Tricycle.

## MTOP numbers issued while offline
**Run `supabase/migrations/0015_offline_mtop.sql` in the Supabase SQL editor** (after 0001-0014).
Until it is run, recording an offline number shows a message and nothing is saved.

- Admins still get the MTOP No. automatically. They cannot type one.
- When the system or internet is down, the number is given out on paper. Later a Super Administrator opens
  **Pre-Registration > Record offline MTOP** and enters the name, the 3-digit number and the date it was given out. Admins see it marked "Manual".
- An MTOP No. typed directly on the holder form is listed there too, as "Manual" and Completed, when the holder is saved.
  Correcting the number on the holder corrects the entry. CSV imports, holders saved before 0015, and numbers outside
  1 to 999 are not listed.
- **Complete registration** then works as usual.
- Automatic numbering takes the next free number and skips used ones. One high number no longer makes it jump ahead.
- A number that is taken, discarded, or waiting for someone else in Pre-Registration is refused.
- Tip: give paper numbers from a high range (for example 901 and up), so they cannot clash with automatic numbers
  issued before the paper ones are encoded.

## Using the system without internet (stages 1 and 2)
Viewing needs no SQL. Works on https (GitHub Pages) or `localhost`, not when a file is opened directly.

- Each person must open the system once while online and signed in on that computer. After that it also opens without internet
  and shows the last records loaded there, with a yellow "Offline" bar and the date they were saved.
- **Records are view only.** Adding or editing holders, payments and every other save except pre-registration are turned off while offline. If the connection drops while a
  form is open, the form stays open and can be saved when the internet is back.
- **Pre-registration works offline** (Administrators; run `supabase/migrations/0016_offline_pre_registration.sql` first, after 0015). The name is
  kept on that computer under "Waiting for the internet", marked "Number pending". When the internet is back and the system is open, it is uploaded
  by itself and gets the next MTOP No. An entry is never registered twice, even if the connection drops while sending.
  - The number belongs to the year in which the entry is **uploaded**, and the Activity Log shows the upload time.
  - Waiting entries stay on the computer after logout and are uploaded the next time the same person signs in there. Clearing the browser's data deletes them.
  - Until 0016 is run, online pre-registration works as before, and offline entries wait with a message.
- When the server answers again, the page reloads by itself with live records (not while a form is open).
- Not available offline: signing in, photos, the Users list and older log entries. Viewing, printing and exporting while offline are **not** in
  the Activity Log.
- Privacy: the saved copy holds names, addresses and phone numbers, unencrypted, in that browser. It holds only what that person's role may see, and is
  removed on logout (names still waiting to be uploaded stay). Use it on office computers only, and log out on shared ones. Access that was turned off takes effect on that computer
  the next time it is online.
- Code: `sw.js` keeps the website files, `js/offline.js` keeps the records and blocks saving. A new function that saves something must be added to
  `ACTIONS` or `WRITES` in `js/offline.js`. A new page or file must be added to `FILES` in `sw.js`.
