# Kingdom Education LMS (frontend)

The learning-center management system for Kingdom Education — students, registration, enrollments, groups, timetable, attendance, **monthly billing, payments, debts, receipts and the monthly accounting Excel** — for every branch, in Uzbek (Latin, default) and Russian.

This repository is **the LMS frontend only** (product concept v2.0). It talks to one API layer that today is answered by an in-browser mock and will later point at the centralized Kingdom Education FastAPI backend (`VITE_API_BASE_URL`). The full FMS/HRM/CRM platforms and parent SMS/Telegram messaging are not part of it.

## Roles

| Role | Login (mock) | Main work | Scope |
| --- | --- | --- | --- |
| Direktor | `director.demo` | Courses and prices, branches and holidays, staff, roles, attendance correction, payment corrections/refunds, monthly report approval. **Views** payments, debts and timetables but does not accept payments or edit the timetable | All branches |
| Menejer | `manager.demo` | Teachers, courses and prices, groups, rooms, timetable, students, enrollments. Payments and debts **read-only**; attendance read-only | All branches |
| Administrator | `admin.demo` (Chilonzor), `admin2.demo` (Yunusobod), `admin3.demo` (Samarqand) | Registration, enrollments, groups/rooms/timetable, full and partial payments, debts, branch monthly Excel | Own branch |
| Ustoz | `teacher.demo`, `teacher2.demo` | Attendance only (lessons, weekly schedule, groups, history) | Own groups |
| O'quvchi | `student.demo` | Read-only: courses, timetable, attendance, payments, debt and deadlines | Self |

All mock passwords: `demo1234`. Details: [`docs/ROLE_PERMISSIONS.md`](docs/ROLE_PERMISSIONS.md) (source of truth in code: `client/src/app/permissions.ts`). Frontend permission checks are a UI simulation; the backend must enforce them.

## Getting started

Requires Node.js 18+ and npm.

```bash
npm install
npm run dev        # http://localhost:5000 (mock API, demo data in the browser)
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server (mock API) |
| `npm run build` | Static production build into `dist/public` |
| `npm run start` | Preview the production build (`vite preview`) |
| `npm run check` | TypeScript type check |
| `npm test` | Billing engine + role/workflow contract tests (Vitest) |
| `node scripts/ui-check.mjs <dir> [--quick] [--lang ru]` | Browser verification of the built app (Playwright + Edge/Chromium): screenshots, workflows, Excel check, button sweep, translations, performance. Run `npm run build` first |

Demo data lives in the browser's storage; reset it from the login page.

### Connecting the real backend

Copy `.env.example` to `.env` and set `VITE_API_BASE_URL`. Every request then goes to `{VITE_API_BASE_URL}/api/v1/...` with a bearer token and the mock is never loaded. Contract: [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md) and [`docs/openapi.yaml`](docs/openapi.yaml); rules: [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md).

### Deploying

`npm run build` produces a static site in `dist/public`. Host it on any static server with an SPA fallback to `index.html`. `VITE_API_BASE_URL` is read at build time. When serving with `npm run start` behind a custom domain, add the host to `preview.allowedHosts` in `vite.config.ts`.

## Project layout

```
client/
  index.html            Vite entry HTML
  public/               static files copied as-is (favicon)
  src/
    main.tsx, App.tsx   bootstrap, sign-in gate, router
    api/                contracts.ts (shapes) · endpoints.ts (api.*) · client.ts (mock ↔ HTTP adapter) · hooks.ts
    app/                permissions.ts · routes.ts · AppShell · auth · command palette · theme · scroll memory
    domain/             billing.ts — pure money logic (+ tests)
    mock/               in-browser API: server.ts · seed.ts · ledger.ts · accounting.ts (+ workflow tests)
    features/<area>/    one folder per screen area (students, finance, timetable, attendance, reports, system, …)
    components/         kit.tsx (design-system components), Bars, LanguageSwitcher; ui/ = shadcn primitives in use
    lib/                format.ts · i18n.ts + i18n.ru.ts · excel.ts · accountingExcel.ts · utils
    hooks/              toast and mobile helpers
attached_assets/        brand logo (imported as @assets/…)
scripts/ui-check.mjs    browser verification script
docs/                   rules, permissions, API contract, design, checklist
archive/                v1 code kept for reference only — not built
```

Path aliases: `@/` → `client/src`, `@assets/` → `attached_assets` (`vite.config.ts`, `tsconfig.json`).

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — architecture rules and working guide
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — registration, billing, payments, corrections, monthly report, open policy decisions
- [`docs/ROLE_PERMISSIONS.md`](docs/ROLE_PERMISSIONS.md) — roles and permission matrix
- [`docs/API_CONTRACTS.md`](docs/API_CONTRACTS.md) · [`docs/openapi.yaml`](docs/openapi.yaml) — backend contract, scheduler, FMS/HRM/Executive integration
- [`docs/DESIGN.md`](docs/DESIGN.md) — design system usage and Uzbek terminology
- [`docs/CHECKLIST.md`](docs/CHECKLIST.md) — verification status
- [`docs/frontend-handoff.md`](docs/frontend-handoff.md) — backend handoff report, a dated snapshot (2026-12-02); some file paths in it have since changed
