# LMS Audit Report — `unified-web-frontend` (Kingdom Education LMS)

Audit date: 2026-12-03 · Commit: `f50219a` (branch `main`) · Read-only audit. The only commands run were `npm test` and `npm run check`; neither touches a database.

> **Key fact.** This repository is a **frontend only**. It has **no backend, no database, no ORM and no migrations**. The "server" is an in-browser mock (`client/src/mock/server.ts`) that keeps a JSON object in `localStorage`. Every "table" and "server-side check" below describes that mock, or the API contract that a future FastAPI backend is supposed to implement.

---

## 1. Overview

| Item | Value |
| --- | --- |
| Purpose | LMS + student billing frontend for a learning centre with 3 branches (Chilonzor, Yunusobod, Samarqand): registration, enrolments, groups, timetable, attendance, monthly billing, payments, debts, monthly accounting Excel (`README.md`, `CLAUDE.md`) |
| Status | **Active prototype / pilot.** 9 commits, all dated 2026-12-01 → 2026-12-02, one author. Concept doc versions v2.0 → v2.6 all within 2 days. Live demo is on Render (`vite.config.ts` `preview.allowedHosts: test-lms-e94f.onrender.com`) |
| Language/stack | TypeScript 5.6.3, React 18.3, Vite 7.3, wouter 3 (routing), TanStack Query 5, react-hook-form + zod, Radix/shadcn UI, Tailwind 3.4, recharts, exceljs 4.4 (export), date-fns 3. Tests: Vitest 2.1. Browser check: Playwright 1.49 (`package.json`) |
| Backend | **NONE in repo.** Planned FastAPI + PostgreSQL (`client/src/api/client.ts` header, `docs/API_CONTRACTS.md`) |
| Size | 128 TS/TSX files in `client/src`, ≈13.1k lines excluding `components/ui` (shadcn). Largest: `mock/server.ts` 1,665 lines, `lib/i18n.ru.ts` 1,523, `mock/workflows.test.ts` 777. `scripts/ui-check.mjs` 1,394 lines. Docs ≈2.3k lines |
| Tests | 82 tests, **all pass** (17 in `domain/billing.test.ts`, 65 in `mock/workflows.test.ts`). `tsc` passes with no errors. No backend tests (no backend). Playwright UI check script (`scripts/ui-check.mjs`), not run in this audit |
| CI | `.github/` exists but is **empty**: no workflows |
| Deploy files | No Dockerfile, no compose, no Procfile. `npm run build` → static `dist/public` (a committed-looking `dist/` exists locally but is in `.gitignore`). Render hosts it via `vite preview` |
| Env vars | `VITE_API_BASE_URL` (empty → mock API), `VITE_MOCK_LATENCY_MS` (testing loading states only). Replit-only: `REPL_ID`, `NODE_ENV` (`vite.config.ts`) |

**How to run:** `npm install && npm run dev` → http://localhost:5000 (mock API). Demo logins are listed in `README.md` and share one demo password defined in `client/src/mock/seed.ts`.

**Folder tree**

```
client/src/
  api/        contracts.ts (all data shapes) · endpoints.ts (69 endpoints) · client.ts (mock/HTTP switch) · hooks.ts
  app/        permissions.ts (roles, matrix, locks) · routes.ts · AppShell · auth.tsx · CommandPalette
  domain/     billing.ts — pure billing engine (+ billing.test.ts)
  mock/       server.ts (fake backend) · seed.ts (demo data) · ledger.ts · accounting.ts · workflows.test.ts
  features/   one folder per screen area (students, finance, timetable, attendance, reports, system…)
  components/ kit.tsx (design system) · ui/ (shadcn primitives)
  lib/        format.ts · i18n.ts + i18n.ru.ts · accountingExcel.ts · excel.ts · cookieUtils.ts
shared/schema.ts   leftover from another project (Ukrainian strings, "C# Unity implementation"); not used by the LMS
archive/           v1 code, not compiled (tsconfig excludes it)
docs/              BUSINESS_RULES, ROLE_PERMISSIONS, API_CONTRACTS, openapi.yaml, DESIGN, CHECKLIST, frontend-handoff
scripts/ui-check.mjs   Playwright verification of all roles × screen sizes
```

---

## 2. Features

Status meanings: **full** = UI and mock API work end to end (a real backend is still required); **partial** = some parts missing; **API-only** = contract and mock exist, no screen; **NONE** = not present.

