# Implementation and verification checklist

Last full verification: **2026-12-02**: pilot simplification (v2.2) + clickable attendance history + timetable series (weekly / one-time, scoped edits, keyboard and touch) + Uzbek/Russian interface. **Mock API only**: there is no backend yet, so every result below is against the in-browser mock (`client/src/mock`). The HTTP adapter and the FastAPI backend are unverified.
How: `npm test` · `npm run check` · `npm run build` · `node scripts/ui-check.mjs <dir>` (Playwright + Microsoft Edge, all five roles, desktop 1440 / tablet 768 / phone 360).

Legend: ✅ verified · ⚠️ verified with a known limitation · ⏳ needs the real backend

## Automated results

| Check | Result |
| --- | --- |
| Unit + contract tests | ✅ 106/106 (2026-12-03, v2.7: billing incl. overdue boundaries, API workflows incl. manager without money and attendance journal, workbook read-back, timetable day rule, default-name localization) |
| TypeScript | ✅ no errors |
| Production build | ✅ static `dist/public`; exceljs loads only on Excel export |
| Browser workflows | ✅ 54/54 Uzbek (full run; 6 updated for v2.7 re-run and passing) · Russian run ✅ |
| Measured tasks | ✅ 7/7 |
| Dead-button sweep | ✅ 404 distinct buttons across all roles (full run); 0 without effect |
| Page-wide horizontal overflow at 360 / 768 / 1440 | ✅ none on 118 screenshots (wide tables scroll inside their own box) |
| Manager money leak | ✅ none |
| Console errors · English or broken date text | ✅ none |

## Workflows verified in the browser (mock mode)

| Workflow | Role / size | Status |
| --- | --- | --- |
| v2.7: no money anywhere (nav, dashboard, search, profile, reports, URLs); Davomat journal → read-only roster, group → attendance history | Manager · desktop | ✅ |
| v2.7: phone 390 — student cards (name, group, amount, To'lov; card opens profile, To'lov opens only the payment form); timetable *Filtrlar* with count; report section select | Admin · phone | ✅ |
| v2.7: week shows branch days only, day view skips Sunday, recurring picker disables closed days | Admin · desktop | ✅ |
| v2.7: monthly report status beside month/branch, separate reconciliation, expenses "bu 0 emas", draft file `-qoralama.xlsx`, toast after download | Director · desktop | ✅ |
| v2.7: course price set by the director persists; manager sees no price | Director, Manager · desktop | ✅ |
| Register with first payment, receipt and ID; duplicate phone → enroll the existing student | Admin · desktop | ✅ |
| Payment from the debtor list: course → amount → method, preview, double click = one payment, list updates | Admin · desktop | ✅ |
| Click payment from the profile, student preselected, **no transaction number**; header balances and history update | Admin · desktop | ✅ |
| Payment validation on a phone | Admin · phone | ✅ |
| Profile header (courses & groups, total debt, overdue, next due), actions, ⋯ menu; no attendance or grade tab | Admin · desktop | ✅ |
| Attendance gone for admin: nav, dashboard, students list, group detail, `/attendance` URL; no application intake | Admin · desktop | ✅ |
| Every student name opens `/students/:id` (students, debts, payments, group, enrollments, reports) | Admin · desktop | ✅ |
| Teacher lands on Davomat, own lessons only, no grades/homework/materials; mark → save → reopen shows the saved mark | Teacher · phone | ✅ |
| Teacher save failure keeps marks; *Qayta saqlash* succeeds | Teacher · desktop | ✅ |
| Recurring weekly form without dates or week navigation, group teacher, live conflict box; one-off mode has a date; room availability under the calendar | Admin · desktop | ✅ |
| Classroom calendar hover-create; timetable drag-and-drop | Admin · desktop | ✅ |
| Language switch (login + header), kept across reload/sign-in/sign-out; switching inside open forms and dialogs keeps values | All roles · desktop | ✅ |
| Every screen in Russian: no untranslated interface text, no missing keys, no raw placeholders, no clipped Russian labels | 5 roles · desktop / tablet / phone | ✅ |
| Timetable: card → details; click/tap/keyboard free slot → form with weekday + time; weekly and one-time; edit "this and following weeks"; drag move asks scope; conflict offers free rooms/teachers | Admin · desktop (mouse, keyboard) · phone 360 (touch, agenda) | ✅ |
| Reports: manager sees no money sections; attendance by branch with drill-down; director Excel repeats period + branch; expenses = missing source | Manager, Director | ✅ |
| Attendance history: click any cell or press Enter on a row → read-only record modal (stable id `lessonId:studentId`) | Student · phone, Director · desktop | ✅ |
| Course with price; monthly report → Excel (10 sheets) | Director · desktop | ✅ |
| Student: own debt, deadline, receipts | Student · phone | ✅ |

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
