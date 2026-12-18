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
