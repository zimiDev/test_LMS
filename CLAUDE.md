# CLAUDE.md — Kingdom Education LMS frontend

Product concept **v2.0** (2026-12-01). This file overrides older decisions (the v1 "LMS has no finance" rule and the six-role model are gone).

## What this is

The complete, independently deployable **LMS frontend** for Kingdom Education: academics *and* student payments, for five roles (director, manager, administrator, teacher, student). It talks to one API layer that today is an in-browser mock and later the centralized FastAPI backend.

**In scope:** registration, enrollments, groups, timetable, attendance, grades, homework, monthly billing, payments, debts, refunds/corrections, receipts, monthly accounting Excel, self-service settings, role dashboards.
**Out of scope now:** the production backend and PostgreSQL, full FMS/HRM/CRM, parent SMS and Telegram messaging. Do not build them.

## Docs (keep them current when behaviour changes)

| File | What |
| --- | --- |
| `docs/BUSINESS_RULES.md` | every rule, incl. §5.1 billing decisions still open — never invent policy silently, add it there |
| `docs/ROLE_PERMISSIONS.md` | roles, matrix, hard rules (managers/teachers never see money) |
| `docs/API_CONTRACTS.md`, `docs/openapi.yaml` | endpoint contract for the backend, scheduler, integrations |
| `docs/DESIGN.md` | design system usage, terminology, status vocabulary |
| `docs/CHECKLIST.md` | verification status of every page/workflow |

## Architecture rules

- Pages call data **only** through `api.*` (`client/src/api/endpoints.ts`) via `useApi` / `useApiMutation` (`api/hooks.ts`). Never `fetch`, never `localStorage` — only `client/src/mock` touches storage.
- `client/src/api/client.ts` is the interchangeable adapter: empty `VITE_API_BASE_URL` → mock; set → HTTP to `{url}/api/v1`.
- Shapes live in `client/src/api/contracts.ts`; change the contract, the mock, the OpenAPI file and the docs together.
- Money logic lives only in `client/src/domain/billing.ts` (pure, tested). Balances are computed on read; there is no stored or editable balance. Fixes are new records (void, correction, adjustment, refund, billing version).
- Money is integer so'm. Show it with `fmt.money` / `<Money>`; input with `<MoneyInput>`.
- Permissions: `client/src/app/permissions.ts`. Routes: `app/routes.ts` (navigation hides what a role cannot open). Finance UI checks `can("finance.read")`; the mock also redacts finance keys for roles without it.
- After writes, `useApiMutation` always refreshes dashboards, accounts, debts, finance and reports; pass `MONEY` for money writes.
- Uzbek Latin only. Never `Intl` for Uzbek dates — use `client/src/lib/format.ts` (`fmt.*` in kit).
- Brand: purple `#641C6C`, gold `#E8B040` (marks only). Logo `attached_assets/kingdom-logo.png`.
- Excel: `exceljs`, lazy-loaded (`lib/accountingExcel.ts`, `lib/excel.ts`). Do not add SheetJS back (vulnerable 0.18.x).

## Operational UX rules (v2.1, 2026-12-01)

- Design for the administrator's day: frequent work is one click from where they already are (dashboard quick actions, "To'lov" on every student/debt row, "Davomat" on every started lesson). Targets in `docs/DESIGN.md` → measured by the ui-check *tasks* section; don't regress them.
- Progressive disclosure: required fields first; optional ones folded (registration "Qo'shimcha ma'lumotlar", payment date/note). Rare actions go in the ⋯ menu, not as buttons.
- Students: `/students/:id` is the full workspace (`features/students/StudentWorkspace.tsx`); the list drawer is the compact view of the same component.
- Payments go through `features/finance/PaymentDialog.tsx` only (preview + `requestId` idempotency). Status words come from `ObligationBadge` / `dueText` — never invent new ones.
- Calendars use `features/timetable/TimeGrid.tsx` (timetable and classrooms share it and the lessons API). No per-cell "+": use `onCreateAt` (hover ghost on free slots).
- No artificial latency or splash screens. `VITE_MOCK_LATENCY_MS` exists only to test loading states.
- A button that would do nothing must be disabled (the ui-check sweep flags no-op buttons).

## Commands

```bash
npm run dev          # http://localhost:5000 (mock API)
npm test             # billing engine + API workflow tests (Vitest) — must stay green
npm run check        # TypeScript
npm run build        # dist/public — static, deploy anywhere
node scripts/ui-check.mjs <outDir> [--quick]   # Playwright/Edge: all roles × sizes, workflows, measured tasks,
                                               # Excel file check, manager money-leak check, dead-button sweep, performance
node scripts/ui-check.mjs <outDir> --perf-only --dist <buildDir>   # timings of another build (before/after)
```

The user requires browser-verified UI: after UI changes run `npm run build` then the ui-check script and look at the screenshots/report before saying it works.

## Demo accounts (mock, password `demo1234`)

`director.demo` · `manager.demo` · `admin.demo` (Chilonzor) · `admin2.demo` (Yunusobod) · `admin3.demo` (Samarqand) · `teacher.demo` · `teacher2.demo` · `student.demo`. Reset demo data from the login page. The mock simulates the month-end job: on first use it creates an approved report for two months ago and an automatic draft for last month.

## Layout

```
client/src/
  api/        contracts.ts · endpoints.ts · client.ts (adapter) · hooks.ts
  app/        permissions.ts · routes.ts · AppShell.tsx · auth.tsx · CommandPalette.tsx
  domain/     billing.ts (+ billing.test.ts)
  mock/       server.ts · ledger.ts · accounting.ts · seed.ts · workflows.test.ts
  features/   dashboard · students · finance · accounting · timetable · attendance · groups · courses · teachers
              rooms · enrollments · reports · student (cabinet) · system (settings) · profile · auth
  components/ kit.tsx (design-system components) · ui/ (shadcn primitives)
  lib/        format.ts · accountingExcel.ts · excel.ts
archive/      v1 code kept for reference only (not built)
```
