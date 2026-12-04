# ShiftNovi

Workforce management for Australian teams: rostering, attendance (ZKTeco terminals + mobile geofenced clock-in), leave, timesheets and payroll hand-off. **New to the project? Start with [`HANDOVER.md`](HANDOVER.md).** Requirements live in `../docs/requirements/REQUIREMENTS.md` and the lead's Dec 2026 spec in `../docs/lead-feedback/FEEDBACK_2026-12-01_LEAD.md`; screens in the Figma file `d778wM0nNXzHCRFk6tNlMZ`.

## Stack

- **Next.js 16** (App Router, Cache Components, `src/proxy.ts`), React 19, Tailwind CSS 4
- **PostgreSQL 16** with **Drizzle ORM** (`src/db/schema.ts`, migrations in `drizzle/`)
- **Auth.js v5**, email + password (bcrypt), JWT sessions

## Getting started

1. Open the SSH tunnel to the dev database (keep it running; the key only allows this tunnel):
   ```sh
   ssh -i ~/.ssh/shiftnovi_dev -N -L 5433:127.0.0.1:5432 root@212.47.79.231
   ```
2. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` and `AUTH_SECRET`.
3. Install, migrate, seed and run:
   ```sh
   pnpm install
   pnpm db:migrate
   pnpm db:seed
   pnpm dev            # http://localhost:3100
   ```

Seeded logins (password `ShiftNovi!2026`, dev only). Keep real passwords and keys in `CREDENTIALS.local.md` (git-ignored), never in the repo:

| Role | Email |
|---|---|
| Super admin | owner@shiftnovi.dev |
| Admin | asad@acmecleaning.com.au |
| Manager | priya@acmecleaning.com.au |
| Employee | sarah.nguyen@acmecleaning.com.au |

## Project structure

```
src/
  app/                    Routes only: pages, layouts, server actions, route handlers
    (app)/                Signed-in app (staff and /me employee pages) inside the shared shell
      <feature>/          page.tsx · actions.ts ("use server") · *-form.tsx (client) · loading.tsx
    iclock/               ZKTeco terminal endpoints
    invite/ login/        Public pages
    platform/             Super-admin console
  components/
    ui/                   Design system. Import everything from "@/components/ui"
                          (Card, Badge, Notice, PillTabs, Modal, Drawer, Field, ActionForm, Table…)
    shell/                App frame, sidebar, top bar, logo, skeletons
    <feature>/            Feature components shared by several pages (maps, notifications, attendance)
  lib/                    Logic, no UI. Each folder is one feature; index.ts is its public API
    auth/                 Session, roles, home redirect, invite tokens
    attendance/           Clock-in rules, dashboard overview, terminal health, punch queries
    timesheets/  leave/   index.ts = database loaders · calc.ts = pure rules (unit-tested)
    roster/  people/  notifications/  reports/  zk/
    dates.ts              Calendar dates and time zones (pure)
    format.ts             Display formatting (times, dates, labels)
    settings.ts           Workspace setting defaults
    nav.ts                Sidebar and breadcrumbs
  db/                     Drizzle schema, connection (withTenant / asSystem), seed
scripts/                  Dev tools: terminal simulator, screenshots, location purge
  e2e/                    Browser tests (helpers.ts shared; run.ts runs them all)
```

Conventions:
- **Pages stay thin**: load data from `lib/…`, render with `components/ui`. Business rules live in `lib/*/calc.ts` as pure functions with tests next to them.
- **Mutations are server actions** in the route's `actions.ts`; each one checks the role, writes inside `withTenant`, records an audit entry and, where people should know, calls `notify()`.
- **Overlays are URL-driven** (`?shift=new`, `?approve=id`) using `<Drawer>` / `<Modal>`, so they work without client JavaScript.
- **Formatting**: `pnpm format` (Prettier + Tailwind class sorting). `pnpm lint` and `pnpm typecheck` must be clean.

## How it fits together

- **Tenant isolation.** Every customer-owned table has `tenant_id` and a Postgres row-level security policy (`drizzle/0001_rls.sql`). Query tenant data only through `withTenant(tenantId, tx => …)`; use `asSystem` only for sign-in, terminal ingestion and the super-admin console.
- **Who is signed in.** `getContext()` / `requireRole()` / `requireSuperAdmin()` in `src/lib/auth/session.ts`. Admins pass every manager check. `src/proxy.ts` only does an optimistic cookie check.
- **Cache Components.** Anything that reads the session sits inside a `<Suspense>` boundary (layouts render a `Shell` inside one; `loading.tsx` covers pages).
- **Terminals (ZKTeco PUSH).** `src/app/iclock/*` implements the terminal side of the protocol in `docs/reference/Attendance PUSH Communication Protocol 20250429.pdf`: handshake (`GET /iclock/cdata`), punches and operation log (`POST /iclock/cdata?table=ATTLOG|OPERLOG|options`), command polling (`/iclock/getrequest`), command results (`/iclock/devicecmd`) and `/iclock/ping`. Parsing is pure and unit-tested in `src/lib/zk/protocol.ts`; database writes are in `src/lib/zk/ingest.ts`. Only registered serial numbers are accepted; others are listed as unknown terminals. The handshake never asks for photos, fingerprints or faces, and card numbers / passwords in user lines are dropped.
- **Try it without hardware:** `pnpm zk:sim` acts as the Head Office terminal (handshake, users, events, two punches, then polls for commands). `pnpm zk:sim --sn ANY123` shows an unregistered terminal being refused.
- **Real terminals** need to reach the server over the internet: set the terminal's Cloud Server address to the public host name and port (HTTPS in production).

## Scripts

| Script | Does |
|---|---|
| `pnpm db:generate` | Create a migration from schema changes |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:seed` | Reset and load the demo workspace |
| `pnpm db:studio` | Browse the database |
| `pnpm test` | Unit tests (protocol parser, timesheet / leave / clock rules) |
| `pnpm e2e [suite]` | Browser tests against the dev server (reseeds before and after; suites: timesheets, leave, employee, settings, reports) |
| `pnpm format` | Format code (Prettier) |
| `pnpm zk:sim` | Simulated ZKTeco terminal |
| `pnpm purge:locations` | Remove punch coordinates older than each workspace's retention period (run daily from cron in production) |
| `pnpm typecheck` / `pnpm lint` / `pnpm build` | Checks |