| Feature | Description | Roles | Status | File |
| --- | --- | --- | --- | --- |
| Students | Register (with enrolments and first payment in one step), edit, archive, one workspace per student with tabs; duplicate-phone check (409) | dir, mgr, admin | full | `features/students/*`, `mock/server.ts` ~L590–640 |
| Teachers | List, create, edit; load (weekly hours), groups | dir, mgr, admin | full | `features/teachers/TeachersPage.tsx` |
| Courses | Course catalogue, monthly fee, price history | mgr (dir via settings) | full | `features/courses/CoursesPage.tsx` |
| Groups | CRUD, close, roster, attendance journal, weekly schedule | mgr, admin | full | `features/groups/*` |
| Schedule / lessons | Week grid, one-off lessons, weekly series (12 weeks generated), move this one or this and later, cancel/restore, conflict check (teacher/room/group), free rooms/teachers, branch working hours, holidays | mgr, admin edit; dir read | full | `features/timetable/*`, `mock/server.ts` `conflictsFor`, `generateLessons` |
| Enrolments | Multi-course per student, transfer, freeze/resume, terminate, billing version change | dir, mgr, admin | full | `features/students/EnrollmentDialogs.tsx` |
| Applications (leads) | List/create/reject | — | API-only (no screen uses `api.applications`) | `api/endpoints.ts` |
| Attendance | Teacher marks present/late/absent/excused per lesson; every student must be marked; edit window `attendanceEditDays`; director corrects later | teacher (write), dir (correct), dir/mgr (read) | full | `features/attendance/LessonPage.tsx`, `mock/server.ts` L865–887 |
| Grades | `grade` field on the attendance record (1..`gradeScale`) | — | **disabled** by `PILOT_REVOKED` (`grades.write` revoked for everyone); data kept | `app/permissions.ts` |
| Exams | — | — | **NONE** | — |
| Homework / topics | Lesson `topic`/`homework` fields | — | disabled (`lessons.content` revoked) | `app/permissions.ts` |
| Payments | Accept full or partial, per course or "oldest debt first"; receipt number; idempotency `requestId`; void, correct (void + new record), refund up to the advance | admin (accept), dir (correct/refund), mgr (read) | full | `features/finance/PaymentDialog.tsx`, `mock/server.ts` L1060–1145 |
| Debts | Computed debt/overdue list, due today, due soon, partial | dir, mgr, admin | full | `features/finance/DebtsPage.tsx`, `domain/billing.ts` |
| Adjustments / discounts | Percent/amount discount per billing version; write-off adjustments per obligation | dir | full | `POST /adjustments`, `billing.ts` |
| Expenses | Report section and Excel sheet exist but are **empty by design** ("no source") | — | **NONE** | `docs/BUSINESS_RULES.md` §6 |
| Reports / dashboard | Role dashboards; report sections (students, courses, lessons, attendance, payments, debts); monthly accounting report with draft → approved → archived → correction versions and month locking; 6-sheet Excel export | dir, mgr, admin | full (admin/branch/teacher report endpoints are API-only) | `features/dashboard/*`, `features/reports/*`, `mock/accounting.ts`, `lib/accountingExcel.ts` |
| Student cabinet | Own timetable, courses, attendance, payments/debt | student | full | `features/student/*` |
| Notifications (SMS/Telegram/email) | — | — | **NONE** (explicitly out of scope, `CLAUDE.md`) | — |
| File uploads | — (learning materials removed in v2.6; no import of any kind) | — | **NONE** | — |
| Excel export | exceljs, lazy-loaded | dir, mgr, admin | full | `lib/excel.ts`, `lib/accountingExcel.ts` |
| Settings | General settings, branches + working hours, holidays calendar, billing rules, payment methods | dir | full | `features/system/*` |
| Users / roles | Create users (temporary password), reset password, block; editable role → permission matrix with hard locks | dir | full | `features/system/UsersPage.tsx`, `RolesPage.tsx` |
| Audit log | Action log (who, when, action, entity, free-text details), searchable | dir | partial (no old/new values) | `mock/server.ts` `audit()`, `features/system/AuditPage.tsx` |
| i18n | Uzbek Latin (default) + Russian | all | full | `lib/i18n.ts`, `lib/i18n.ru.ts` |

---

## 3. Database

