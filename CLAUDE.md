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
| `docs/ROLE_PERMISSIONS.md` | roles, matrix, hard rules (manager reads money but never changes it; teachers never see money) |
| `docs/API_CONTRACTS.md`, `docs/openapi.yaml` | endpoint contract for the backend, scheduler, integrations |
| `docs/DESIGN.md` | design system usage, terminology, status vocabulary |
| `docs/CHECKLIST.md` | verification status of every page/workflow |

## Architecture rules

- Pages call data **only** through `api.*` (`client/src/api/endpoints.ts`) via `useApi` / `useApiMutation` (`api/hooks.ts`). Never `fetch`, never `localStorage` — only `client/src/mock` touches storage.
- `client/src/api/client.ts` is the interchangeable adapter: empty `VITE_API_BASE_URL` → mock; set → HTTP to `{url}/api/v1`.
- Shapes live in `client/src/api/contracts.ts`; change the contract, the mock, the OpenAPI file and the docs together.
- Money logic lives only in `client/src/domain/billing.ts` (pure, tested). Balances are computed on read; there is no stored or editable balance. Fixes are new records (void, correction, adjustment, refund, billing version).
- Money is integer so'm. Show it with `fmt.money` / `<Money>`; input with `<MoneyInput>`.
- Permissions: `client/src/app/permissions.ts`. Routes: `app/routes.ts` (navigation hides what a role cannot open). Finance UI checks `can("finance.read")`; money actions check `payments.write` / `payments.correct` / `accounting.approve`; the mock also redacts finance keys for roles without `finance.read`.
- After writes, `useApiMutation` always refreshes dashboards, accounts, debts, finance and reports; pass `MONEY` for money writes.
- Two interface languages: **Uzbek Latin (default) and Russian** (v2.3). Every user-facing string is written in Uzbek and wrapped: `tl("…")` (string), `tlx("… {0} …", node)` (JSX), `tmap(...)` for module-level label maps — all in `client/src/lib/i18n.ts`. Russian texts live in `lib/i18n.ru.ts`, keyed by the Uzbek text; plurals `{0|урок|урока|уроков}`. Stored data (names, titles, topics, notes) is never translated; status codes and IDs stay; only labels go through `tl`. The choice is a cookie (`kingdom_lang`), switched on the login page and in the header; switching re-renders in place (forms keep their values) and refetches API labels. Never `Intl` for dates — `client/src/lib/format.ts` (`fmt.*` in kit) formats both languages.
- Brand: purple `#641C6C`, gold `#E8B040` (marks only). Logo `client/src/assets/kingdom-logo.png` (import `@/assets/kingdom-logo.png`).
- Excel: `exceljs`, lazy-loaded (`lib/accountingExcel.ts`, `lib/excel.ts`). Do not add SheetJS back (vulnerable 0.18.x).

## v2.7 (2026-12-03) — overdue wording, manager without money, report status, phone, branch days

- Due/overdue: one helper chain — `dueState` (domain/billing.ts) → `dueText` / `graceNote` / `accountDueText` / `obligationDueText` (features/finance/components.tsx). "Today" is the Tashkent date (`tashkentTodayIso`; `todayIso` in kit and the mock use it). Overdue days count from due date + grace and the grace is shown beside them. `BalanceSummary` has `overdueDueDate`, `graceDays`, `nextDeadline`.
- Manager: every finance permission is in `ROLE_LOCKED.manager` (no payments, debts, receipts, prices, financial reports or workbook anywhere). Course prices need `finance.read`; a course without a price blocks enrolment (422). Mock DB **v8** strips old manager finance grants.
- `/attendance` = teacher's marking page for teachers, the read-only journal (`GET /attendance/journal`, `features/attendance/AttendanceJournal.tsx`) for `attendance.read` roles. Group detail tabs live in the URL (`?tab=journal`).
- Monthly report: document status (`reportStatusLabel` / `reportStatusMeaning` in kit) beside month + branch; reconciliation is a separate block; the workbook has the status on row 3 of every sheet (header row is row 5) and "Manba yo'q" for expenses.
- Phones: `DataTable mobile={row => …}` renders cards below 640 px (whole card opens, inner buttons keep their action). Timetable filters sit under one "Filtrlar" button; report sections use a select.
- Timetable days come from branch working days (`openWeekdays` / `shownWeekDates` in `features/timetable/schedule.ts`); closed days that already have lessons stay visible, marked *Dam olish*. Day pickers take `allowed`.
- Default names (payment methods, `NNN-xona` rooms) are localized at the mock boundary (`localName` / `storedName` in mock/server.ts); typed names never are. Nav groups recompute on language change (`useLang` in AppShell).

## Languages (v2.3, 2026-12-02)

- New text: write it in Uzbek inside `tl()`/`tlx()` and add the Russian line to `lib/i18n.ru.ts`. A text without a Russian entry shows in Uzbek and is listed in `window.__i18nMissing`.
- `node scripts/ui-check.mjs <dir> --lang ru` renders every role × size in Russian and reports untranslated words (words not found in stored data), missing keys, raw `{0}` placeholders and clipped labels; the `i18n:` workflow checks switching inside open forms and dialogs, reload, sign-in and sign-out.
- The mock API answers in the current language (errors, report sections, Excel sheet titles and columns).

