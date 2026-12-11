# ShiftNovi handover

Handover from the current developer to the incoming team, **5 Dec 2026**. Read this first, then `README.md` (setup) and `../docs/lead-feedback/FEEDBACK_2026-12-01_LEAD.md` (the lead's requirements and their status). The project-level handover (what's done, what's left, questions for Sir Asad, how to continue with Claude) is `../docs/PROJECT_HANDOVER.md`.

ShiftNovi is workforce management for Australian businesses: people, rostering, attendance (ZKTeco terminals, browser/mobile geofence, NFC later), timesheets, leave, documents and forms, billing. It is a multi-tenant SaaS on Next.js 16 and PostgreSQL.

---

## 1. Where things stand

| | |
|---|---|
| Branch | `feature/foundation` (all work is here; `master` only has the initial commit) |
| Last commit | `c4360d5` Payroll tab and company payroll mapping |
| Uncommitted | Nothing finished is uncommitted. Work in progress is listed in §8. |
| Remote | GitHub: `https://github.com/sovanza-inc/ShiftNovi` (private). Work on `feature/foundation`; `master` only has the initial commit. |
| Lead's feedback | About 40% of the 1 Dec 2026 spec is built (by effort). The pay rules engine, NFC, native apps, payroll integrations and several modules remain. |

### Built and committed

| Area | What works | Code |
|---|---|---|
| Foundation | Tenancy with row-level security, roles (admin, manager, employee, super admin), audit log, notifications, reports with CSV export | `src/db`, `src/lib/*` |
| ZKTeco terminals | PUSH protocol endpoints, device commands, terminal simulator | `src/app/iclock`, `src/lib/zk`, `scripts/zk-sim.ts` |
| Roster | Weekly grid, shift editor, copy last week, publish, open-shift claims; blocks shifts on leave, unavailability and blocking work restrictions | `src/app/(app)/roster` |
| Timesheets | Pay-period list, detail, punch edits with reason, approve, lock/unlock, exceptions | `src/app/(app)/timesheets`, `src/lib/timesheets` |
| Leave | Requests, approvals, calendar, roster overlay | `src/app/(app)/leave`, `src/lib/leave` |
| Staff web (`/me`) | Clock in with map and geofence, my roster, open shifts, timesheets, leave, profile & privacy, my documents, my forms | `src/app/(app)/me` |
| Navigation | Grouped sidebar (Workforce / Operations / Admin / Insights), plan-based module visibility, account menu, Customise Sidebar | `src/lib/nav.ts` |
| People | List with filters, Add Person by type, 7 horizontal profile tabs. Personal, Employment, Availability, Clock-In & Access and Payroll are built to the spec where possible; Pay Conditions has the base rate only | `src/app/(app)/people`, `src/lib/people` |
| Sign-up & plans | Sign-up (bright-blue palette), 3 plans with set-up pages, live pricing, checkout, free trial (Mobile), Billing page, GST tax invoices | `src/app/signup`, `src/lib/billing`, `src/app/(app)/billing` |
| Set Up Guide | 5-step guide on the dashboard, inline organisation step (ABN checksum, logo) | `src/app/(app)/dashboard/setup-*`, `src/lib/setup-guide.ts` |
| Admin 2FA | Admins and super admins confirm sign-in by SMS, email code or authenticator app (TOTP with QR); Settings → Security | `src/lib/auth/mfa.ts`, `src/lib/auth/totp.ts`, `src/app/login/verify` |
| Documents | Per-person documents: categories, versions, expiry, verification, e-signature, acknowledgement, confidential (admin-only), logged downloads, expiry reminders job, staff My documents | `src/lib/documents`, `src/app/(app)/people/document*`, `src/app/documents/[id]`, `scripts/document-reminders.ts` |

### Added 9 Dec

| Area | What works | Code |
|---|---|---|
| Expenses (Mobile and ZKTeco plans) | Staff **My expenses**: submit a claim (category, amount, date, shop, what for, up to 5 receipts as JPG/PNG/HEIC/PDF), history, withdraw while awaiting approval; exact duplicates (same person, category, amount, date) are refused unless the earlier one was rejected or withdrawn. Managers and admins **Expenses**: list filtered by status, person and pay period, claim page with receipts, approve or reject (reason required to reject); both sides are notified and audited. Settings → Expenses holds the categories (8 standard plus custom). The person's Payroll tab shows approved claims for the pay period with a View Expenses link. Amounts are stored in cents | `src/lib/expenses`, `src/app/(app)/expenses`, `src/app/(app)/me/expenses`, `src/app/(app)/settings/expenses`, `src/app/expense-files`, migrations `0037`–`0038` |
| Mileage (Mobile and ZKTeco plans) | Staff **My mileage**: enter a trip (date, from, to, purpose, personal or company vehicle, registration, kilometres or odometer start and finish, up to 5 odometer photos). Distance comes from the odometer when no kilometres are typed. Personal-vehicle trips are reimbursed at the rate stored on the trip when it was submitted (default 88 cents per km is a placeholder: the admin must confirm the real rate in Settings → Mileage); company-vehicle trips are recorded and paid nothing. Duplicate trips are refused. Managers and admins **Mileage**: list filtered by status, person and pay period, trip page with photos, approve, ask for changes or reject (reason required for the last two); review warnings (long trip, odometer mismatch, big day, far above the person's usual, missing photo) never reject anything. Withdrawing a trip sent back for changes lets the person resubmit. The Payroll tab shows approved trips, km and reimbursement with View Mileage (no Add Mileage button, per spec); mileage is not counted in Expenses. Distances are stored in tenths of a km, money in cents | `src/lib/mileage`, `src/app/(app)/mileage`, `src/app/(app)/me/mileage`, `src/app/(app)/settings/mileage`, `src/app/mileage-files`, migrations `0039`–`0040` |
| Tasks (Mobile and ZKTeco plans) | Managers and admins **Tasks**: create a task (title, instructions, optional due date, checklist of up to 20 items) and give it to one person or to everyone active in a team; each person gets their own copy so each is ticked, submitted and reviewed separately. List with open / overdue / awaiting review / completed counts and status filters. Review page shows the checklist, note and photos; Complete, Send back (reason required) or Cancel task. Staff **My tasks**: to-do list with due badges and progress, task page with instructions, tick-box checklist, up to 8 photos, a note, Save progress and Submit for review (every item must be ticked); sent-back tasks show the reason and can be resubmitted; finished tasks move to History. People are notified at each step and every step is audited | `src/lib/tasks`, `src/app/(app)/tasks`, `src/app/(app)/me/tasks`, `src/app/task-files`, migrations `0041`–`0042` |
| Messaging (Mobile and ZKTeco plans) | Managers and admins **Messaging**, staff **Messages**: conversations list with unread markers; **announcements** (managers and admins post to everyone or a team; read-only for all, the sender sees how many have read it); **direct messages** (two people share one conversation; replies in place); **team chats** (one per team, members synced from the team each time it is opened, staff can only open their own team's). Settings → Messaging sets what staff may do: direct messages off / managers and admins only (default) / anyone, and whether staff can post in team chats; managers and admins can always message and announce. Recipients are notified in-app. Messages are plain text, up to 2,000 characters | `src/lib/chat` (not `src/lib/messaging`, which is the email/SMS delivery layer), `src/components/messaging`, `src/app/(app)/messaging`, `src/app/(app)/me/messages`, `src/app/(app)/settings/messaging`, migrations `0043`–`0044` Replies can carry up to 3 attached files (PDF, image, Word or Excel, 10 MB each; migrations `0055`–`0056`), opened only by people in that conversation. |
| Production (Mobile and ZKTeco plans) | Settings → Production (admin): activities, each with what is counted (rooms, boxes, jobs...) and an optional rate in dollars per unit (up to four decimals); changing a rate only affects later records, hide or show an activity. Staff **My production**: record work (activity, date, quantity to two decimals, job or task reference, note, up to 5 evidence files), history, withdraw while awaiting approval; exact duplicates refused. Managers and admins **Production**: list filtered by status, person and pay period with approved quantity and earnings, record page with evidence, approve or reject (reason required to reject), a prompt when a quantity is far above the person's usual. Earnings are quantity × the rate kept on the record. The Payroll tab shows approved records and earnings for the pay period, with quantities kept separate by unit, and View Production; no entry or approval on the Payroll tab, per spec. Quantities are stored in hundredths, money in cents | `src/lib/production`, `src/app/(app)/production`, `src/app/(app)/me/production`, `src/app/(app)/settings/production`, `src/app/production-files`, migrations `0045`–`0046` |
| Payroll (`/payroll`, admin) | Pick a pay period (opens on the last finished one). Shows who is ready, who is blocked and why (no payroll ID, mapping needed, timesheet not approved), and the totals. "Export payroll data" saves a CSV (hours, leave, expenses, mileage, production earnings) and marks the approved expenses, mileage and production it contained, so nothing goes out twice; a second export for the same period carries only what is new, never the hours again. Past exports can be downloaded again, marked **paid** once payroll has processed them (final: a paid export can't be changed or voided), or **voided** while unpaid (what it contained becomes available to export again). Audit-logged. Everyone is considered, not just people with time data. No provider is connected, so the CSV is for manual import into Xero, MYOB or QuickBooks. Provider integrations are still to do. |
| Visitors (ZKTeco plan) | Visitor register at `/visitors`: register an expected visitor (name, company, phone, reason, date, who they are visiting, site), check in and out, cancel. The host is notified when the visit is registered and when the visitor arrives. Shows who is on site, expected today and visited today. Audit-logged. A printable visitor badge (`/visitors/<id>/badge`) is available for expected and on-site visitors. Not yet: a self-service check-in screen at the front desk, ZKTeco device integration. |

### Added 5–7 Dec

| Area | What works | Code |
|---|---|---|
| Forms | Admin Forms module (Mobile and ZKTeco plans): template builder (15 field types, required, conditional questions, versioning), publish/archive, assignment (people, role, site, team, employment type, everyone; once/daily/weekly/monthly), on-demand forms (incident/hazard), review (approve, reject, ask for changes), staff My forms (draft, submit, signature pad, photo/file, location), profile Documents & Forms → Forms sub-tab | `src/lib/forms`, `src/app/(app)/forms`, `src/app/(app)/me/forms`, `src/components/forms`, `src/app/form-files`, migrations `0024`–`0025` Assignments can also be triggered from the roster (before each shift, after each shift, before a first shift at a site), and a form can need two approvals (manager or admin, then a different admin). |
| Clock-In & Access | Mobile access on/off, email/SMS invitations (resend, revoke, automatic app status), clock-in settings (organisation default or custom per person: GPS, geofence, photo, offline per clock-in/out, allow breaks), mobile module permissions by plan and person type, Access History. Browser clock-in follows these settings. Mobile Apps module (Operations) holds the organisation defaults and the outside-geofence rule | `src/lib/mobile`, `src/app/(app)/people/access-*`, `src/app/(app)/mobile-apps`, `src/components/mobile`, migration `0026` |
| Documents extras | Document requests (ask a person to upload, then review: accept or reject; staff upload from My documents), Documents report with status/category filters and CSV, Excel and PDF export (dependency-free writers in `src/lib/reports/export.ts`), required documents for rostering (Settings → Documents: scope all/site/role, warn or block; enforced when saving a shift, publishing a week, claiming and approving open shifts), bulk upload (up to 20 files, one server action per file) | `src/lib/documents/{requirements,compliance}.ts`, `src/app/(app)/people/{document-request-actions,bulk-upload-form}`, `src/app/(app)/roster`, `src/app/(app)/settings/documents`, migrations `0028`–`0031` |
| Payroll tab | Integration status, payroll employee ID, export eligibility and exclusion, pay categories with rates from Pay Conditions and mappings (company defaults in Settings → Payroll mapping, per-person overrides, statuses, audit), exports blocked while a category needs mapping. Production, Expenses, Mileage and Payroll History sections are placeholders until those modules / a payroll provider exist | `src/lib/payroll`, `src/app/(app)/people/payroll-*`, `src/app/(app)/settings/payroll`, migration `0027` |

---

## 2. Access you need

Secrets are **not** in the repo. Ask the previous developer for these, and share them only through a password manager, never in chat or git:

- **`CREDENTIALS.local.md`** (git-ignored, in the project root): dev logins, database credentials, `AUTH_SECRET`, tunnel details, the list of services still needed.
- **SSH key `~/.ssh/shiftnovi_dev`**: only allows the database tunnel to the dev server.
- **`.env.local`**: copy `.env.example` and fill in from the credentials file.
- **Canva spec** (Sovanza admin Canva account), **Figma file** `d778wM0nNXzHCRFk6tNlMZ`.

### Rules for the shared server (important)

The dev database runs on the **shared Sovanza VPS**, alongside other projects.
- Never restart PostgreSQL, never open port 5432 to the internet, never touch other databases.
- Connect only through the SSH tunnel (`localhost:5433`).
- The VPS root and aaPanel passwords were shared in chat earlier and **should be rotated** by whoever owns the server.
- There is **no production deployment** yet.

---

## 3. Running it

Follow `README.md`: tunnel → `.env.local` → `pnpm install` → `pnpm db:migrate` → `pnpm db:seed` → `pnpm dev` (http://localhost:3100).

Seeded logins use the dev password in `README.md` / `CREDENTIALS.local.md`.

Things that will surprise you:
- **Admins must verify sign-in.** Asad (admin) and the super admin get a "Verify your sign-in" step. Email and SMS aren't connected, so **in development the code is shown on the page** (choose "Email verification code"). This never happens in production. Managers and employees sign in with just a password.
- **Restart the dev server after changing `src/db/schema.ts`.** Turbopack sometimes keeps a stale schema in route bundles, and new tables show up as `undefined` at runtime (e.g. "Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')").
- **Run `pnpm exec next typegen` after adding routes**, otherwise `PageProps<"/new/route">` fails to typecheck.
- **Memory:** the dev server, Chrome (for e2e) and the tunnel together need a few GB free. On the previous machine Claude Code stopped them several times when memory ran low.
- **Payments are simulated in development.** Stripe isn't connected; `/signup/payment` shows a "Simulate successful payment (development)" button, which is hidden in production.

---

## 4. How the code is organised

See "Project structure" in `README.md`. The essentials:

- **Tenancy.** Every tenant table has `tenant_id` and a row-level security policy (see `drizzle/0001_rls.sql`). Always query through:
  - `withTenant(tenantId, tx => …)` for normal pages and actions;
  - `asSystem(tx => …)` only for sign-in, sign-up, cross-tenant jobs and the super-admin console.
  - Inside a transaction run queries one at a time (or with `sequential([...])`), **never `Promise.all`**.
- **New tables** need a Drizzle migration plus a custom RLS migration:
  1. `pnpm exec drizzle-kit generate --name x`
  2. `pnpm exec drizzle-kit generate --custom --name x_rls`
  3. Copy the policy pattern from `drizzle/0025_forms_rls.sql`.
  4. Run `pnpm db:migrate`.
- **Next.js 16 / Cache Components.** Anything reading the session, cookies, params or searchParams must sit inside `<Suspense>` or be in a page under `(app)` (whose layout already wraps it). Each route segment has a `loading.tsx`. Read `node_modules/next/dist/docs/` before using unfamiliar APIs; this Next version differs from older ones (see `AGENTS.md`).
- **Server actions** live in `actions.ts` next to the page. Patterns:
  - `ActionForm` (in `@/components/ui`) for simple forms returning `{ error | ok | link }`;
  - `useKeepValuesAction` for long forms, so typed values survive validation errors.
  - Server components can't pass functions to client components: pass strings (e.g. `fileBase`), not callbacks.
- **Design system:** import from `@/components/ui` (Card, Badge, Notice, Field, fieldClass, Table, Drawer, Modal, PillTabs, ActionForm…). Brand tokens are in `src/app/globals.css`; the bright-blue `auth-*` tokens are for the sign-in and sign-up pages.
- **Pure rules are separate from database code.** `src/lib/<feature>/rules.ts` (or `calc.ts`) holds testable logic: pricing, TOTP, ABN, documents, forms, timesheets. `index.ts` holds database loaders and is `server-only`.
- **Files** are stored in the `files` table (bytea).
  - `/files/[id]` serves images (photos, logos) only.
  - Documents go through `/documents/[id]` (confidentiality and download log).
  - Form answers go through `/form-files/[requestId]/[fieldId]`.
- **Email and SMS** go through `src/lib/messaging` (an outbox table). Without a provider, messages are stored as `not_configured`.
- **Plans and modules:** `src/lib/nav.ts` `MODULES` sets each module's group, plans, role and `built` flag. Unbuilt modules stay hidden. `planHas(plan, key)` decides plan-dependent features.

---

## 5. Testing

| Command | What it does |
|---|---|
| `pnpm typecheck` · `pnpm lint` | Must be clean before committing |
| `pnpm format` | Prettier. Run it twice; the second run should change nothing |
| `pnpm test` | Unit tests (Vitest), 216 tests |
| `pnpm e2e [suite]` | Puppeteer suites in `scripts/e2e`: timesheets, leave, employee, settings, reports, people, signup, documents, forms, access, payroll, payroll-run, forms-triggers, pay-rates, doc-requests, doc-export, roster-docs, doc-bulk, report-attendance, form-export, pay-conditions, holidays, expenses, mileage, tasks, messaging, production. **They reseed the database before and after each suite.** Needs the dev server and tunnel running and Chrome installed. A full run takes 30–60 minutes |
| `pnpm build` | Production build. Run it before committing larger changes |

Conventions:
- **E2e suites:** scope submit selectors to `main form` or `[role=dialog]`, because the sidebar sign-out button is also a submit. Wait for streamed content with `waitForSelector` or text instead of fixed sleeps, and avoid hard-coded dates (see `leave.ts`).
- **Commits:** one per verified feature. Before committing, check the staged files for secrets (`.env*`, `CREDENTIALS.local.md` and `shots/` are git-ignored).

---

## 6. Requirements and decisions

| File (in `../docs/`; logos are in `brand/`) | Use |
|---|---|
| `lead-feedback/FEEDBACK_2026-12-01_LEAD.md` | **The master checklist** of the lead's spec: open questions, every area with ✅ / 🟡 / ⬜ status, suggested build order |
| `lead-feedback/Shift Novi Canva 2026-12-03.pdf` + `FEEDBACK_canva_2026-12-03.txt` | Latest full spec (82 pages) and its extracted text |
| `lead-feedback/FEEDBACK_CHANGES_2026-12-03.md` | What changed between the 1 Dec and 3 Dec Canva versions (only mockups; no requirements) |
| `lead-feedback/Shift Novi.pdf` | First 15-page mockup PDF (sign-up, plans, set-up pages, People) |
| `requirements/` (`REQUIREMENTS.md`, `FIGMA_SCREEN_SPEC.md`, `SCREEN_GUIDE.md`, proposal PDF, original brief images) | Original requirements and Figma screen notes (before the Dec 2026 spec) |
| `reference/Attendance PUSH Communication Protocol 20250429.pdf` | ZKTeco PUSH protocol |

Decisions taken where the spec was unclear (all reversible):
- **Profile layout:** 7 horizontal tabs, confirmed by the 3 Dec mockups.
- **Mobile plan trial:** 1 month (written spec; the mockup says 7 days). Change `TRIAL_MONTHS` in `src/lib/billing/plans.ts`.
- **ZKTeco checkout total:** $740 for 10 people plus 1 device. The mockup's $760 is a sum error.
- **Sidebar order:** WORKFORCE above OPERATIONS (written spec; two mockups show the opposite).
- **Prices:** $3 / $6 / $9 are the lead's placeholders, kept as constants in `src/lib/billing/plans.ts`.
- **Super admins also use 2FA**, not only workspace admins.

---

## 7. Waiting on Sir Asad / the client

The first list of questions was sent to Sir Asad on 3 Dec 2026; an updated list was drafted on 4 Dec (confirm with the previous developer whether it was sent). Check for replies first.
- **Billing rules:**
  - trial length;
  - card details at the start or end of the trial, and what happens if they don't pay;
  - annual plans paid upfront;
  - mid-plan changes to the number of people;
  - shipping for devices and NFC cards;
  - seller name, ABN and email for tax invoices.
- **Product decisions:**
  - search bar: remove it or not;
  - sidebar order;
  - NFC wall tags, cards or both, and which reader;
  - the "Workforce" label;
  - where per-person Forms access lives on each plan.
- **Award pay rules:** which awards first, and the data source (Fair Work or a paid provider).
- **Native iOS/Android apps:** confirmation, plus Apple Developer and Google Play accounts.
- **Hosting in Australia:** the screens claim it, but the current dev server is not in Australia.
- **Accounts to set up:** Stripe, email provider, SMS provider, Xero, MYOB, QuickBooks, ABN Lookup GUID, AI provider, map provider. The environment variables the code expects are listed in `CREDENTIALS.local.md`: `STRIPE_SECRET_KEY`, `EMAIL_PROVIDER_KEY`, `SMS_PROVIDER_KEY`, `SELLER_NAME`, `SELLER_ABN`, `SELLER_EMAIL`.

---

## 8. Known issues and loose ends

- **Plan-dependent modules are blocked on the server** with `requireModule(tenantId, key)` (`src/lib/modules.ts`). Use it on every page and action of a new plan-dependent module.
- **Scheduled jobs aren't scheduled.** Two daily jobs must be triggered on the server, either by cron running `pnpm docs:reminders` (document expiry reminders), `pnpm purge:locations` and `pnpm pay:rates` (scheduled pay rate changes; also applied when pages load), or by a scheduler calling `GET /api/cron/document-reminders`, `GET /api/cron/purge-locations` and `GET /api/cron/apply-pay-rates` with the header `Authorization: Bearer <CRON_SECRET>`. Set `CRON_SECRET` (16+ characters) in the environment; without it the URLs answer 404, so they are off by default. Both are safe to run more than once a day. Scheduled report emails are not among them: nothing sends them until an email provider is connected. Form occurrences are created when forms pages load, so they don't need a job.
- **Payments, emails and SMS are simulated** until providers are connected (see §3 and §7).
- **ABN** is only checksum-validated; live ABN Lookup needs a GUID.
- **Uploads aren't virus-scanned**, though file type and content are checked. A scanning service is still needed.
- **Mobile app features** (photo verification, offline clocking, device registration and session revocation) are configured but only take effect once the native apps exist; browser clock-in applies GPS, geofence and breaks.
- **Pay Conditions** are admin-entered only (`employees.pay_conditions`, `src/lib/people/pay.ts`, migration `0034`): award and classification, rate type, casual loading, ordinary hours, allowances, pay details and a compliance panel. Nothing is checked against an award, and only the base hourly rate is used by timesheets (which still follow Settings → Timesheet rules). The base rate is effective-dated (see §9 item 5); other conditions apply immediately. Salary and piecework are stored but not calculated.

---

## 9. Suggested next steps

1. **Clone the repo** (`git clone https://github.com/sovanza-inc/ShiftNovi.git`, branch `feature/foundation`) and get the secrets privately (§2).
2. The rest of the roadmap. Production v1 is built (see §1): still to do there are piece rates in Pay Conditions (rate per unit per person, minimum payment guarantees, effective dates; today rates live on the activity), assigning activities or jobs to particular people, (the Payroll page now exports approved production, expenses and mileage once, and has paid and void states), and offline entry on the mobile app. Messaging v1 is built (see §1): still to do there are push notifications (needs the mobile app and a provider), group conversations beyond a team, site-wide announcements, message search, real-time updates (pages refresh on load) and a data-retention rule for messages. Tasks v1 is built (see §1): still to do there are recurring tasks, tasks tied to a shift or site, assignment by department or reporting manager, multi-step approvals, offline completion on the mobile app, due-date reminders (needs the scheduled-jobs server) and a Tasks report. Mileage v1 is built (see §1): still to do there are GPS Start Trip / End Trip tracking (needs the mobile app, and must stop when the trip ends), AI odometer recognition (Novi AI), payroll export of approved trips, a Mileage report with CSV/Excel/PDF, and vehicle records beyond a registration typed on the trip. Expenses v1 is built (see §1): still to do there are AI receipt recognition (Novi AI), including approved claims in payroll exports (there is no `reimbursed` state yet, so nothing stops a claim being exported twice once exports exist), a mobile camera flow beyond the file picker, an Expenses report, and an optional "receipt required over $X" rule.
3. **Reports:** rejected scans (the database keeps no record of rejected terminal scans yet, so that needs a device-side log first). Documents, Late arrivals, Absences, Missing punches, Forms and Payroll readiness reports exist, with Excel/PDF export; the attendance and forms ones can be saved as schedules (migrations `0032`–`0033` extend the `report_type` enum), but nothing sends scheduled reports until the cron jobs run on the server. Expenses, Mileage, Production and Tasks reports exist too (shown only when the plan has the module, not schedulable yet).
4. **Forms extras:** assignment by task (there is no task link yet; "Department" is the existing Team assignment), offline completion (needs the mobile app). Done: event-triggered forms (before each shift, after each shift, before the first shift at a site; created from published shifts when Forms pages load, one per person per shift day, "before" forms due on the shift day, only shifts within the last 30 days and next 7 days) and two-step approval (a template can need a manager or admin and then a *different* admin; migration `0052`). Done: per-form export of submissions with answers (CSV/Excel/PDF from the template page, `/forms/export`) and the Forms report.
5. **Pay rules engine:** the Pay Conditions screens and admin-entered data exist (see §8). Public holiday calendars exist (Settings → Public holidays, `src/lib/holidays`, migrations `0035`–`0036`: admin-entered holidays, national or per state, and each site follows a state; nothing reads them yet). Done: **effective-dated base rates** (migrations `0053`–`0054`; the Pay form's effective date now decides when the base rate applies; a future date schedules it, earlier rates are kept in a Rate history list on the Pay tab, and `employees.hourly_rate` is brought up to date on the day by `applyDueRates`, run when pages load and daily by `pnpm pay:rates` / `GET /api/cron/apply-pay-rates`) and **retrospective flags** (a change dated in the past flags approved timesheets and hours exports in the affected pay periods under "Pay changes needing review" on Payroll; an admin records how each was handled; recalculation itself is manual because no itemised pay calculation exists yet). Limits: labour cost still uses the rate in force today, not a per-day rate. Still to do: the award library, overtime/penalty rules and itemised calculation, which wait on the award data source.

The NFC module, native apps, live payroll sync, real payments, emails and SMS all depend on §7.