| Item | Value |
| --- | --- |
| Engine / version | **NONE.** Mock data lives in browser `localStorage` key `kingdom-lms-mock-db` as one JSON document (`mock/server.ts` L25–45) |
| ORM | NONE |
| Migration tool | NONE. In-code migration of the JSON document by version number (`MOCK_DB_VERSION = 7`, `migrate()` in `mock/server.ts`) |
| Schema source | TypeScript interfaces in `client/src/api/contracts.ts` and `MockDb` in `client/src/mock/seed.ts` L13–42. `docs/openapi.yaml` (438 lines) mirrors the endpoints |
| Money type | **Integer so'm** (TS `number`, validated `Number.isInteger`, max 100,000,000 per payment, `amountOf()` in `mock/server.ts`). No float, no string |
| IDs | String with prefix plus a global counter (`b-chi`, `TX-000123`, `nextId(prefix)` using `seq`). Receipts `KV-YYYY-NNNNNN`, counter per year |
| Branch model | `branchId` column on students, teachers, rooms, groups, enrolments, lessons, payments, adjustments, users (null = all branches), holidays (null = all) |
| Soft delete | Yes in practice: `active` flags (branches, rooms, courses, teachers, users, payment methods), `status` for students (`archived`), groups (`closed`), enrolments, payments (`voided`). **No DELETE endpoints** except `DELETE /holidays/{id}` |
| Timestamps | Partial: `registeredAt` (student), `createdAt` (application, payment, adjustment), `lastLoginAt` (user), event history on enrolments. **No `updated_at` anywhere** |
| Audit columns | `createdBy`/`createdByName` on payments; `voidedByName`, `setBy` on billing versions; `by` on price history; `registeredByName` on students. Mostly **names, not IDs** |
| Balances | Not stored. Obligations (monthly charges) and balances are computed on every read (`domain/billing.ts`) |

### Logical tables (from `contracts.ts` / `MockDb`)

PK is `id: string` unless noted. "?" = nullable. There are no real constraints: uniqueness and FKs are enforced only by code checks (or not at all).

| Table | Columns (type) | FKs | Unique / enums / notes |
| --- | --- | --- | --- |
| branches | code str, name str, address str, active bool, workingHours {start "HH:MM", end, days int[]} | — | code is meant to be unique (not enforced). workingHours is a nested JSON object |
| holidays | date date, name str, branchId? | branchId→branches | null = all branches |
| rooms | name, branchId, capacity int, equipment str, online bool, active bool | branchId | online rooms skip room-conflict checks |
| courses | name, level, description, durationMonths int, totalLessons int, lessonMinutes int, active bool, monthlyFee int, priceHistory [{from date, fee int, by str}] | — | priceHistory nested array |
| teachers | firstName, lastName, middleName, phone, email, branchId, subjects str[], maxWeeklyHours int, active | branchId | one branch per teacher |
| students | firstName, lastName, middleName, code str, birthDate? date, phone, guardianName, guardianPhone, branchId, status, registeredAt, registeredByName, notes | branchId | status enum `active, archived`; phone duplicate gives 409 unless `allowDuplicate` |
| groups | name, courseId, branchId, teacherId, roomId, capacity int, days int[] (1–7), startTime, durationMinutes, startDate, endDate?, status | course, branch, teacher, room | status enum `active, closed` |
| enrollments | studentId, groupId, courseId, branchId, status, startDate, endDate?, history [EnrollmentEvent], freezes [{from, to?, reason}], transferredFrom?, billing {mode, versions [{from, monthlyFee, discount{kind,value,reason}, setBy, reason}]} | student, group, course, branch, self (transferredFrom) | status `active, frozen, terminated, completed`; mode `enrollment, calendar`; discount kind `none, percent, amount`; event action `enrolled, transferred, frozen, resumed, terminated, completed, billing` |
| lessons | groupId, courseId, branchId, teacherId, roomId, date, start, end, topic, homework, status, cancelReason, attendanceTaken bool, seriesId? | group, course, branch, teacher, room | status `scheduled, done, cancelled`; courseId/branchId are denormalised copies |
| attendance | **map lessonId → [{studentId, mark, grade?, note}]** | lesson, student | mark `present, late, absent, excused`. Natural key (lessonId, studentId). Not a flat table |
| applications | fullName, phone, courseId, branchId, preferredTime, source, createdAt, status | course, branch | status `new, placed, rejected` |
| materials | courseId, title, url, kind, addedAt | course | stored but unused (v2.6) |
| users | username, fullName, role, branchId?, personId?, active, email, lastLoginAt? | branch; personId→teacher or student (polymorphic) | role `director, manager, admin, teacher, student`; username unique by code check |
| passwords | **map userId → plaintext password** | user | mock only — see §8 |
| rolePermissions | map role → permission[] | — | 29 permission codes |
| settings / billing | single objects (SystemSettings, BillingSettings) | — | billing: defaultMode, calendarDueDay 1–28, graceDays, firstCalendarMonth `full, prorated`, freezePolicy `skip, charge`, dueSoonDays, roundTo `1, 100, 1000` |
| paymentMethods | name, active | — | |
| payments | receiptNo, kind, studentId, branchId, enrollmentId?, amount int, date, methodId, reference, note, createdAt, createdBy, createdByName, status, voidReason, voidedAt?, voidedByName, correctionOf?, correctedBy?, requestId? | student, branch, enrollment, method, user, self ×2 | kind `payment, refund`; status `active, voided`; requestId gives idempotency (code check) |
| adjustments | obligationId, enrollmentId, studentId, branchId, amount int, reason, date, createdAt, createdByName | enrollment, student, branch; obligationId → computed obligation id `OB-{enrollmentId}-{yyyymmdd}` | |
| reports (monthly accounting) | month, version int, status, branchId?, generatedAt, generatedByName, automatic, approvedAt?, approvedByName, archivedAt?, correctionReason, supersedes?, checksOk, totals {…}, checks [...], sheets [...] | branch, self | status `live, draft, approved, archived, superseded`. Stores the full frozen workbook as JSON |
| audit | at, userId, userName, action, entity, entityId, details str | user | capped at 2,000 entries (`audit()` in `mock/server.ts`) |
| misc | seq int, receipts {year: int}, monthEndRuns str[] | — | counters / scheduler state |