## Learning materials removed (v2.6, 2026-12-02)

- No materials anywhere (course drawer, Kurslarim, search, texts in UZ/RU). `/courses/{id}/materials` answers 404; `data.materials` stays stored. Old URLs (`/materials`, `/my/materials`, `/courses/:id/materials`) redirect: student → `/my/courses`, others → landing page. Kurslarim shows group, teacher, start date and the weekly schedule (`StudentProgress.courses[].schedule`). ui-check flags any screen mentioning materials.

## Roles v2.5 and navigation (2026-12-02)

- Director: views payments, debts and the timetable of all branches; **no new payments** (`payments.write` locked) and **no timetable/group writes** (`lessons.write`, `groups.write` locked); keeps refunds/corrections, holidays, accounting approval. Only the branch administrator accepts payments; manager + administrator manage the timetable. Mock DB v7 strips the locked grants.
- Hisobotlar opens on the monthly report: filters + one "Excel yuklab olish", four total cards that link to the records behind them (`detail=`), folded details. Totals load first (`summary=1`), sheets on open (`/accounting/monthly/{code}`), the workbook on export.
- Whole cards and rows are clickable (dashboard tiles, report totals, debts, rosters, payments). Student names open `/students/:id` with the relevant tab (`?tab=money` from money lists). Inner links keep their own action. `app/scrollMemory.ts` restores the scroll position on back/forward; filters live in the URL.

## Roles v2.4 (2026-12-02)

- `ROLE_LOCKED` (permissions.ts) lists what each role can never get; `PUT /roles` refuses it (422) and `effectivePermissions` drops it from stored grants.
- Director: everything, incl. attendance correction after the teacher window, payment corrections/refunds, preparing/approving accounting.
- Manager: all branches; teachers, courses (prices: director only since v2.7), groups, rooms, timetable, students, enrolments. **No money since v2.7** (was read-only); attendance read-only via the Davomat journal; operational reports only.
- Administrator: own branch; registration, enrolment changes, groups/rooms/timetable, full and partial payments, branch monthly Excel. No attendance, corrections/refunds, course prices, org settings.
- Teacher: Davomat only (tabs Darslar · Jadval · Guruhlarim · Tarix). Unsaved roster = `mark: null`; save needs every student marked; edit window `attendanceEditDays`.
- Unauthorized URL / other branch's record → silent redirect to the landing page (`ErrorState` redirects on 403). Sign-in always opens the landing page.
- No Yozilishlar page (`/enrollments` → `/students`). Monthly accounting lives in Hisobotlar (`/reports?section=accounting`, `GET /accounting/monthly`); workbook v2 has 6 sheets, payments split per allocation with the receipt total once; expenses have no source.
- A holiday inside a moved series closes only that date (`PATCH /lessons/{id}` → `holidays`).
- Mock DB version 6 migrates v3–v5 in place (role defaults reset, reports rebuilt); v7 (v2.5) removes the director's locked grants.

## Pilot simplification (v2.2, 2026-12-02)

- Hard pilot layer: `PILOT_REVOKED` + `effectivePermissions` in `app/permissions.ts` (session and every mock request). No grading/lesson content for anyone; admins have no attendance; teachers only attendance.
- `attendance.read` gates every attendance number, column, tab and report (director, manager). Without it the API nulls `attendanceRate*` and empties `missingAttendance`/`atRisk`. Existing attendance/grade data is never deleted.
- Teachers land on `/attendance` (`HOME` in permissions.ts) and see only their own lessons.
- Every student name links to `/students/:id`. There is no student drawer anymore.
- Payments never ask for a transaction number. Course first: one active course preselected. One Summa field + "Qarz summasini qo'yish"; no presets; 0/negative refused.
- Recurring schedule: `PUT /groups/{id}/schedule` (no dates). One-off lesson keeps its date.
- Reports: `GET /reports/section` — one period/branch filter for cards, table and Excel; expenses = missing source.
- (Mock DB version: see Roles v2.4.)

## Operational UX rules (v2.1, 2026-12-01)

- Design for the administrator's day: frequent work is one click from where they already are (dashboard quick actions, "To'lov" on every student/debt row, teacher lesson cards open the attendance sheet). Targets in `docs/DESIGN.md` → measured by the ui-check *tasks* section; don't regress them.
- Progressive disclosure: required fields first; optional ones folded (registration "Qo'shimcha ma'lumotlar", payment date/note). Rare actions go in the ⋯ menu, not as buttons.
- Students: `/students/:id` is the only student workspace (`features/students/StudentWorkspace.tsx`).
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
node scripts/ui-check.mjs <outDir> --lang ru [--quick]             # every screen in Russian + translation checks
node scripts/ui-check.mjs <outDir> --only <regex>                  # just the matching workflows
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
              rooms · reports · student (cabinet) · system (settings) · profile · auth · shared
  components/ kit.tsx (design-system components) · ui/ (shadcn primitives)
  lib/        format.ts · i18n.ts · i18n.ru.ts · accountingExcel.ts · excel.ts
  assets/     kingdom-logo.png (imported, hashed by Vite)
client/public/ favicon.png (served by URL)
docs/audits/  dated audit reports
```

v1 code (`archive/`) was removed on 2026-12-03; it is recoverable from Git — see `docs/LEGACY_CODE.md`.
