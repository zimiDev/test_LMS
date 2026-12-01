# Implementation and verification checklist

Last full verification: **2026-12-01** (harness notes: Playwright logs benign "target closed" rejections from download waits; they do not affect results), build of concept v2.0 + operational UX redesign (v2.1).
How: `npm test` (Vitest) · `npm run check` · `npm run build` · `node scripts/ui-check.mjs <dir>` (Playwright + Microsoft Edge, all five roles, desktop 1440 / tablet 1024 / phone 390).

Legend: ✅ verified · ⚠️ verified with a known limitation · ⏳ needs the real backend

## Automated results

| Check | Result |
| --- | --- |
| Unit + contract tests | ✅ 61/61 (billing engine 17, API workflows 44) |
| TypeScript | ✅ no errors |
| Production build | ✅ static `dist/public`; initial JS 130 KB gzip; exceljs (270 KB gzip) loads only on Excel export |
| Browser workflows | ✅ 12/12 (see below) |
| Measured tasks | ✅ 7/7 (see speed table) |
| Dead-button sweep | ✅ 425 distinct buttons clicked on 39 screens (all 5 roles); 0 without effect. Buttons that would do nothing are disabled ("Bugun"/"Shu hafta" on the current period, "Standartga qaytarish" when already default) |
| Manager money leak (navigation, blocked URLs, every manager screen's text, student card) | ✅ none |
| Console errors | ✅ none (fixed: search dialog had no accessible title) |
| Screens captured | ✅ 94 screenshots across roles and sizes |
| English / broken date text on screen | ✅ none |

## Workflows verified in the browser

| Workflow | Role / size | Status |
| --- | --- | --- |
| Finance hidden from navigation and blocked by URL; student card without money | Manager · desktop | ✅ |
| Register: required fields only, optional folded, course → group table → computed first deadline, first payment, summary, receipt + ID | Admin · desktop | ✅ |
| Existing phone → "Shu o'quvchini yangi kursga yozish" opens the existing profile with the enroll dialog | Admin · desktop | ✅ |
| Payment from the debtor list in 3 steps; header facts; preview of closed months and remaining debt; double click creates one payment; list updates | Admin · desktop | ✅ |
| Payment intake validation on a phone | Admin · phone | ✅ |
| Student profile: header facts, 3 main actions, ⋯ menu (transfer, freeze, finish, archive), 6 tabs incl. activity history | Admin · desktop | ✅ |
| Classroom calendar: no per-cell "+", hover a free period → lesson dialog prefilled with room/date/time | Admin · desktop | ✅ |
| Attendance on a phone | Teacher · phone | ✅ |
| Timetable: select, drag-and-drop with conflict feedback and undo | Admin · desktop | ✅ |
| Course with price (validation, create) | Director · desktop | ✅ |
| Monthly report → reconciliation checks → Excel: 10 sheets, required columns, SUBTOTAL totals, autofilter, ≥7 passing checks | Director · desktop | ✅ |
| Own debt, deadline, receipts; "Yana" menu reaches every section | Student · phone | ✅ |

## Operational speed — before vs after (measured)

Interactions = clicks/typing from the stated starting point. "Before" = the build at the start of the v2.1 redesign (same data), counted from its workflow scripts; "after" = `report.tasks` of ui-check.

| Task | Before | After | Time after | Notes |
| --- | --- | --- | --- | --- |
| Find a student (from dashboard) | 2 | **2** | 0.46 s | phone digits without spaces now match too |
| Open payment intake from the student list | 1 | **1** | 0.11 s | |
| Record a standard payment (dialog open) | 3 | **3** | 0.48 s | now shows debt, monthly fee, deadline, days late and which months close before saving; duplicate-safe |
| Open today's attendance (from dashboard) | 1 | **1** | 0.10 s | now a primary "Davomat" button per lesson |
| Check classroom availability | 2 + scanning an hourly grid | **0–1** | 0.08 s | "Hozir bo'sh xonalar" on the dashboard; Xonalar lists free periods per day |
| Download the monthly Excel (from dashboard) | 3 | **2** | 0.34 s | Excel button on each report row |
| Register a student with one course and a first payment | 8 + scrolling through ~10 group cards | 9 | 1.23 s | one extra click (course button) replaces scanning all groups; the form fits without long scrolling; first deadline computed on screen |

Timing (Edge, same machine, mock API):

| Measure | Before | After |
| --- | --- | --- |
| In-app navigation between main screens (sidebar click → data shown) | 154–249 ms | **48–76 ms** |
| Login → dashboard ready | 386 ms | **167 ms** |
| Full page load of a main screen | 677–756 ms | 572–648 ms |
| Open a monthly report (10 sheets) | 1 382 ms | 1 166 ms |
| Long tasks (> 50 ms) on report page | 0 | 0 |

Main causes of the speed-up: removed the mock API's artificial 60–180 ms delay per request; fewer requests per screen (dashboard lists come in one call); routes stay lazy-loaded; React Query caching with targeted invalidation.

## Pages (all roles)

| Area | Pages | Status |
| --- | --- | --- |
| Dashboards | Director, Manager, Administrator (workspace), Teacher, Student — all different | ✅ |
| Students | list (filters, sort, Excel, row "To'lov"), quick drawer, full profile `/students/:id` (6 tabs), registration | ✅ |
| Money | To'lovlar (filters, receipt, void/correct), Qarzdorlar (7 columns, 4 filters), student money tab (obligations, history, adjust, price/discount, refund), payment dialog | ✅ |
| Accounting | report list (+ one-click Excel), report preview, approve/archive/correction version, month lock | ✅ |
| Academic | timetable (day/week, drag, hover-create, filters incl. room), classrooms (room list, week grid, free periods), groups + journal, lesson sheet, attendance list, courses (+ price), teachers, enrollments queue, reports | ✅ |
| Student cabinet | dashboard, timetable, payments, grades, homework, attendance, courses | ✅ |
| Settings | hub, branches + working hours, holidays, billing rules + methods, users, roles (finance locks), general + integrations, audit | ✅ |

## Business rules

| Rule | Status |
| --- | --- |
| Obligations, deadlines, overdue days, debt start, statuses computed; no editable balance (`PATCH /debts` → 405) | ✅ tests |
| Partial and overdue shown together ("Muddati o'tgan" + "qisman"); "Bugun to'lanadi" | ✅ |
| Multiple enrollments with own start date, fee, discount, mode | ✅ tests + browser |
| Partial, advance, refund ≤ advance, void, correction, adjustment, price versions, transfers, freezes | ✅ tests |
| Payments idempotent by request id | ✅ test + browser double-click |
| Month lock after approval; correction versions | ✅ tests |
| Holidays cancel/restore lessons; working hours enforced | ✅ tests |
| Archive only after all courses ended | ✅ test |
| Open billing decisions D1–D12 | ⚠️ provisional, configurable — confirm with the business (BUSINESS_RULES.md §5.1) |

## Needs the real backend

| Item | Status |
| --- | --- |
| Server-side authorization, redaction and month locks in DB transactions | ⏳ (mock simulates; contract in API_CONTRACTS.md) |
| Month-end scheduler (00:05 on the 1st) and immutable report storage | ⏳ (mock simulates on first request of the month) |
| Real performance under network latency | ⏳ (set `VITE_MOCK_LATENCY_MS` to rehearse) |