**Indexes:** none (arrays scanned linearly).

```mermaid
erDiagram
  BRANCH ||--o{ ROOM : has
  BRANCH ||--o{ TEACHER : employs
  BRANCH ||--o{ STUDENT : registers
  BRANCH ||--o{ GROUP : runs
  BRANCH ||--o{ USER : "scopes (null=all)"
  BRANCH ||--o{ HOLIDAY : "null=all"
  COURSE ||--o{ GROUP : taught_as
  TEACHER ||--o{ GROUP : teaches
  ROOM ||--o{ GROUP : default_room
  GROUP ||--o{ LESSON : generates
  TEACHER ||--o{ LESSON : teaches
  ROOM ||--o{ LESSON : hosts
  STUDENT ||--o{ ENROLLMENT : has
  GROUP ||--o{ ENROLLMENT : contains
  COURSE ||--o{ ENROLLMENT : for
  ENROLLMENT ||--o| ENROLLMENT : transferredFrom
  LESSON ||--o{ ATTENDANCE : records
  STUDENT ||--o{ ATTENDANCE : marked
  STUDENT ||--o{ PAYMENT : pays
  ENROLLMENT ||--o{ PAYMENT : "targets (optional)"
  PAYMENT_METHOD ||--o{ PAYMENT : via
  PAYMENT ||--o| PAYMENT : correctionOf
  ENROLLMENT ||--o{ ADJUSTMENT : reduces
  USER |o--o| TEACHER : personId
  USER |o--o| STUDENT : personId
  BRANCH ||--o{ MONTHLY_REPORT : "scope (null=all)"
  USER ||--o{ AUDIT : acts
```

**Schema problems (if ported as-is to PostgreSQL)**
- Nested JSON for things that should be tables: `enrollments.history`, `freezes`, `billing.versions`, `courses.priceHistory`, `attendance` map, report `sheets`.
- `users.personId` is polymorphic (teacher **or** student) with no type column.
- Audit/author fields store **display names** (`createdByName`, `voidedByName`, `setBy`, `by`) instead of user IDs.
- No `updated_at`, no row versioning, no DB-level unique constraints (student code, username, receiptNo, requestId).
- Teacher belongs to exactly one branch; a student has one home branch (`branchId`), so a cross-branch enrolment model is undefined.
- Obligations are not stored, but adjustments reference them by a derived ID string, so a change in the period rules would orphan adjustments.
- Denormalised `courseId`/`branchId` on enrolments and lessons, with no consistency check if a group's course or branch changes.

---

## 4. Backend / API

**Architecture:** React page → `api.*` (`api/endpoints.ts`) → `request()` (`api/client.ts`). If `VITE_API_BASE_URL` is set, calls go to `fetch {base}/api/v1{path}` with `Authorization: Bearer <token>` and `Accept-Language`. Otherwise they go to `handleMockRequest()` (lazy import of `mock/server.ts`), which routes by path segment (`route()` L315–392), checks permissions, persists to `localStorage`, then strips finance keys and attendance figures for roles without the permission (`handleMockRequest` L306–313).

**Endpoints** (69 paths in `docs/openapi.yaml`; all implemented in `mock/server.ts`; base `/api/v1`; all require Bearer except login). Grouped for brevity:

| Method | Path | Purpose | Permission (mock) | Shape |
| --- | --- | --- | --- | --- |
| POST | /auth/login | username+password → session | public | `{username,password}` → `Session{token,user,permissions}` |
| GET | /auth/me · POST /auth/password | session; change password (≥8 chars) | any | `Session`; `{ok}` |
| GET | /search?q= | global search (students, groups, teachers, courses) | scoped by role | `SearchHit[]` |
| GET/POST/PATCH | /branches, /branches/{id} | branches | write: `branches.manage` | `Branch` |
| GET/POST/DELETE | /holidays, /holidays/{id} | holidays; auto-cancel/restore lessons | `branches.manage` | `{holiday, lessonsCancelled}` |
| GET/POST/PATCH | /rooms, /courses, /teachers (+/{id}) | catalogues | `rooms.write`, `courses.write`, `teachers.write` | `Room`, `CourseRow`, `TeacherRow` |
| GET/POST/PATCH | /students, /students/{id} | list (paged), register, edit | `students.read/write` | `Paged<StudentRow>`; `RegisterInput` → `RegisterResult` |
| GET | /students/{id}/progress, /account | academics; money ledger | read + `finance.read` | `StudentProgress`, `StudentAccount` |
| GET/POST | /enrollments, /{id}/transfer, /{id}/status; PATCH /{id}/billing | enrol, transfer, freeze/terminate, new billing version | `enrollments.write` | `Enrollment` |
| GET/POST | /applications, /{id}/reject | leads | `students.*` | `Application` |
| GET/POST/PATCH/PUT | /groups, /{id}, /check, /{id}/schedule, /{id}/close, /{id}/journal | groups, weekly schedule (regenerates future lessons) | `groups.write` | `GroupRow`, `Conflict[]` |
| GET/POST/PATCH | /lessons, /check, /series, /plan, /{id}, /{id}/cancel, /{id}/restore | timetable | `lessons.write` | `LessonRow`, `PlanCheck` |
| GET/PUT | /lessons/{id}/sheet | attendance roster / save | own lesson + `attendance.write`; read `attendance.read` | `LessonSheet` |
| GET/POST | /payments, /{id}, /{id}/void, /{id}/correct | list (paged + sum), accept, void, correct | read `finance.read`; accept `payments.write`; void/correct/refund `payments.correct` | `PaymentsPage`, `{payment, account}` |
| POST | /adjustments | write-off on one obligation | `payments.correct` | `Adjustment` |
| GET | /debts, /finance/summary, /me/account | computed debts; month totals; student's own account | `finance.read`; student | `DebtsPage`, `FinanceSummary`, `MyAccount` |
| GET/POST/PATCH/PUT | /payment-methods, /billing-settings | config | `paymentMethods.manage`, `billing.manage` | |
| GET/POST | /accounting/monthly, /monthly/{code}, /reports, /reports/{id}, /{id}/approve, /archive, /correct | monthly accounting workbook lifecycle | `accounting.export` / `accounting.approve` | `AccountingMonthly`, `MonthlyReport` |
| GET | /dashboards/admin, /reports/admin, /branch, /network, /teacher, /section | dashboards & reports | `reports.*` | see `contracts.ts` |
| GET/POST/PATCH/PUT | /users, /users/{id}, /{id}/reset-password, /roles, /roles/{role}, /settings, /audit | admin | `users.manage`, `roles.manage`, `settings.manage`, `audit.read` | |

**Business logic location:** `client/src/domain/billing.ts` (pure, tested; intended to be ported 1:1 to the backend) and `client/src/mock/server.ts`, `ledger.ts`, `accounting.ts` (everything else: scoping, conflicts, reports).

**Exact formulas**
- **Billing period** (`periodsFor`): *enrollment* mode means the period starts on the enrolment day each month (31st clamps to the month end), due on the start date. *Calendar* mode means calendar months, due on `calendarDueDay`; the first month is prorated by `(daysInMonth − day + 1) / daysInMonth` if `firstCalendarMonth = prorated`.
- **Obligation amount** = `base − discount − adjustment`, where base = `monthlyFee` of the billing version in force at the period start (× fraction, rounded to `roundTo`). Discount: percent → `round(base × pct / 100)`, capped at base; amount → `min(base, value)`. Frozen period (if `freezePolicy = skip` and the period *starts* inside a freeze) gives 0.
- **Deadline** = `dueDate + graceDays`. **Overdue** when `asOf > deadline && balance > 0`; `overdueDays = asOf − deadline`.
- **Allocation** (`computeAccount`): payments are processed by date. A course-specific payment closes that course's started months oldest-first; the remainder, and any payment without a course, closes the oldest started month of any course. Leftover money is credit (advance). Refunds take the newest advance first, then reopen the most recently paid months (LIFO).
- **Balance:** `charged = Σ amount (started periods)`, `paid = Σ payments − Σ refunds`, `debt = Σ balance (started)`, `overdue = Σ balance (overdue)`, `credit` = unapplied pool. Status: `overdue` > `due_soon` (next due within `dueSoonDays`, or any debt) > `advance` > `clear`.
- **Attendance %** (`rate()` in `mock/server.ts`): `round(100 × (present + late) / (marks − excused))`; null if no marks. "At risk" = below 75% in the last 30 days.
- **Grading:** average of non-null grades, 1 decimal; grade range 1..`gradeScale`. Disabled in the pilot.
- **Teacher on-time** = `% of done lessons with attendanceTaken`.

**Validation:** hand-written in the mock (`required()`, regexes for `DATE`/`TIME`, `amountOf()`, working hours, holidays, conflict checks, future-dated payments refused, month lock with 409 when the month's report is approved). zod is used only in forms.
**Logging:** NONE beyond the in-app audit list.
**Background jobs:** NONE. The month-end draft report is *simulated* on each request by `monthEndTick()` (`mock/server.ts` L276); the spec says a backend scheduler on the 1st at 00:05 (`BUSINESS_RULES.md` §6.2).
**Integrations:** amoCRM **NONE**; Google (OAuth/Sheets) **NONE** (only a proposed `POST /auth/google` in `docs/frontend-handoff.md` L716); SMS/Telegram **NONE**; payment providers (Click/Payme etc.) **NONE**. FMS/HRM/Executive dashboard integration is documentation only (`docs/API_CONTRACTS.md` L144–152).

---

## 5. Auth & permissions

| Item | Finding |
| --- | --- |
| Login | Username + password → token. Mock token is `mock-{userId}` (`session()` in `mock/server.ts`). Token and role are stored in a JS-readable cookie, `SameSite=Strict`, **not HttpOnly**, **not Secure** (`lib/cookieUtils.ts` L51–60). No refresh token, no expiry check (only cookie max-age). No Google OAuth |
| Roles | 5: director, manager, admin (branch administrator), teacher, student (`app/permissions.ts` L9) |
| Model | 29 permission codes. Default matrix (`DEFAULT_ROLE_PERMISSIONS`) is editable by the director, minus hard locks (`ROLE_LOCKED`) and pilot switches (`PILOT_REVOKED`) → `effectivePermissions()` |
| What each role can do | **Director:** all branches; read money; corrections/refunds/adjustments; approve accounting; users, roles, settings, audit; correct attendance after the window. Cannot accept payments or edit the timetable/groups. **Manager:** all branches; students, teachers, courses + prices, groups, rooms, timetable; money read-only; reports + Excel. **Admin:** own branch only; registration, enrolments, groups/rooms/timetable, accept payments, branch Excel. No attendance, refunds or prices. **Teacher:** attendance of own lessons only. **Student:** own cabinet |
| Server-side or frontend? | **Frontend-only in reality.** Checks exist in two places: the UI (`routes.ts` `allowed()`, `can()`) and the mock (`need()` is called 47 times in `mock/server.ts`). Both run in the user's browser, and the code says so: *"neither is security: real authorization must be enforced by the backend"* (`permissions.ts` L5–7, `README.md`) |
| Branch isolation | Modelled in the mock: `branchScope()` pins admin/teacher/student to `user.branchId`; director/manager see all or the branch they ask for; other-branch records return 403 (e.g. payments L1102, L1105). **Not enforceable**: all branches' data is in the same browser `localStorage`, so any user on the demo can read everything with dev tools. Only one branch per user (`branchId`), no multi-branch staff |
| Teacher scope | Groups where `teacherId = user.personId`; lessons filtered by `teacherId` (`mock/server.ts` L855–866) |
| Audit log | Yes, partial: `{at, userId, userName, action, entity, entityId, details}` written on writes (payments, attendance, roles, settings, passwords…). **No old/new values** (free-text `details` only), capped at 2,000 entries, stored in the same editable `localStorage` |

---

## 6. Frontend

| Item | Finding |
| --- | --- |
| Framework | React 18 SPA, Vite, wouter, TanStack Query (`useApi` / `useApiMutation` in `api/hooks.ts`), shadcn/Radix, Tailwind |
| Language | **Uzbek Latin (default) + Russian**, switched by a cookie at login or in the header. All strings go through `tl()`; Russian dictionary `lib/i18n.ru.ts` (1,523 lines). Date formatting is custom (`lib/format.ts`) |
| State/API | Single API layer; React Query cache; after writes it invalidates dashboards/accounts/debts/finance/reports; filters live in the URL; scroll restore (`app/scrollMemory.ts`) |
| Mobile | Teacher attendance sheet is touch-friendly: 4-button mark grid on phones (`grid-cols-4`, `h-10`/`pointer-coarse:h-11`), fixed bottom save bar with safe-area inset (`features/attendance/LessonPage.tsx` L65–79). Student role gets a bottom tab bar (`MOBILE_FIRST`). Not verified on a real device in this audit |

**Routes** (`app/routes.ts`):

| Path | Who can open |
| --- | --- |
| /dashboard | director, manager, admin, student |
| /students, /students/:id | director, manager, admin |
| /groups, /groups/:id, /courses, /teachers, /rooms | director, manager, admin (nav differs per role) |
| /timetable | director, manager, admin, student |
| /attendance | teacher (landing page) |
| /lessons/:id | teacher, director, manager (attendance.read/write) |
| /payments, /debts | director, manager, admin |
| /accounting/:id, /reports | director, manager, admin |
| /my/courses, /my/attendance, /my/payments | student |
| /settings (+ users, roles, branches, calendar, billing, general, audit) | director (manager sees the course-price part) |
| /profile | everyone |

---

## 7. Gap table vs Kingdom ERP

| Requirement | Have / Partial / None | Note + file |
| --- | --- | --- |
| One profile per student, multi-course enrolments | **Have** (UI + contract) | `Student` + many `Enrollment`; `features/students/StudentWorkspace.tsx`. One home branch per student |
| Group assignment / transfer | **Have** | `POST /enrollments/{id}/transfer` (new enrolment linked by `transferredFrom`) |
| Schedule management | **Have** | weekly series, one-offs, conflicts, holidays, working hours; `features/timetable/*` |
| Attendance (teacher only own groups, mobile) | **Have** (logic is UI/mock only) | `LessonPage.tsx`; edit window; mobile layout |
| Grades & exams | **Partial / None** | grades field exists but is pilot-disabled; exams NONE |
| Per-course payments with partial allocation | **Have** — strongest part | `domain/billing.ts` `computeAccount`, 17 unit tests |
| Debts / overdue | **Have** | computed; grace days; `/debts` |
| Expenses | **None** | empty "no source" sheet only |
| Dashboard & periodic reports | **Have** | role dashboards, report sections, monthly accounting with approval/locking, Excel |
| Multi-branch isolation | **Partial** | rules designed (`branchScope`) but not enforceable without a backend; one branch per user |
| 7 roles (Director, Branch Director, Manager, Admin, Teacher, Cashier, Super Admin), server-side | **Partial** | 5 roles (adds Student, which the ERP list lacks); **no Branch Director, Cashier or Super Admin**; checks are client-side only. Permission-matrix design is reusable |
| Google OAuth | **None** | only a proposal in `docs/frontend-handoff.md` §C.4 |
| Audit log with old/new values | **Partial** | action log without old/new values |
| Telegram/SMS notifications | **None** | out of scope per `CLAUDE.md` |
| Google Sheets import | **None** | no import of any kind (Excel export only) |
| PostgreSQL | **None** | no DB; localStorage mock |

---

## 8. Quality & risks

**Strengths**
- Clean single API boundary (`api/endpoints.ts` + `contracts.ts`): swapping the mock for a real backend needs no page changes if the backend matches the contract.
- Billing engine is pure, deterministic, documented (`BUSINESS_RULES.md`) and unit-tested; money is integer; corrections are new records (void/correct/refund/adjustment/billing version), nothing is overwritten.
- Good docs: OpenAPI, business rules with an explicit list of open policy decisions (D1–D12), permission matrix, checklist.
- Type check clean; 82/82 tests pass.

**Tech debt / dead code**
- `shared/schema.ts`: unrelated leftover (Ukrainian validation messages, "C# Unity implementation"); unused.
- `archive/` (43 files): old v1 code, not compiled.
- Unused API: `applications`, `reports.admin/branch/teacher`, `materials` data, grades/homework fields (pilot-disabled).
- Replit dev plugins in `vite.config.ts` / devDependencies.
- `mock/server.ts` is a 1,665-line god-file. It is throwaway by design, but it holds non-billing rules (conflicts, scoping, report building, the attendance window) that must be re-implemented in the backend.
- Many unused shadcn components (carousel, menubar, input-otp…).
- Very fast churn: roles changed 5 times in 2 days (v2.0→v2.5); many rules are provisional (`BUSINESS_RULES.md` §5.1).
- No CI (`.github/` empty).

**Security** (no backend, so issues are about the demo and the handoff)

| Issue | Where | Severity |
| --- | --- | --- |
| All authorization is client-side; anyone can edit `localStorage` or call the mock directly | `mock/server.ts`, `permissions.ts` | High if deployed with real data (documented as a simulation) |
| Passwords stored in **plaintext** in the mock DB, in `localStorage` | `seed.ts` L353, `server.ts` L323, L334 | Mock only; must not be ported |
| Guessable token `mock-{userId}` | `session()` | Mock only |
| Auth token in a non-HttpOnly, non-Secure cookie readable by JS | `lib/cookieUtils.ts` L51–60 | Medium (XSS exposure) for the real backend too |
| Shared demo password in source | `seed.ts` L45 | Demo only |
| Public Render demo runs `vite preview` (a dev server) | `vite.config.ts` | Low/medium |
| SQL injection / CORS | N/A (no server, no SQL) | — |
| Secrets in code | none found except the demo password; `.env.example` holds only a placeholder URL | — |

**Test/doc coverage:** billing engine and mock workflows are well covered; no component tests; the Playwright UI check exists but is not in CI. Docs are extensive and current (2026-12-02).

**Reuse verdict**

| Part | Verdict | Reason |
| --- | --- | --- |
| `domain/billing.ts` + tests | **Port** (to Python, 1:1, using the tests as acceptance criteria) | Sound, tested, policy-driven; the most valuable piece |
| `api/contracts.ts`, `docs/openapi.yaml`, `BUSINESS_RULES.md`, `ROLE_PERMISSIONS.md` | **Reuse as the spec** | Ready-made API and domain spec for FastAPI; normalise the nested JSON into tables |
| Frontend (`features/*`, kit, i18n) | **Reuse** if the ERP keeps a React SPA | Works against any backend that honours the contract; needs Google login, 2–3 new roles, expenses, notifications, import |
| Permission model | **Reuse the idea, rewrite server-side** | Good shape (permission codes + hard locks); must move to FastAPI and add branch-list scoping |
| `mock/server.ts` logic | **Rewrite** in the backend | Reference only; not secure, no persistence |
| Mock storage / auth | **Discard** | localStorage, plaintext passwords |
| `shared/`, `archive/` | **Delete** | dead |

---

## 9. Unknowns + questions for the project owner

| Unknown | Why unknown |
| --- | --- |
| Does any backend exist yet (FastAPI repo, DB)? | Not in this repo; only contracts |
| Are the 12 open billing decisions (D1–D12, `BUSINESS_RULES.md` §5.1) confirmed? | Marked "provisional" in the docs |
| Real data volume (students, payments/month) | Only seed data; affects whether compute-on-read balances scale |
| Is the Render demo used by real staff with real data? | Cannot tell from code; if yes, all data is per-browser and unsecured |
| Mobile behaviour on real phones | Layout reviewed in code only; screenshot runs not executed in this audit |
| What Playwright/ui-check last reported | Not run (read-only audit) |

Questions:
1. Will the ERP keep this React frontend, or only reuse its rules and contracts?
2. Should students keep logins (5th role) alongside the 7 ERP roles? How do Branch Director, Cashier and Super Admin map onto the 29 permissions (e.g. Cashier = `payments.write` without academics)?
3. Can staff work in several branches? The current model allows one `branchId` per user, teacher and student.
4. Should cross-branch enrolment be allowed (student at branch A, group at branch B)?
5. Expenses: owned by the ERP finance module? What categories and approval flow?
6. Should obligations (monthly charges) be stored in PostgreSQL, rather than recomputed, for reporting and performance?
7. Google OAuth for staff only, or for students too? Allowed domain(s)?
8. Is grading or exams needed in phase 1? Both are currently disabled or absent.
9. Which Google Sheets should be imported (students, payments history, debts), and with what columns?
10. Must the audit log keep old/new values for every entity, or only for money and attendance?

---

## Summary

- **Can:** full UI + mock for students (multi-course), groups, transfers, timetable with conflicts/holidays, teacher attendance (mobile-friendly), per-course monthly billing with partial-payment allocation, debts/overdue, void/correct/refund, monthly accounting report with approval/locking and a 6-sheet Excel export, role dashboards, editable permission matrix, Uzbek + Russian.
- **Cannot:** it has no backend, no database, no real authentication or authorization, no branch isolation that is enforceable, no expenses, no exams (grades disabled), no notifications, no Google OAuth or Sheets import, no old/new-value audit, and only 5 of the 7 ERP roles.
- **Verdict:** not an ERP base on its own, since there is no server side to reuse. It is a **strong spec and frontend base**: port `billing.ts` and its tests to FastAPI, build the PostgreSQL schema from `contracts.ts` (normalising the nested JSON), re-implement the mock's rules server-side, and keep the React UI if the ERP stays a SPA.
