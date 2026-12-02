# Kingdom Education LMS — frontend → backend handoff (PostgreSQL + FastAPI)

Prepared 2026-12-02 from the repository at `C:\Users\User\Downloads\unified-web-main\unified-web-main`. This is a report only: no source file was changed to write it.

## 0. How to read this report

### 0.1 Evidence labels

Every finding has one label. Square-bracket short forms are used in tables:

| Short form | Meaning |
| --- | --- |
| **[CODE]** | VERIFIED IN CODE. The file path (and component or function) is given next to it. |
| **[BROWSER]** | BROWSER OBSERVATION. Either taken from the demo findings in the request (deployed demo) or from the automated Playwright run described in §0.4. |
| **[REQ]** | PRODUCT REQUIREMENT, from the "latest product requirements" list (R1–R8) in the request. |
| **[PROPOSED]** | PROPOSED DESIGN. My recommendation for the backend; nothing in the repo implements it. |
| **[UNVERIFIED]** | Not confirmed. The file or workflow that needs checking is named. |

All paths are relative to the repo root. Frontend sources live in `client/src/`.

### 0.2 Two versions of the frontend exist. Read this first.

- **[CODE]** `git log` (as of 2026-12-02 10:51):

  | Commit | Date | What it is |
  | --- | --- | --- |
  | `76d4945` "change User Experience" | 2026-12-01 18:37 | the version shown on the deployed demo (see below) |
  | `f9f29fc` "fix all bugs" | 2026-12-02 10:32 | the "Pilot simplification v2.2" from `CLAUDE.md` (47 files) |
  | `653ff6e` "another commit" | 2026-12-02 10:51 | clickable attendance history, keyboard-openable table rows, a mock-only failure hook for tests, and the first 1136 lines of this report |

- **[CODE]** The navigation in `76d4945` (`git show 76d4945:client/src/app/permissions.ts`) matches the deployed-demo findings exactly. For example, the administrator has "Davomat" and "Qabul navbati", the teacher has "Bugun / Jadvalim / Guruhlarim / Natijalar", and the student has "Baholar" and "Uy vazifalari". So the deployed demo (https://test-lms-e94f.onrender.com/) is very probably built from `76d4945`. **[UNVERIFIED]**: confirm the deployed build hash on Render.
- **[CODE]** The **current code** (`653ff6e`) already implements most of R2, R3, R4, R5 and R6. Teachers are attendance-only. Administrators have no attendance. Every student name links to `/students/:id`. Payments have no transaction number. There is a recurring weekly schedule without dates. Reports are sectioned.
- **[CODE, uncommitted, in progress]** While this report was being finished (2026-12-02, after `653ff6e`), the working tree gained an **uncommitted timetable rework**: `Lesson.seriesId`; `POST /lessons/series {groupId, weekdays[], start, end, teacherId, roomId}` (one series per weekday, 12 weeks); `POST /lessons/plan` (dry run returning conflicts plus free rooms and teachers); and `PATCH /lessons/{id}` with `scope: "one" | "following"` (`client/src/api/endpoints.ts`, `contracts.ts`, `mock/server.ts`, `features/timetable/*`). It moves toward the `schedule_rules` design in §C.3.6 and §D.3, but it was **not** browser-tested here and may still change. **[UNVERIFIED]**: re-read §B.13 and §C.3.6 against it once it is committed.
- **This report describes the current code at `653ff6e`.** It calls this the "working tree", the code that will ship next. "HEAD (deployed)" in later sections means `76d4945`, the version on the demo site. Where that version behaves differently, the report says so.

### 0.3 The Uzbek "database and backend plan" and the TZ are not in the repo

- **[CODE]** `docs/` contains only `API_CONTRACTS.md`, `BUSINESS_RULES.md`, `CHECKLIST.md`, `DESIGN.md`, `ROLE_PERMISSIONS.md` and `openapi.yaml`. A search of every `.md/.txt/.pdf/.docx` file outside `node_modules` found no backend plan or TZ document (Uzbek or otherwise).
- Consequence: the table and endpoint names in §C and §D come from the **frontend's own contract** (`client/src/api/endpoints.ts`, `client/src/api/contracts.ts`, `docs/API_CONTRACTS.md`). They could **not** be aligned with the Uzbek plan. **[UNVERIFIED]**: put the plan and TZ in `docs/` and re-check §C/§D against them. §D.9 lists every name a reviewer should compare.
- **[CODE]** `shared/schema.ts` is an unrelated leftover. It holds a Zod login schema with Ukrainian messages ("Код ЄДЕБО…"), and nothing in `client/src` imports it. Ignore it.

### 0.4 Browser verification done for this report

- **[CODE]** `scripts/ui-check.mjs` is a Playwright script. It signs in as every role at desktop (1440×900), tablet (768×1024) and phone (360×740) sizes. It also runs the main workflows, sweeps every button for no-op handlers, checks that the manager never sees money, and measures timings.
- For this report, `653ff6e` was built into a temporary folder outside the repo, and an unmodified copy of `scripts/ui-check.mjs` was run against that build (only the port changed, because another preview server was using 4179). Results are in §B.19 (mobile and button audit) and are labelled [BROWSER].

### 0.5 Architecture facts the backend must know

| # | Fact | Label / source |
| --- | --- | --- |
| 1 | Every screen calls data only through `api.*` in `client/src/api/endpoints.ts`. `client/src/api/client.ts` is the only HTTP entry point. If `VITE_API_BASE_URL` is empty, requests go to the in-browser mock (`client/src/mock/server.ts`, persisted in `localStorage` key `kingdom-lms-mock-db`). If it is set, requests go to `fetch({base}/api/v1{path})` with `Authorization: Bearer <token>`. | [CODE] `client/src/api/client.ts` `request`, `viaHttp`, `viaMock` |
| 2 | Query strings drop `undefined`, `null`, `""` and the literal `"all"`. The backend must treat a missing param as "no filter". | [CODE] `client.ts` `queryString` |
| 3 | Errors: the frontend shows `body.message` (or a default Uzbek message per status 0/400/401/403/404/409/422/500). A 401 on anything except `/auth/login` clears the cookies and logs out. | [CODE] `client.ts` `MESSAGES`, `request` |
| 4 | The session token is kept in a cookie (`client/src/lib/cookieUtils.ts`) and re-validated with `GET /auth/me` on load. | [CODE] `client/src/app/auth.tsx` `AuthProvider` |
| 5 | After every write, React Query invalidates the `dashboards, accounts, debts, finance, reports` caches plus the resources the screen names. There is no websocket or push: dashboards poll every 60 s (admin and manager dashboards, teacher lesson list). | [CODE] `client/src/api/hooks.ts` `useApiMutation`, `ALWAYS`, `MONEY`; `refetchInterval: 60_000` in `AdminDashboard.tsx`, `ManagerDashboard.tsx`, `AttendancePage.tsx` |
| 6 | Money is integer so'm everywhere and never a float or string. Dates are `YYYY-MM-DD`, times `HH:MM`, timestamps ISO-8601. | [CODE] `client/src/api/contracts.ts` header |
| 7 | **Balances, debts, monthly charges ("obligations") and payment allocations are never stored.** They are recomputed on every read by the pure billing engine `client/src/domain/billing.ts`, which has tests in `billing.test.ts`. The file header says: "The FastAPI backend must port this module 1:1". | [CODE] `client/src/domain/billing.ts`, `client/src/mock/ledger.ts` |
| 8 | Fields marked FINANCE (`monthlyFee`, `priceHistory`, `billing`, `account`, `finance`) are removed from every response for callers without `finance.read`. Attendance fields (`attendanceRate`, `attendanceRate7d`, `attendanceOnTime`) are nulled, and `missingAttendance`/`atRisk` are emptied, for staff without `attendance.read`. The backend must do the same server-side. | [CODE] `client/src/mock/server.ts` `redact`, `hideAttendance`, `handleMockRequest` |
| 9 | The mock is not security. `permissions.ts` says so: "real authorization must be enforced by the backend". | [CODE] `client/src/app/permissions.ts` header |

---

## A. Role and route inventory

### A.1 Roles and data scope

| Role | Code | Data scope shown in UI (`ROLE_SCOPE`) | How the mock scopes data (`branchScope` in `client/src/mock/server.ts`) | Finance | Label |
| --- | --- | --- | --- | --- | --- |
| Direktor | `director` | "Barcha filiallar" | `branchId` query param if given, else all branches | yes | [CODE] |
| Menejer | `manager` | "Barcha filiallar · moliyasiz" | Same as director: all branches, or one branch through `?branchId=` | **never** (hard lock) | [CODE] |
| Administrator | `admin` | "O'z filiali" | Pinned to `user.branchId` (`BRANCH_PINNED = ["admin"]`); any `branchId` param is ignored | yes | [CODE] |
| Ustoz | `teacher` | "O'z guruhlari" | `user.branchId`, then further narrowed to groups where `group.teacherId === user.personId`, and to lessons where `lesson.teacherId === user.personId` | **never** (hard lock) | [CODE] |
| O'quvchi | `student` | "Faqat o'zi" | Only the student's own record (`user.personId`) and the groups of their non-terminated enrollments | own account only (`/me/account`) | [CODE] |

Sources: `client/src/app/permissions.ts` (`ROLES`, `ROLE_SCOPE`, `BRANCH_PINNED`, `FINANCE_LOCKED`), `client/src/mock/server.ts` (`branchScope`, `visibleGroups`, `canSeeStudent`).

**Branch access and finance access are separate concepts today, but only partly [CODE].**
- Finance is **permission-based** (`finance.read`, `payments.write`, …). It is hard-locked off for `manager` and `teacher` by `FINANCE_LOCKED`, whatever the role matrix says (`effectivePermissions`), and the mock refuses to grant it (`PUT /roles/{role}` → 422).
- Branch access is **role-based**, not per user. Admin is pinned to `user.branchId`. Director and manager see everything. There is no "allowed branches" list per user.
- **[CODE] inconsistency:** the UI decides whether to show a branch filter with `multiBranch = !session.user.branchId` (`StudentsPage.tsx`, `DebtsPage.tsx`, `PaymentsPage.tsx`, `TimetablePage.tsx`, `GroupsPage.tsx`, `TeachersPage.tsx`). The server decides scope by role. If a manager account were ever given a `branchId` (the Users screen allows it, `UsersPage.tsx`), the UI would hide the branch filter while the API still returned all branches.
- **[REQ R1]** The manager keeps access to all branches, and branch access stays separate from finance access.
- **[PROPOSED]** The backend should model branch access as data: a `user_branch_access(user_id, branch_id)` table, or an `all_branches` flag. Finance stays as permissions. The session should return `branchIds: string[] | "all"`, and the frontend should key its branch filter on that, not on `user.branchId` (see §C.3 and §D.7).

### A.2 Effective permissions per role (working tree)

**[CODE]** `effectivePermissions(role, stored)` in `client/src/app/permissions.ts` computes what a role can really do. It takes the stored matrix (`DEFAULT_ROLE_PERMISSIONS`, editable by the director), removes finance permissions for `FINANCE_LOCKED` roles, and removes the pilot switches in `PILOT_REVOKED`. It is applied both to the session and to every mock request (`context()` in `server.ts`).

| Permission | director | manager | admin | teacher | student |
| --- | :-: | :-: | :-: | :-: | :-: |
| students.read | ✓ | ✓ | ✓ | | |
| students.write | ✓ | | ✓ | | |
| enrollments.write | ✓ | | ✓ | | |
| courses.write | ✓ | | | | |
| groups.write | ✓ | | ✓ | | |
| teachers.write | ✓ | | ✓ | | |
| rooms.write | ✓ | | ✓ | | |
| lessons.write | ✓ | | ✓ | | |
| lessons.content (topics, homework, materials) | ✗ pilot | ✗ pilot | ✗ pilot | ✗ pilot | |
| attendance.write | | | ✗ pilot | ✓ | |
| attendance.read | ✓ | ✓ | ✗ pilot | (own lessons, by role) | |
| grades.write | ✗ pilot | ✗ pilot | | ✗ pilot | |
| academic.read | ✓ | ✓ | ✓ | | |
| reports.branch | ✓ | | ✓ | | |
| reports.network | ✓ | ✓ | | | |
| reports.teacher | | | | ✗ pilot | |
| reports.self | | | | | ✓ |
| finance.read | ✓ | 🔒 | ✓ | 🔒 | |
| payments.write | ✓ | 🔒 | ✓ | 🔒 | |
| payments.correct (void, correct, refund, adjust, change price) | ✓ | 🔒 | ✓ | 🔒 | |
| paymentMethods.manage | ✓ | 🔒 | ✓ | 🔒 | |
| billing.manage | ✓ | 🔒 | | 🔒 | |
| accounting.export / accounting.approve | ✓ / ✓ | 🔒 | | 🔒 | |
| users.manage, roles.manage | ✓ (locked grant) | | | | |
| branches.manage, settings.manage, audit.read | ✓ | | | | |

✗ pilot = removed by `PILOT_REVOKED`. 🔒 = removed by `FINANCE_LOCKED`.

Notable findings:
- **[CODE]** Admin holds `paymentMethods.manage`. Payment methods are **global**: the mock's `paymentMethods()` has no branch filter. So a branch administrator can rename or deactivate a payment method for every branch, through `/settings/billing` (`client/src/features/system/BillingPage.tsx`). **[PROPOSED]** Restrict this to the director, or make methods branch-scoped.
- **[CODE]** The admin's `rooms.write` and `teachers.write` are branch-pinned (the mock checks `inBranch` on update and forces `branchId = user.branchId` on create).
- **[CODE]** The teacher's only stored permission left is `attendance.write`. Teacher visibility of their own lessons and sheets is granted **by role** in the mock (`lessonsRoute`, `own`), not by a permission.

### A.3 Sidebar / navigation per role

**[CODE]** Navigation comes from `NAVIGATION` in `client/src/app/permissions.ts`. `AppShell.tsx` `useNav()` removes any item whose route the session cannot open (`accessFor` and `allowed` in `client/src/app/routes.ts`). The student gets a phone bottom tab bar (first 4 items plus "Yana"), because `MOBILE_FIRST = ["student"]`. All other roles get a sidebar, which becomes a left sheet on phones.

| Role | Working tree (next release) | HEAD = deployed demo ([CODE] `git show 76d4945:…permissions.ts`, matches [BROWSER] findings) |
| --- | --- | --- |
| director | Bosh sahifa · **Moliya:** To'lovlar, Qarzdorlar, Oylik hisobot · **O'quv jarayoni:** O'quvchilar, Guruhlar, Dars jadvali, Ustozlar, Hisobotlar · Sozlamalar | same |
| manager | Bosh sahifa, O'quvchilar, Guruhlar, Dars jadvali, Ustozlar, Kurslar, Hisobotlar | same |
| admin | Bosh sahifa, O'quvchilar, To'lovlar, Qarzdorlar, Dars jadvali, Guruhlar, Hisobotlar · **Boshqaruv:** Xonalar, Yozilishlar, Ustozlar, Sozlamalar | adds **Davomat** (`/attendance`), and "Qabul navbati" instead of "Yozilishlar" |
| teacher | **Davomat** (`/attendance`) only. Home is `/attendance` (`HOME` in `permissions.ts`). | Bugun (`/dashboard`), Jadvalim (`/timetable`), Guruhlarim (`/groups`), Natijalar (`/reports`) |
| student | Bosh sahifa, Jadval, To'lovlar (`/my/payments`), Davomat (`/my/attendance`), Kurslarim (`/my/courses`) | adds **Baholar** (`/my/progress`) and **Uy vazifalari** (`/my/homework`) |

- **Expenses.** **[CODE]** No role has an expenses menu item. No expense entity exists in `contracts.ts`, `endpoints.ts` or `mock/seed.ts`. The monthly accounting workbook has 10 sheets and none of them is expenses (`client/src/mock/accounting.ts`: 01 Umumiy … 10 Davomat). The only trace is the report section `expenses`, which returns `missingSource: "Xarajatlar hali tizimda yuritilmaydi…"` (`server.ts` `buildSection`). This matches the [BROWSER] observation that the director has no Expenses item: expenses exist **only in the spec**. `docs/API_CONTRACTS.md` §Integration assigns expenses to the future FMS.
- **Global search (Ctrl+K).** **[CODE]** `AppShell.tsx` shows the search button and the Ctrl/⌘+K shortcut only for director, manager and admin (`searchable = role !== "student" && role !== "teacher"`). `CommandPalette.tsx` calls `GET /search?q=` (2+ characters, debounced 200 ms). Results link students to `/students/{id}`, groups to `/groups/{id}`, teachers to `/teachers?id={id}`, and courses to `/courses`. Quick actions are filtered by permission.

### A.4 Route table, guards and who can open each route

**[CODE]** Routes are declared in `client/src/app/routes.ts` (`ROUTES`). The guard is `allowed(access, role, can)`: a route is open if it has no rules, or the role is listed, or the user has **any** of the listed permissions. A blocked route renders `Forbidden` and an unknown one renders `NotFound` (`client/src/App.tsx`). `/` and `/login` redirect to `HOME[role]`. For the teacher, `/dashboard` also redirects to `/attendance`. Every page is lazy-loaded.

"Who passes" is computed from the effective matrix in §A.2. "Nav?" says whether the role has a sidebar item for the route.

| Path | Guard (any of) | Component (file) | Who passes | Nav? / how reached otherwise |
| --- | --- | --- | --- | --- |
| `/dashboard` | — | `features/dashboard/DashboardPage.tsx` → `DirectorDashboard`, `ManagerDashboard`, `AdminDashboard`, `StudentDashboard`; the teacher is redirected | all | all except teacher |
| `/students` | students.read | `features/students/StudentsPage.tsx` | dir, mgr, admin | nav |
| `/students/:id` | students.read | `features/students/StudentProfilePage.tsx` → `StudentWorkspace.tsx` | dir, mgr, admin | every student name link |
| `/enrollments` | enrollments.write | `features/enrollments/EnrollmentsPage.tsx` | dir, admin | admin nav; director via the Ctrl+K "Yozilishlar" action |
| `/groups`, `/groups/:id` | academic.read, students.read | `features/groups/GroupsPage.tsx`, `GroupDetailPage.tsx` | dir, mgr, admin | nav |
| `/courses` | academic.read, students.read | `features/courses/CoursesPage.tsx` | dir, mgr, admin | manager nav; director via the Settings card "Kurslar va narxlar"; **admin URL only** |
| `/teachers` | academic.read | `features/teachers/TeachersPage.tsx` | dir, mgr, admin | nav |
| `/rooms` | academic.read | `features/rooms/RoomsPage.tsx` | dir, mgr, admin | admin nav; director via the Settings card; **manager URL only** (read-only) |
| `/timetable` | academic.read, students.read, or role student | `features/timetable/TimetablePage.tsx` | dir, mgr, admin, student | nav |
| `/attendance` | attendance.write | `features/attendance/AttendancePage.tsx` | **teacher only** | teacher nav and home |
| `/lessons/:id` | attendance.write, attendance.read | `features/attendance/LessonPage.tsx` | teacher (edit own), dir and mgr (read-only) | teacher lesson cards; manager dashboard rows; timetable panel; group "Darslar" tab |
| `/reports` | reports.branch, reports.network | `features/reports/ReportsPage.tsx` | dir, mgr, admin | nav |
| `/payments` | finance.read | `features/finance/PaymentsPage.tsx` | dir, admin | nav |
| `/debts` | finance.read | `features/finance/DebtsPage.tsx` | dir, admin | nav |
| `/accounting`, `/accounting/:id` | accounting.export, accounting.approve | `features/accounting/AccountingPage.tsx`, `ReportPage.tsx` | **director only** | director nav |
| `/my/courses`, `/my/attendance`, `/my/payments` | reports.self | `features/student/CoursesPage.tsx`, `AttendancePage.tsx`, `PaymentsPage.tsx` | student | nav |
| `/settings` | users/roles/branches/settings.manage, audit.read, billing.manage, paymentMethods.manage, courses.write | `features/system/SettingsHub.tsx` | dir, **admin** (through paymentMethods.manage) | nav |
| `/settings/users` | users.manage | `features/system/UsersPage.tsx` | dir | settings card |
| `/settings/roles` | roles.manage | `features/system/RolesPage.tsx` | dir | settings card |
| `/settings/branches`, `/settings/calendar` | branches.manage | `features/system/BranchesPage.tsx`, `CalendarPage.tsx` | dir | settings card |
| `/settings/billing` | billing.manage, paymentMethods.manage | `features/system/BillingPage.tsx` | dir, admin | settings card |
| `/settings/general` | settings.manage | `features/system/SettingsPage.tsx` | dir | settings card |
| `/settings/audit` | audit.read | `features/system/AuditPage.tsx` | dir | settings card |
| `/profile` | — | `features/profile/ProfilePage.tsx` | all | user menu; "Profil va parol" on phones |

Routes that existed in `76d4945` (deployed) and were removed in `f9f29fc` ([CODE] `git show 76d4945:client/src/app/routes.ts`; the files below were deleted in that commit):
- `/my/homework` (`features/student/HomeworkPage.tsx`) and `/my/progress` (`features/student/ProgressPage.tsx`).
- `TeacherDashboard.tsx` and `StudentDrawer.tsx`.
- In HEAD, teachers could also open `/groups`, `/groups/:id`, `/timetable` and `/reports` (via `roles: ["teacher"]` and `reports.teacher`).

### A.5 Deep links (URL state)

**[CODE]** Pages keep filters and open panels in the query string through `useUrlState` (`client/src/components/kit.tsx`), so every state below can be bookmarked or linked:

| URL | Opens | Set by |
| --- | --- | --- |
| `/students?new=1` | Registration drawer `RegisterDrawer` | Admin dashboard "Yangi o'quvchi", Ctrl+K, group "Yangi o'quvchi" |
| `/students?filter=new\|debtors\|risk\|frozen&q=&course=&group=&branch=&sort=&page=` | Filtered list (`risk` is shown only with attendance.read; `debtors` only with finance.read) | dashboard counters |
| `/students/{id}?tab=overview\|money\|courses\|attendance\|history&enroll=1` | Student workspace on a tab; `enroll=1` opens "Kurs qo'shish" | debt rows (`tab=money`), enrollments list (`tab=courses`), registration duplicate warning (`enroll=1`) |
| `/payments?new=1` | Payment dialog with no student chosen | Ctrl+K "To'lov qabul qilish" |
| `/payments?id={TX}&period=today\|week\|month\|custom&from=&to=&method=&kind=&status=&branch=` | Payment drawer with receipt, void and correct | dashboard "Bugun qabul qilindi" |
| `/debts?filter=overdue\|today\|due_soon\|all&days=&sort=&branch=` | Debtors list | admin dashboard |
| `/groups?new=1`, `/groups/{id}` | New group drawer; group page | Ctrl+K |
| `/teachers?id={id}` / `?new=1` | Teacher drawer | Ctrl+K teacher hits |
| `/courses?id=` / `?new=1` | Course drawer | — |
| `/rooms?id=&week=&branch=` | Room week grid | admin dashboard "Hozir bo'sh xonalar" |
| `/timetable?view=day\|week&date=&lesson=&branch=&teacher=&group=&room=` | Calendar on a date with the lesson panel open | admin dashboard lesson rows and conflicts |
| `/reports?section=&period=&from=&to=&branch=` | Report section | director and manager dashboards (`?branch=`) |
| `/dashboard?branch=` | Manager dashboard for one branch | manager |
| `/accounting/{reportId}` | Monthly report page | director dashboard "tasdiqlanmagan" item |

### A.6 Modals, drawers and sheets (inventory)

**[CODE]** These come from `Modal`, `Drawer` and `ConfirmDialog` in `client/src/components/kit.tsx`, plus shadcn `Sheet` and `CommandDialog`.

| Component | File | Opened from | Writes |
| --- | --- | --- | --- |
| `RegisterDrawer` (new student, multi-course, optional first payment) | `features/students/RegisterDrawer.tsx` | Students page, `?new=1` | `POST /students` |
| `PaymentDialog` (payment or refund) | `features/finance/PaymentDialog.tsx` (re-exported from `finance/components.tsx`) | admin dashboard (quick action + row "To'lov"), Students row "To'lov", Debts row "To'lov", Payments "To'lov qabul qilish", student workspace (header + course card), `StudentMoney` | `POST /payments` |
| `VoidDialog`, `CorrectDialog`, `AdjustDialog`, `BillingDialog` | `features/finance/components.tsx` | Payments drawer, `StudentMoney` tab | `POST /payments/{id}/void`, `/payments/{id}/correct`, `POST /adjustments`, `PATCH /enrollments/{id}/billing` |
| Payment detail `Drawer` | `features/finance/PaymentsPage.tsx` | row click | — |
| `EnrollDialog` (add course to an existing student) | `features/students/EnrollmentDialogs.tsx` | student workspace "Kurs qo'shish", `?enroll=1` | `POST /enrollments` |
| `TransferDialog` (same-course group change or other course) | same file | student workspace ⋯ menu, group roster "Ko'chirish" | `POST /enrollments/{id}/transfer` |
| `StatusDialog` (freeze, resume, terminate with reason) | same file | student workspace ⋯ menu, group roster | `POST /enrollments/{id}/status` |
| Archive `ConfirmDialog` | `features/students/StudentWorkspace.tsx` | ⋯ "Arxivlash" | `PATCH /students/{id}` `{status}` |
| `EditStudent` (inline form, not a modal) | same file | "Tahrirlash" | `PATCH /students/{id}` |
| `GroupFormDrawer` | `features/groups/GroupsPage.tsx` | "Yangi guruh", `?new=1` | `POST /groups/check`, `POST /groups` |
| `AddStudent` modal, close-group confirm, `LessonDialog` | `features/groups/GroupDetailPage.tsx` | group page | `POST /enrollments`, `POST /groups/{id}/close`, lessons |
| `LessonDialog` (weekly schedule / one-off lesson / edit lesson; cancel and restore) | `features/timetable/LessonDialog.tsx` | timetable "Dars qo'shish", hover slot, room free window, group "Darslar" tab, rooms page | `PUT /groups/{id}/schedule`, `POST /lessons`, `PATCH /lessons/{id}`, `/cancel`, `/restore`; probes `/groups/check`, `/lessons/check` |
| `LessonPanel` (side panel on wide screens, bottom `Sheet` on phones) | `features/timetable/LessonPanel.tsx` | lesson click | reschedule suggestions → `PATCH /lessons/{id}` |
| Conflict-on-drop `Modal`, cancel-lesson `ConfirmDialog` | `features/timetable/TimetablePage.tsx` | drag and drop, panel | `PATCH /lessons/{id}` `ignoreConflicts`, `/cancel` |
| `TeacherDrawer` | `features/teachers/TeachersPage.tsx` | row, `?id=`, `?new=1` | `POST/PATCH /teachers` |
| Course `Drawer` + `Materials` | `features/courses/CoursesPage.tsx` | row, `?new=1` | `POST/PATCH /courses`, `POST /courses/{id}/materials` |
| Room `Modal` | `features/rooms/RoomsPage.tsx` | "Yangi xona", "Xonani tahrirlash" | `POST/PATCH /rooms` |
| User `Modal`, temporary password `Modal` | `features/system/UsersPage.tsx` | — | `POST/PATCH /users`, `/reset-password` |
| Holiday `Modal`, remove `ConfirmDialog` | `features/system/CalendarPage.tsx` | — | `POST/DELETE /holidays` |
| Payment method `Modal` | `features/system/BillingPage.tsx` | — | `POST/PATCH /payment-methods` |
| Approve / archive / correct `ConfirmDialog` | `features/accounting/ReportPage.tsx` | — | `/accounting/reports/{id}/approve\|archive\|correct` |
| Receipt `Modal` | `features/student/PaymentsPage.tsx` | student payment row | — |
| `CommandDialog` (Ctrl+K) | `app/CommandPalette.tsx` | header | — |
| Mobile nav `Sheet` | `app/AppShell.tsx` | ☰ / "Yana" | — |

### A.7 Shared screens and how role or branch changes them

| Screen | Roles | What changes by role or branch | Label |
| --- | --- | --- | --- |
| `StudentWorkspace` (`/students/:id`) | dir, mgr, admin | Finance roles see total debt, overdue amount, next payment, per-course debt cards, "To'lovlar" tab and payment buttons. The manager sees only courses, history and "Davomat" (attendance.read). The admin sees no attendance. Write buttons depend on `students.write`, `enrollments.write`, `payments.write`. | [CODE] `StudentWorkspace.tsx` `Header`, `allowed()` |
| `TimetablePage` | dir, mgr, admin, student | Editing (drag, create, cancel) needs `lessons.write` (dir, admin). The branch filter is shown only when `!user.branchId`. Students see "Mening jadvalim" without filters or the room availability block. | [CODE] `TimetablePage.tsx` |
| `LessonPage` | teacher, dir, mgr | Editable only when `sheet.editable` is true (the server decides: teacher, own lesson, inside the edit window). Read-only otherwise. | [CODE] `LessonPage.tsx`, `server.ts` `lessonsRoute` |
| `ReportsPage` | dir, mgr, admin | The section list is filtered by permission (attendance needs `attendance.read`; payments, debts and expenses need `finance.read`). The branch filter and per-branch table appear only with `reports.network`; the admin is pinned to their own branch. | [CODE] `ReportsPage.tsx` `SECTIONS` |
| `GroupsPage` / `GroupDetailPage` | dir, mgr, admin | Attendance column and journal tab need `attendance.read` (dir, mgr). The money column needs `finance.read`. Roster actions need `enrollments.write`. The settings tab needs `groups.write`. | [CODE] |
| `DashboardPage` | all | A different component per role, one bundle each. | [CODE] `DashboardPage.tsx` `BY_ROLE` |
| Students, Payments, Debts, Teachers, Groups lists | multi-branch roles | Show a "Filial" filter plus a branch column/subtitle when `!session.user.branchId`. | [CODE] |
| `/dashboards/admin` API | admin, manager, director | One endpoint serves three dashboards: admin (own branch), manager (`?branchId=`, no finance block) and director (all branches, used only for attention items). | [CODE] `server.ts` `adminDashboard` |

---

## B. Screen-by-screen integration map

Every screen below gets its data **today from the in-browser mock API** (`client/src/mock/server.ts`, stored in `localStorage`), unless a row says otherwise. Nothing calls a real server yet. Static fixtures appear only in `client/src/mock/seed.ts` (demo data, generated relative to today), in `LoginPage.tsx` `DEMO_ACCOUNTS`, and in a few UI lists (discount reasons in `finance/components.tsx`, level options in `CoursesPage.tsx`).

Shared behaviour on every screen [CODE] `client/src/components/kit.tsx`:
- `DataTable` shows skeleton rows while loading, `ErrorState` with a "retry" button on error, and `EmptyState` when there are no rows.
- Sorting is **client-side on the rows it holds**. When a table is server-paged (Students, Payments, Debts), a column sort reorders **only the current page**.
- Writes go through `useApiMutation`. Success shows a toast. Failure shows a destructive toast "Saqlanmadi" with the server `message`, unless the screen handles errors inline (payment dialog, attendance sheet).

### B.1 Login and session — `client/src/features/auth/LoginPage.tsx`, `client/src/app/auth.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Users | everyone | [CODE] |
| Form | Login and Parol are required (client message "Login va parolni kiriting."), with a show/hide password toggle. | [CODE] |
| Write | `POST /auth/login {username, password}` → `Session {token, user: User, permissions: Permission[]}`. Mock errors: 401 "Login yoki parol noto'g'ri.", 403 "Hisob bloklangan…". Sets `lastLoginAt`. | [CODE] `server.ts` `route` |
| Session restore | `GET /auth/me` on load when the cookie has a token. On failure the cookies are cleared. | [CODE] `auth.tsx` |
| Logout | **Client-only**: clears the cookie and the cache. No server call, so the token is never revoked. | [CODE] `auth.tsx` `logout` |
| Demo shortcuts | 6 buttons (Direktor, Menejer, Administrator, Ustoz, O'quvchi, Administrator (Yunusobod)) and a "reset demo data" link, shown **only when `USING_MOCK_API`**. The `admin3.demo` Samarqand account exists in the seed but has no button. | [CODE] mock-only |
| Token | `mock-<userId>`. Not a JWT, and it never expires. | [CODE] `server.ts` `session`, `context` |
| Session timeout | `SystemSettings.sessionTimeoutMinutes` can be edited in Settings, but **nothing enforces it**: there is no reference outside the settings form and the contract. | [CODE] grep |
| Google sign-in | **Nothing in the code** (no "google", "oauth" or OIDC anywhere in `client/src`). See §C.4. | [CODE] |
| Changes under requirements | Google sign-in replaces username and password for staff (§C.4). The demo shortcuts must stay mock-only. | [REQ]/[PROPOSED] |

### B.2 Administrator dashboard — `client/src/features/dashboard/AdminDashboard.tsx`

Used by the branch administrator as the daily workspace.

| Item | Detail | Label |
| --- | --- | --- |
| Read | `GET /dashboards/admin` (no params; the admin is pinned to their branch), re-polled every 60 s. Fields used: `todayLessons[]` (LessonRow), `conflicts[] {a, b, kinds}`, `newStudents[] {id, name, code, registeredAt, groups}`, `freeRoomsNow[] {id, name, freeUntil}`, `newRegistrations7d`, and `finance {receivedToday, paymentsToday, overdueDebtors, overdueDebt, dueSoon, dueTodayCount, overdue[], dueToday[], upcoming[]}` (DebtRow, 6 each). | [CODE] |
| Computed but unused by this screen | `upcomingLessons`, `activeStudents`, `activeGroups`, `newApplications`, and the attendance fields `attendanceRate7d`, `missingAttendance`, `atRisk`. The mock nulls or empties the attendance fields for the admin. | [CODE] `server.ts` `adminDashboard`, `hideAttendance` |
| Quick actions | "Yangi o'quvchi" → `/students?new=1`; "To'lov qabul qilish" → `PaymentDialog` with a student search; "Dars jadvali" → `/timetable`; "Qarzdorlar" → `/debts` (badge = overdue debtors). | [CODE] |
| Status strip (links) | Received today → `/payments?period=today`; overdue → `/debts`; due today → `/debts?filter=today`; new students (7 days) → `/students?filter=new`; conflicts → `/timetable`. | [CODE] |
| Panels | Today's lessons (row → `/timetable?view=day&date=…&lesson=…`). Payments with tabs overdue / today / upcoming: each row has the student name → `/students/{id}` and a "To'lov" button → `PaymentDialog(studentId)`. Conflicts (top 3 → timetable). New students (→ profile). Free rooms now (→ `/rooms?id=`). | [CODE] |
| States | Skeletons while loading; `ErrorState` with retry; empty texts per panel. | [CODE] |
| R3 (no attendance for admin) | Done in the working tree: no attendance alert panel. **HEAD** (deployed) shows "attendance alerts" ([BROWSER]). Backend: `/dashboards/admin` should not compute attendance figures for callers without `attendance.read`. | [CODE]/[BROWSER]/[PROPOSED] |
| R4 (name → profile) | Done for the payment lists and new students. | [CODE] |

### B.3 Director dashboard — `client/src/features/dashboard/DirectorDashboard.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Reads | `GET /finance/summary` (current month), `GET /reports/network`, `GET /dashboards/admin` (all branches; used only for attention items), `GET /accounting/reports`. | [CODE] |
| KPIs | Revenue this month (`received`), received today, debt with debtor count, active students (`network.totals.activeStudents`). | [CODE] |
| Branch table | Network report merged with `finance.byBranch`: students, attendance, revenue this month, debt, debtors. Row → `/reports?branch={id}`. | [CODE] |
| Attention list | Unapproved draft for a past month → `/accounting/{id}`; overdue debtors → `/debts`; "N lessons without attendance" (**not clickable**, plain `<li>`); conflicts → `/timetable`. | [CODE] |
| Filters | None: no period or branch selector on this screen. | [CODE] |
| Backend note | It calls the heavy `/dashboards/admin` for all branches only to count conflicts and missing attendance. **[PROPOSED]** Add a light `GET /dashboards/director` (§C.3). | [CODE]/[PROPOSED] |

### B.4 Manager dashboard — `client/src/features/dashboard/ManagerDashboard.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Branch selection | `?branch=` with a "Barcha filiallar" default. All-branch totals come from `network.totals`; a single branch comes from `network.branches[i]`. | [CODE] |
| Reads | `GET /reports/network`, `GET /dashboards/admin?branchId=` (60 s poll). No finance call. The mock redacts `finance` anyway. | [CODE] |
| KPIs | Active students (→ `/students?branch=`), attendance over 30 days, today's lessons (→ `/timetable?branch=`), lessons missing attendance. | [CODE] |
| Panels | Today's lessons (row → `/lessons/{id}`, a read-only sheet). Branch comparison (`NetworkTable` from `features/reports/views.tsx`: students, 6-month growth, group occupancy, attendance, retention, room utilisation; row → filter that branch). Attention: conflicts (not clickable) and missing attendance (→ `/lessons/{id}`). | [CODE] |
| R1 | The manager sees all branches with a branch filter and has no money. Done. | [CODE] |

### B.5 Students list — `client/src/features/students/StudentsPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Users | director, manager, admin | [CODE] |
| Read | `GET /students?q=&groupId=&courseId=&filter=new\|debtors\|risk\|frozen&sort=name\|registered\|attendance\|debt&branchId=&page=&pageSize=25` → `Paged<StudentRow>`. `StudentRow` = Student plus `activeCourses`, `groupNames[]`, `attendanceRate`, `averageGrade`, and `account?: BalanceSummary` (finance only). | [CODE] |
| Search rules (mock) | Case-insensitive substring over "last first middle phone code guardianPhone". A query that is only digits and phone characters (7+ digits) matches the last 9 digits of the phone or guardian phone. | [CODE] `server.ts` `students` |
| Status | **The list shows only `status=active` students, and there is no UI control to list archived students.** They are reachable only through Ctrl+K search (which does not filter by status) or a direct link. | [CODE] |
| Filters | Branch (multi-branch roles), course, group, segment (all / new / debtors (finance) / low attendance (attendance.read; also uses `averageGrade < 7`) / frozen), sort. | [CODE] |
| Columns | Name (link → `/students/{id}`), phone, groups, attendance (attendance.read), payment status (finance; → `?tab=money`), "To'lov" button (payments.write) or registration date (non-finance). | [CODE] |
| Export | "Excel" re-fetches `pageSize=500` and builds the xlsx in the browser (`lib/exportXlsx.ts` → `lib/excel.ts`, exceljs lazy). **Silently capped at 500 rows.** | [CODE] |
| Writes | none directly. "Yangi o'quvchi" opens `RegisterDrawer` (B.6). "To'lov" opens `PaymentDialog` (B.8). | [CODE] |
| R4 | Row click and name link → `/students/{id}`. Done. | [CODE] |

### B.6 Registration — `client/src/features/students/RegisterDrawer.tsx` (+ `EnrollmentDialogs.tsx` `BillingFields`, `GroupPicker`)

| Item | Detail | Label |
| --- | --- | --- |
| Users | `students.write` (director, admin) | [CODE] |
| Section A, student | Required: Ism, Familiya, Telefon (at least 9 digits). Folded under "Qo'shimcha ma'lumotlar": middle name, birth date, guardian name and phone, notes. Branch selector for multi-branch roles; the admin is pinned. | [CODE] |
| Duplicate check | Debounced `GET /students?q=<last 9 digits>&pageSize=3`. If a student is found, the drawer offers "enroll that student" (→ `/students/{id}?enroll=1`), "open profile", or "a different person" (sets `allowDuplicate`). The server returns 409 on an active duplicate phone unless `allowDuplicate`. | [CODE] |
| Section B, courses | Choose a course, then tick 1..n groups (full groups are disabled). Each group gets: start date (required), monthly fee (finance; prefilled with the course price), optional discount (percent or amount, **reason required**), billing mode (`enrollment` or `calendar`), and a computed first due date (`firstDue` calls `domain/billing.ts` `obligationsFor`). | [CODE] |
| Section C, first payment | Optional switch (payments.write): amount, date (not in the future), method, and target course (only when more than one course; default "Avtomatik" = oldest debt first). | [CODE] |
| Write | `POST /students` body `RegisterInput = {firstName, lastName, middleName, birthDate, phone, guardianName, guardianPhone, notes, branchId?, enrollments: [{groupId, startDate, monthlyFee?, discount?, mode?}], firstPayment?: {amount, methodId, date, enrollmentIndex: number\|null}, applicationId?, allowDuplicate?}` → `RegisterResult {student, enrollments[], payment\|null, account: BalanceSummary, login {username, temporaryPassword}}` | [CODE] `endpoints.ts` |
| Server rules (mock) | All-or-nothing: everything is validated before anything is saved. Per enrollment: group active, in the caller's branch scope, not already active or frozen for this student, capacity not full (409), start date not in a locked (approved) month (409), fee an integer ≥ 0, discount valid. Generates the student code `KE-1xxxx`, **creates a student login with a random temporary password**, and marks the application `placed`. Writes audit entries. | [CODE] `server.ts` `register`, `buildEnrollment` |
| Refresh | students, enrollments, groups, applications, lessons, plus all money caches | [CODE] |
| Success screen | Code, courses, **login and temporary password shown once**, balance line, receipt (print = `window.print()`), "Profilni ochish", "Yana o'quvchi qo'shish". The copy still says the student will see "jadval, baholar va to'lovlarini": grades are out of the pilot (stale text). | [CODE] |
| Under requirements | The auto-created student login conflicts with Google sign-in (§C.4). Decide whether students get accounts at all in the pilot. | [REQ]/[UNVERIFIED] decision |

### B.7 Student profile — `/students/:id` → `client/src/features/students/StudentWorkspace.tsx` (+ `features/finance/StudentMoney.tsx`, `EnrollmentDialogs.tsx`)

This is the single student page (R4). The old drawer `StudentDrawer.tsx` is deleted in the working tree.

| Item | Detail | Label |
| --- | --- | --- |
| Reads | `GET /students/{id}` (StudentRow; `account` summary for finance); `GET /enrollments?studentId={id}` (EnrollmentRow[] with `history[]`); `GET /students/{id}/account` (**finance only**: `StudentAccount` = BalanceSummary + `obligations[]`, `payments[]` (PaymentRow), `adjustments[]`, `enrollments[]` with current fee and discount, `refundable`); `GET /students/{id}/progress` (only for the "Davomat" tab, attendance.read). | [CODE] |
| Header | Full name, code, branch, status badge (O'qiydi / Kursi yo'q / Arxivda), phone and guardian phone as `tel:` links, active courses and groups. Finance roles also see total debt, advance, overdue amount with days, and next payment date and amount. | [CODE] |
| Course cards | Per active or frozen enrollment: course, group, start date, monthly net fee, debt, overdue amount, obligation status badge, next deadline, and a "To'lov qabul qilish" button for that course. **Per-course debt is computed in the browser** (`courseMoney`) from `account.obligations`. | [CODE] |
| Buttons | "To'lov qabul qilish" (payments.write), "Kurs qo'shish" (enrollments.write), "Tahrirlash" (students.write, inline form). ⋯ menu per enrollment: "Guruhni almashtirish", "Muzlatish", "Davom ettirish", "O'qishni yakunlash"; plus "Arxivlash / Arxivdan chiqarish". | [CODE] |
| Tabs | Umumiy · To'lovlar (finance: `StudentMoney`) · Kurslar tarixi (all enrollments with their event history) · Davomat (attendance.read only; `AttendanceHistoryTable` from `features/attendance/AttendanceHistory.tsx`: clicking a row or pressing Enter opens a read-only record modal with date, time, course, group, teacher, mark and note) · Faoliyat (timeline built **client-side** from `registeredAt`, `enrollment.history`, payments, adjustments). | [CODE] |
| Writes | `PATCH /students/{id}` (edit: names, phone, guardian, birthDate, notes; **no phone validation on update** in the mock). `PATCH /students/{id} {status: archived\|active}` (422 while any enrollment is active or frozen). `POST /enrollments {studentId, groupId, startDate, monthlyFee?, discount?, mode?}`. `POST /enrollments/{id}/transfer {groupId, date, monthlyFee?, discount?}`. `POST /enrollments/{id}/status {status: frozen\|active\|terminated, reason}` (reason required except when resuming). | [CODE] |
| Second course (R4) | "Kurs qo'shish" → `EnrollDialog`: pick any visible group except groups the student is already in, then billing fields. A new enrollment row is created under the **same student**. The UI and mock also allow a **second group of the same course** (only the same group is refused): decide if that is wanted. | [CODE]/[UNVERIFIED] policy |
| Group transfer | Same course: the mock **overwrites `enrollment.groupId` and `branchId`** and appends a `transferred` history event. There is no dated group-membership record. Other course: the old enrollment becomes `terminated` with `endDate = date − 1`, and a new enrollment is created with `transferredFrom`. | [CODE] `server.ts` `enrollmentsRoute` |
| Freeze, resume, terminate | Always dated **today** (no date picker). The freeze period is stored as `freezes[] {from, to\|null, reason}`. | [CODE] |
| Money tab (`StudentMoney`) | Account line; "Ortiqchasini qaytarish (refundable)" → refund dialog. Per enrollment: fee, discount, billing schedule text, "Narx / chegirma" → `PATCH /enrollments/{id}/billing {from, monthlyFee, discount, reason}`. Obligations table (12 per page) with "Kamaytirish" → `POST /adjustments {studentId, obligationId, amount, reason}`. Payment history with "Tuzatish" / "Bekor". All corrections need `payments.correct`. | [CODE] |
| Cross-branch | The admin gets 403 for students of another branch. The director can enrol a student of branch A into a group of branch B: `enrollment.branchId` = the group's branch, but **payments keep `branchId` = the student's home branch** (`buildPayment` uses `s.branchId`). Revenue is attributed to the home branch. | [CODE] |
| R4 status | Contacts ✓, enrollments ✓, groups ✓, payment history ✓, balance per course ✓, overdue debt ✓, join another course ✓ (all in the working tree). | [CODE] |

### B.8 Payment entry — `client/src/features/finance/PaymentDialog.tsx` (+ `StudentPicker`, `MethodPicker`, `Receipt` in `finance/components.tsx`)

| Item | Detail | Label |
| --- | --- | --- |
| Opened from | Admin dashboard (quick action and each debtor row), Students row, Debts row, Payments header, student profile (header and course card), Money tab | [CODE] |
| Step 0 | If no student is fixed: search via `GET /students?q=&pageSize=8` (2+ characters) and pick one. | [CODE] |
| Step 1, course | One active course → preselected. Several → radio cards per course with that course's open balance, plus "Barcha kurslar bo'yicha (eng eski qarzdan)" = auto. | [CODE] |
| Step 2, amount | Quick chips: "Qarzni to'liq yopish", "Bir oylik to'lov", "Keyingi to'lov", plus free input (`MoneyInput`, integer so'm). | [CODE] |
| Step 3, method | Active payment methods (`GET /payment-methods`). **No transaction number is asked.** | [CODE] |
| Folded | Date (default today, not in the future) and note (required for refunds). | [CODE] |
| Preview | `previewAllocation` shows which months close (oldest first, chosen course first), any advance, and the remaining debt. It is a **client-side copy of the engine's order**. | [CODE] |
| Write | `POST /payments {studentId, amount, methodId, date, enrollmentId\|null, note, kind: payment\|refund, requestId}` → `{payment: PaymentRow, account: BalanceSummary, repeated?: true}` | [CODE] |
| Server rules (mock) | `payments.write` (refund: `payments.correct`). Student in caller scope (403). Amount an integer 1..100 000 000. Method exists and is active. Date not in the future and not in a locked month (409). The enrollment belongs to the student. Refund ≤ credit, and a refund needs a note. **Idempotency**: the same `requestId` returns the first payment. Receipt number `KV-{year}-{seq}`, transaction id `TX-{seq}`. | [CODE] `server.ts` `paymentsRoute`, `buildPayment` |
| After save | Success panel (amount, receipt number, remaining debt and advance), receipt with print, "Keyingi to'lov" (when no student was fixed), "Tayyor". Errors are shown inline and the form keeps its values. | [CODE] |
| Refresh | `MONEY` = payments, debts, accounts, finance, students, accounting, dashboards (+ reports) | [CODE] `hooks.ts` |
| R5 status | Find student ✓, pick course ✓, amount ✓, method ✓, no transaction number ✓, partial payments ✓. Allocation across courses ✓: one payment row; allocation is computed at read time (§D.5). Counted once in revenue ✓: `FinanceSummary.received` and report "Tushum" sum the **payment rows**, not the allocations. | [CODE] |
| R5 gap | "Pick … outstanding charge": the UI can target a **course**, not a specific monthly charge. The engine always pays the oldest started month of that course first. | [CODE]/[REQ] |
| Gap | `Payment.enrollmentId` is the only allocation hint stored. When money overflows into other courses, nothing persistent records it. The backend needs either deterministic recomputation (port `computeAccount`) or an allocation table (§D.5). | [CODE]/[PROPOSED] |

### B.9 Payments list and corrections — `client/src/features/finance/PaymentsPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Users | director, admin (finance.read) | [CODE] |
| Read | `GET /payments?q=&from=&to=&methodId=&kind=payment\|refund&status=active\|voided&branchId=&page=&pageSize=50` → `{items: PaymentRow[], total, page, pageSize, sum, count}`. `sum` = active payments − refunds. `PaymentRow` = Payment + `studentName, studentCode, methodName, branchName, courseName` (`"Eng eski qarzdan"` when `enrollmentId` is null). | [CODE] |
| Filters | Search (student, code, receipt, TX id, reference), period (today / 7 days / this month / custom), branch (multi-branch), method, type, status. | [CODE] |
| Row → drawer | `?id=TX…`. If the row is not on the current page, `GET /payments/{id}`. Receipt, correction links ("o'rniga TX…"), voided-by info. | [CODE] |
| Actions | "To'lov qabul qilish" → `PaymentDialog`. In the drawer: "Bekor qilish" → `VoidDialog` (`POST /payments/{id}/void {reason}`, reason required). "Tuzatish" → `CorrectDialog` (`POST /payments/{id}/correct {amount, methodId, date, reference, reason}`): the old row is voided and a new row with `correctionOf` is created, all-or-nothing. "Chek" → print. | [CODE] |
| Gaps | `CorrectDialog` **cannot change the course** (`enrollmentId`) although the API accepts it. A payment booked to the wrong course can only be fixed by void plus a new payment. The export is capped at 500 rows. | [CODE] |
| Server rules | void/correct need `payments.correct`, an active payment, a reason, and the original date not in a locked month (409). | [CODE] |

### B.10 Debtors — `client/src/features/finance/DebtsPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Read | `GET /debts?q=&filter=overdue\|today\|due_soon&minDays=7\|30\|60&sort=days\|amount\|name&branchId=&page=&pageSize=50` → `{items: DebtRow[], total, page, pageSize, totalDebt, totalOverdue}`. `DebtRow` = BalanceSummary + `studentId, studentCode, studentName, phone, guardianPhone, branchId, branchName, groups, courses, oldestDueDate, lastPaymentDate, lastPaymentAmount, partial, dueToday`. | [CODE] |
| Search | name, code, phone, guardian phone, group names | [CODE] `server.ts` `debts` |
| Columns and actions | Student (→ `/students/{id}?tab=money`) with a `tel:` phone link, course(s), debt amount (+ overdue part), due date, delay text and status badge, last payment. "To'lov" → `PaymentDialog`; "Profil". Excel (500-row cap, 13 columns incl. guardian phone and debt start date). | [CODE] |
| Notes | One row per **student** (all courses together), not per course or charge. Debt is computed for every active student on every request: an O(students) recomputation in the mock. | [CODE] |
| Matches [BROWSER] | Search by name / phone / ID / group, overdue filters, sorting, Excel button. Confirmed. | [CODE] |

### B.11 Monthly accounting — `client/src/features/accounting/AccountingPage.tsx`, `ReportPage.tsx`, `client/src/lib/accountingExcel.ts`, `client/src/mock/accounting.ts`

| Item | Detail | Label |
| --- | --- | --- |
| Users | director only (`accounting.export` / `accounting.approve`) | [CODE] |
| List | `GET /accounting/reports[?month=]` → `MonthlyReportSummary[]` (month, version, status draft\|approved\|archived\|superseded, generatedAt and by, automatic, approval and archive info, checksOk, totals {received, charged, debt, refunds, discounts, transactions}). | [CODE] |
| Generate | Month picker (≤ current month) → `POST /accounting/reports {month}`. A draft is refreshed in place; an approved month gives 409. | [CODE] |
| Report page | `GET /accounting/reports/{id}` → `MonthlyReport` with `checks[]` (7 reconciliation checks) and `sheets[]` (10 `ReportSheet`s: 01 Umumiy, 02 O'quvchilar, 03 Yangi o'quvchilar, 04 Majburiyatlar, 05 Tranzaksiyalar, 06 Qarzdorlik, 07 To'lov usullari, 08 Chegirmalar, 09 Qaytarish va tuzatish, 10 Davomat). Actions: refresh draft, approve (finished month only, all checks pass), archive, open a correction version (reason). The Excel is built in the browser from the sheets (exceljs). | [CODE] |
| Month lock | An approved or archived latest version blocks any payment, void, correction, enrollment start, transfer or billing version dated in that month (409). | [CODE] `server.ts` `assertOpen` |
| Scheduler | **Mock-only simulation**: on the first request each month it creates a draft for last month, and on a fresh database an approved report for the month before. The backend needs a real job (`docs/API_CONTRACTS.md` §Scheduler). | [CODE] `server.ts` `monthEndTick` |
| Expenses | Not in any sheet. Sheet 10 is attendance. R3 only concerns the admin, so the director keeps it. | [CODE] |
| Branch reports | The API keys reports by `branchId` (`null` = all). The UI only produces all-branch reports (the director is not branch-pinned). | [CODE] |

### B.12 Groups — `client/src/features/groups/GroupsPage.tsx`, `GroupDetailPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| List read | `GET /groups?q=&courseId=&teacherId=&status=active\|closed&branchId=` → `GroupRow[]` (not paged): Group + `courseName, teacherName, roomName, enrolled, attendanceRate`. | [CODE] |
| List UI | Search by name; filters branch (multi-branch), course, teacher, status. Columns: group, schedule (days · start), teacher, room, places meter, attendance (attendance.read). Row → `/groups/{id}`. | [CODE] |
| New group | `GroupFormDrawer` (`groups.write`). Required: course, name (prefilled), teacher, room, days, start time, **start date**. Optional: duration (default = course lesson minutes), capacity (≤ room capacity hint). Live conflict probe `POST /groups/check` (debounced); "Guruhni yaratish" is disabled while conflicts exist. | [CODE] |
| Create write | `POST /groups GroupInput` → `{group, lessonsCreated}`. Server: branch = admin's branch, or `body.branchId`, or the room's branch. Working hours (422), closed weekdays (422), conflicts (409). **Generates 12 weeks of dated lessons** from `startDate`, skipping branch days off and holidays. | [CODE] `server.ts` `groupsRoute`, `generateLessons` |
| Form gap | For multi-branch roles the teacher and room lists are **not filtered by branch** (`teachers.filter(active)`, `rooms.filter(active)`), so a director can mix branches. | [CODE] |
| Group page reads | `GET /groups/{id}` (GroupRow + `roster[]` = StudentRow + `enrollmentId`, `enrollmentStatus`; account for finance). "Darslar" tab: `GET /lessons?groupId=&from=−28d&to=+28d`. "Davomat jurnali" tab (attendance.read): `GET /groups/{id}/journal` → last 12 held lessons × students grid, with Excel. | [CODE] |
| Roster actions | Name → profile. "Ko'chirish" (TransferDialog), "Muzlatish" / "Davom ettirish", "Chiqarish" (terminate), all with `enrollments.write`. "O'quvchi qo'shish" modal: search existing students → `POST /enrollments {studentId, groupId, startDate: today}`. **No fee, discount or mode fields here**, so the course price and default mode apply. | [CODE] |
| Settings tab | `PATCH /groups/{id} {name, teacherId, roomId, capacity}`: a teacher or room change is copied to every future `scheduled` lesson. **No conflict check and no capacity validation** on this path. "Guruhni yopish" → `POST /groups/{id}/close`: future lessons are cancelled and active or frozen enrollments become `completed`. | [CODE] |
| Lesson-content remnant | The "Darslar" tab still shows a "Mavzu" (topic) column, which nobody can fill in the pilot. | [CODE] |

### B.13 Timetable and rooms — `client/src/features/timetable/*`, `client/src/features/rooms/RoomsPage.tsx`

**How the weekly timetable works now (R6)**

| Concept | Current model | Label |
| --- | --- | --- |
| Recurring rule | **Stored on the group itself**: `Group.days[]` (ISO weekdays), `startTime`, `durationMinutes`, `roomId`, `teacherId`. One time slot and one room for all weekdays of the group. In weekly mode the teacher is always the group's teacher. There is no separate "schedule rule" entity and no per-weekday time or room. | [CODE] `contracts.ts` `Group`; `LessonDialog.tsx` |
| Setting it | "Dars qo'shish" → `LessonDialog`, mode "Haftalik jadval": group, weekdays, start, end, room (**no date**) → `PUT /groups/{id}/schedule {days, startTime, endTime, roomId}`. From **tomorrow**, the group's future lessons without attendance are deleted and **12 weeks** are regenerated. Past and recorded lessons stay. Response `{group, lessonsCreated, lessonsRemoved}`. | [CODE] `server.ts` `setSchedule` |
| Dated instance | `Lesson {id, groupId, courseId, branchId, teacherId, roomId, date, start, end, topic, homework, status scheduled\|done\|cancelled, cancelReason, attendanceTaken}`. Attendance is taken on a lesson instance. | [CODE] |
| One-off lesson | Mode "Bir martalik dars": group, **date**, start, end, room, teacher (any teacher of the branch) → `POST /lessons`. | [CODE] |
| Exception | Edit one lesson (`PATCH /lessons/{id}` date, start, end, room, teacher), cancel with a reason (`POST /lessons/{id}/cancel`), restore (`/restore`). Holidays cancel and restore lessons automatically (`/holidays`). | [CODE] |
| Horizon | Instances are materialised **only** at group creation and on a schedule change (12 weeks). **There is no rolling job**: after 12 weeks a group has no future lessons, so no attendance can be taken. | [CODE] `generateLessons(…, weeks = 12)` |
| In-progress rework | Uncommitted series-per-weekday model (`seriesId`, `/lessons/series`, `/lessons/plan`, edit scope one/following): see §0.2. Not described here. | [CODE] uncommitted |
| R6 deltas | The requirement says the rule has weekday, time, group, teacher, room and no date. **[PROPOSED]** A `schedule_rules` table, one row per weekday slot with its own time, room and teacher (§D.3), plus a daily job that materialises `lesson_sessions` N weeks ahead. Group creation still requires a `startDate` [CODE]. It can stay as the first date sessions are generated from. | [REQ]/[PROPOSED] |

**Conflict handling in the current UI (R6, documented as asked)**

| Situation | Detection | Outcome | Label |
| --- | --- | --- | --- |
| Rule | Same date, overlapping `[start, end)`, other lesson not cancelled. **Teacher** same → conflict. **Room** same and room not `online` → conflict. **Group** same → conflict. | — | [CODE] `server.ts` `conflictsFor`; client mirror `timetable/schedule.ts` `clashes` |
| New group | `POST /groups/check` probes the next 4 weeks | Create button **disabled** while conflicts exist. The server also returns 409. | [CODE] |
| Weekly schedule save | `POST /groups/check` (4 weeks from tomorrow, excluding the group's own lessons) | Save **disabled** while conflicts exist. The server returns 409 unless `ignoreConflicts`; **the UI never sends it** (hard block). | [CODE] `LessonDialog.tsx` `canSave` |
| One-off create / edit in dialog | `POST /lessons/check` | Save disabled while conflicts exist; server 409. | [CODE] |
| Drag-and-drop on the grid | Client-side `clashes()` | Free slot → `PATCH /lessons/{id}`. Conflict → modal listing the clashes with "Baribir ko'chirish" → `PATCH … ignoreConflicts: true` (**override allowed**). A toast offers "Qaytarish" (undo, also forced). | [CODE] `TimetablePage.tsx` `onMove` |
| Lesson panel | Shows the clashes and up to 4 conflict-free suggestions: other room same time, ±1–3 h same room, same time other weekday | Click → `PATCH` | [CODE] `schedule.ts` `suggestions` |
| Restore cancelled lesson | Server checks | 409 if it now conflicts; 422 on a holiday | [CODE] |
| Holiday removed | Server | Restores only the lessons that do not conflict | [CODE] |
| Group settings teacher/room change | none | **No check**: can silently create conflicts | [CODE] |
| Overview | Red banner "N ta to'qnashuv" with "Ko'rish va hal qilish"; dashboards list conflicts over the next 14 days | — | [CODE] |
| Not enforced | Teacher `maxWeeklyHours` (shown in the group form only); room capacity vs group size (hint only) | — | [CODE] |
| Working time | Lessons and groups outside branch hours, on closed weekdays or on holidays → 422 | — | [CODE] `assertWorkingTime` |

**Timetable page** `TimetablePage.tsx`: `GET /lessons?from=&to=&branchId=` (day or week). Teacher, group and room filters are **client-side** (all lessons are needed for conflict detection). The views are day and week (Monday–Saturday; Sunday only if used), with a mini calendar, "Bugun", and prev/next. Below the grid, "Xonalar bandligi" shows free windows of at least 1 h per room; clicking one opens `LessonDialog` prefilled. Students see only their groups ("Mening jadvalim") without filters. Editing needs `lessons.write` (director, admin). **The manager and director** can open a lesson sheet from the panel (attendance.read); **the admin cannot** (button hidden). Drag-and-drop uses HTML5 drag events: **[UNVERIFIED]** on touch devices (check `TimeGrid.tsx` `onMove` on a phone). [CODE]

**Rooms page** `RoomsPage.tsx`: room list (+ branch filter) and the selected room's week grid (`GET /lessons?from=&to=&branchId=`), with prev/next week. A free window opens `LessonDialog`; lessons can be moved (`PATCH /lessons/{id}`). "Yangi xona" and "Xonani tahrirlash" open a modal: name, capacity, branch (multi-branch roles), equipment, online flag → `POST/PATCH /rooms`. The manager has read-only access by URL. [CODE]

### B.14 Teacher attendance — `client/src/features/attendance/AttendancePage.tsx`, `LessonPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| List | `GET /lessons?from=today−7&to=today&teacherId={personId}` (60 s poll). Sections: "Bugungi darslar", "Davomat kiritilmagan" (past, not cancelled, not taken), "Yaqinda saqlangan" (last 5). A card links to `/lessons/{id}` only once the lesson has started and is not cancelled. Card status: Saqlangan / Kiritilmagan / "HH:MM da boshlanadi" / Bekor qilingan. | [CODE] |
| Window mismatch | The list looks back a **hard-coded 7 days**, while the edit window is the setting `attendanceEditDays` (default 7). If the setting changes, the list and the edit window drift apart. | [CODE] |
| Sheet read | `GET /lessons/{id}/sheet` → `LessonSheet {lesson: LessonRow, students: Person+id[], records: AttendanceRecord[], editable}`. Unrecorded students default to `present`. | [CODE] `server.ts` `sheet` |
| Roster rule (mock) | Enrollments **currently** in the lesson's group with `startDate ≤ lesson.date`, and (`status = active` or `endDate ≥ lesson.date`), and **current** `status ≠ frozen`; plus anyone who already has a record. | [CODE] |
| Mark UI | 4 buttons per student (Keldi / Kechikdi / Kelmadi / Sababli), a note box when the mark is not "present", "Hammasi keldi", live counts. Sticky save bar on phones. | [CODE] |
| Write | `PUT /lessons/{id}/sheet {records: [{studentId, mark, grade, note}], topic, homework}`: the whole sheet is replaced. Sets `attendanceTaken = true` and `status = done`. In the pilot, grade, topic and homework are ignored and existing values kept. Audit `attendance.save`. | [CODE] |
| Editable when | Teacher role, **own lesson** (`lesson.teacherId === personId`), `lesson.date ≤ today`, `date ≥ today − attendanceEditDays`, not cancelled. Otherwise read-only with a reason banner. | [CODE] |
| Reopen | There is no explicit "reopen" state: a saved lesson opens again from "Yaqinda saqlangan" or "Ochish" and can be edited and saved again inside the window. Save is disabled when nothing changed. A failed save keeps the marks ("Qayta saqlash"). | [CODE] |
| Directors and managers | Same page, read-only (`attendance.read`). | [CODE] |
| **Gap: substitute teacher** | The mock lets a teacher see lessons only when **both** `group.teacherId === personId` (`visibleGroups`) **and** `lesson.teacherId === personId`. A lesson moved to a substitute teacher is visible to **neither** teacher, and the director cannot write attendance. Nobody can take attendance for it. | [CODE] `server.ts` `visibleGroups`, `lessonsRoute` |
| **Gap: roster history** | Frozen status and group membership are checked against the **current** enrollment state, not the state on the lesson date. Freezing a student hides them from earlier unrecorded lessons. A same-course transfer moves them into the new group's earlier lessons and out of the old group's. | [CODE] |
| Gap: validation | The mock does not check that `records[].studentId` belongs to the roster or that `mark` is one of the 4 values. | [CODE] |
| R2 status | Teacher workspace = attendance only: ✓ in the working tree. In HEAD the teacher had Today, timetable, groups and results ([BROWSER]). | [CODE]/[BROWSER] |

**R2: student-facing features that depended on teacher grades, homework and materials**

| Student screen or data | HEAD (deployed) | Working tree | What still depends on removed workflows | Label |
| --- | --- | --- | --- | --- |
| Baholar `/my/progress` (`ProgressPage.tsx`) | present | **deleted** | `GET /students/{id}/progress` still returns `courses[].grades[]`, `averageGrade` | [CODE] |
| Uy vazifalari `/my/homework` (`HomeworkPage.tsx`) | present | **deleted** | progress still returns `homework[]` (from `lesson.homework`) | [CODE] |
| Kurslarim `/my/courses` | present | present | Shows course **materials** (`GET /courses/{id}/materials`, read-only). Only the director can still add materials (CoursesPage drawer, `courses.write`). Decide whether students keep materials. | [CODE]/decision |
| Davomat `/my/attendance` | present | present | "Mavzu" (topic) column: always "—" now | [CODE] |
| Student dashboard | — | — | Shows `next.topic` (empty) and attendance per course | [CODE] |
| Staff side | — | — | The `risk` filter on Students uses `averageGrade < 7`. `BranchReport`, `NetworkReport` and `TeacherReport` carry `averageGrade`. `SystemSettings.gradeScale` is still editable. | [CODE] |

### B.15 Teachers, courses, enrollments

**Teachers** `client/src/features/teachers/TeachersPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Read | `GET /teachers` (scoped list; client-side search by name or subject and branch filter) → `TeacherRow` = Teacher + `groups, weeklyHours, attendanceOnTime`. The drawer reads `GET /teachers/{id}` and `GET /groups?teacherId=`. | [CODE] |
| UI | Columns: name, subjects, branch (multi-branch), groups, weekly load meter (hours / max), "Davomat o'z vaqtida" (attendance.read). The drawer shows the form, a weekly busy grid (approximate: one cell per lesson **start hour**), and the group list. | [CODE] |
| Write | `POST /teachers` / `PATCH /teachers/{id}`. Required: lastName, firstName, phone. Optional: middleName, email, maxWeeklyHours, subjects (comma list). | [CODE] |
| **Bug: director cannot create a teacher** | The drawer has **no branch field**, and the server needs `user.branchId ?? body.branchId` → 422 "Filialni tanlang" for the director. Only an admin (pinned branch) can create teachers. | [CODE] `TeachersPage.tsx` `TeacherDrawer`, `server.ts` `teachers` |
| **Gap: teacher login** | A teacher record never gets a user account. `UsersPage` always creates users with `personId: null`, and there is no UI to link a user to a teacher. Since attendance visibility depends on `user.personId === teacher.id`, **a teacher account made through the UI can never see a lesson**. Only the seeded `teacher.demo` and `teacher2.demo` work. | [CODE] `UsersPage.tsx` `UserForm`, `server.ts` `lessonsRoute` |

**Courses** `client/src/features/courses/CoursesPage.tsx`: `GET /courses` (CourseRow = Course + `activeGroups, activeStudents`). The drawer edits name, description, level, duration in months, total lessons, lesson minutes, and monthly fee (finance) → `POST/PATCH /courses`. A fee change appends `priceHistory` and applies **only to new enrollments**. Materials: `GET/POST /courses/{id}/materials {title, url, kind}`. Only the director can write (`courses.write`); the manager reads. [CODE]

**Enrollments** `client/src/features/enrollments/EnrollmentsPage.tsx`: `GET /enrollments?status=` with client-side search. A read-only list of every enrollment with its last history event; the name links to `/students/{id}?tab=courses`. In HEAD this was "Qabul navbati" with "Add Application" ([BROWSER]); applications are **hidden** in the working tree, and the endpoints `/applications` remain unused. [CODE]

### B.16 Reports — `client/src/features/reports/ReportsPage.tsx`

| Item | Detail | Label |
| --- | --- | --- |
| Read | `GET /reports/section?section=&from=&to=&branchId=` → `SectionReport {section, from, to, branchId, cards[], columns[], rows[], branches: {columns, rows}\|null, missingSource?}`. The same filters drive the cards, the table and the Excel. | [CODE] |
| Filters | Section buttons; period: this month, last month, 30 days, custom (from ≤ to, else a client error and server 422); branch (only `reports.network`). | [CODE] |
| Export | xlsx in the browser (`lib/excel.ts` `downloadWorksheet`) with a title, period, branch and card rows on top; disabled when there are no rows; hidden for "missing source". | [CODE] |
| Drill-down | With no branch selected, network roles get a "Filiallar bo'yicha" table (one row per active branch with the same card keys); clicking a row filters to that branch. Student and group cells link to their pages. | [CODE] |

**R7: indicators per section and who sees them** [CODE] `server.ts` `buildSection`, `SECTION_NEEDS`:

| Section (`section=`) | Cards | Table columns | Director | Manager | Admin |
| --- | --- | --- | :-: | :-: | :-: |
| `students` (students and enrollments) | students who studied in the period (distinct), newly registered, new enrollments, ended or terminated | student, ID, phone, branch, course, group, start, end, status (one row per **enrollment** overlapping the period) | ✓ | ✓ | ✓ own branch |
| `courses` (courses and groups) | courses, groups, students in groups, occupancy % | group, course, branch, teacher, room, schedule, enrolled, capacity, occupancy, lessons held, status | ✓ | ✓ | ✓ |
| `lessons` | planned, held, cancelled, not yet held | date, time, group, course, branch, teacher, room, status, note | ✓ | ✓ | ✓ |
| `attendance` | rate %, lessons with attendance (of N held), absences, lessons missing attendance | per group: lessons, taken, present, late, absent, excused, rate | ✓ | ✓ | ✗ (R3) |
| `payments` | revenue (payments − refunds), payment count, refunded, voided records | date, receipt, student, ID, branch, course, method, type, amount (signed), status, received by | ✓ | ✗ | ✓ |
| `debts` (as of `min(to, today)`) | total debt, overdue, debtors, overdue debtors | student, ID, phone, branch, courses, debt, overdue, days, last payment | ✓ | ✗ | ✓ |
| `expenses` | — | date, category, branch, amount, note (empty) | ✓ "missing source" | ✗ | ✓ "missing source" |

- **All-branch totals [CODE]:** with no branch selected, the cards are computed over all branches in one pass. They are **not** the sum of the branch rows. For example, "O'qigan o'quvchilar" counts distinct students, so a student enrolled in two branches counts once in the total and once in each branch row.
- **Payments in branch views [CODE]:** a payment is attributed to the student's **home branch** (`payment.branchId`), even when the course is in another branch.
- **Unused report endpoints [CODE]:** `/reports/admin`, `/reports/branch` and `/reports/teacher` have **no caller** in the working tree. `views.tsx` exports `BranchKpis`, `BranchCharts`, `BranchDetail`, `AdminReportView` and `TeacherReportView`, which nobody imports; only `NetworkTable` is used, by the manager dashboard. The backend can defer these endpoints. `/reports/network` **is** used, by the director and manager dashboards.
- **Gaps against R7:** expenses have no source. Enrollments appear only inside `students` (no separate counts by course or status). Payment method breakdown is not in Reports (it is only in `/finance/summary` and accounting sheet 07). No teacher workload section. [CODE]/[REQ]

### B.17 Student cabinet — `client/src/features/dashboard/StudentDashboard.tsx`, `client/src/features/student/*`

| Screen | Reads | Notes | Label |
| --- | --- | --- | --- |
| Bosh sahifa | `GET /students/{personId}/progress`, `GET /lessons?from=today&to=+14&status=scheduled`, `GET /me/account` | Next lesson card, debt or "Qarzingiz yo'q" card (→ `/my/payments`), attendance %, course list | [CODE] |
| Jadval | `TimetablePage` (own groups) | read-only | [CODE] |
| To'lovlarim | `GET /me/account` (StudentAccount) | Current status, open months, course prices with discounts, payment history with receipt modal and print. **No online payment.** | [CODE] |
| Davomat | progress `attendance[]` | rate, late, absent; the same `AttendanceHistoryTable` with a details modal per record | [CODE] |
| Kurslarim | progress `courses[]` + materials | see B.14 | [CODE] |
| Mobile | Bottom tab bar, `pb-20` safe area | — | [CODE] `AppShell.tsx` |

### B.18 Settings and profile — `client/src/features/system/*`, `client/src/features/profile/ProfilePage.tsx`

| Screen | API | Fields and validation | Label |
| --- | --- | --- | --- |
| Hub `/settings` | — | Cards filtered by permission (the admin sees "To'lov qoidalari va usullari" and "Xonalar") | [CODE] |
| Users | `GET /users?role=`, `POST /users {username, fullName, role, branchId, email, personId:null}` → `{user, temporaryPassword}`, `PATCH /users/{id}`, `POST /users/{id}/reset-password` | Branch required for admin, teacher and student. Unique username (409). You cannot block yourself or change your own role. The temporary password is shown once. **No way to set `personId`** (B.15). | [CODE] |
| Roles | `GET /roles`, `PUT /roles/{role} {permissions}` | Finance cannot be given to manager or teacher (422). The director keeps users.manage and roles.manage (422). "Reset to default" button. | [CODE] |
| Branches | `GET /branches`, `POST`, `PATCH /branches/{id}` | name and code required, code unique (409), working hours start < end, at least 1 weekday | [CODE] |
| Calendar | `GET /holidays`, `POST /holidays {date, name, branchId\|null}` → `{holiday, lessonsCancelled}`, `DELETE /holidays/{id}` → `{lessonsRestored}` | duplicate date → 409 | [CODE] |
| Billing | `GET/PUT /billing-settings` (defaultMode, calendarDueDay 1–28, graceDays 0–31, firstCalendarMonth full\|prorated, freezePolicy skip\|charge, dueSoonDays 0–31, roundTo 1\|100\|1000); `GET/POST/PATCH /payment-methods` | Saving recomputes every balance (they are derived). At least one active method must remain. | [CODE] |
| General | `GET/PUT /settings` (organizationName, academicYear, gradeScale, attendanceEditDays, defaultLessonMinutes, sessionTimeoutMinutes) | `sessionTimeoutMinutes` is not enforced; `gradeScale` is unused in the pilot | [CODE] |
| Audit | `GET /audit?q=&entity=&page=&pageSize=50` → `Paged<AuditEntry>` | The mock keeps only the last 2000 entries | [CODE] |
| Profile | `POST /auth/password {currentPassword, newPassword}` (≥ 8 characters), logout | Meaningless for Google-only accounts (§C.4) | [CODE] |

### B.19 Browser audit: workflows, buttons, mobile, states (R8)

**Run:** `653ff6e` built into a temporary folder, `scripts/ui-check.mjs` unchanged except for the port, Microsoft Edge through Playwright, mock API, 2026-12-02 (§0.4). Everything below is **[BROWSER]**, against the **mock**. It shows the frontend behaves correctly; it says nothing about a backend.

| Check | Result |
| --- | --- |
| Screenshots | 118 (all roles × desktop 1440 / tablet 768 / phone 360) |
| Workflows | **19 / 19 pass**. Manager finance hidden and URL-blocked. Registration with first payment and receipt. Duplicate phone → enroll the existing student. Payment from the debtor list with the list updating. Payment validation on a phone. Payment from the profile without a transaction number. Profile header. Attendance gone for the admin. Every student name → the same profile. Room calendar hover-create. Teacher mark → save → reopen. Teacher failed save keeps the marks, then retry works. Recurring weekly form without dates, with the conflict shown. Reports sections, filters, drill-down and Excel. Drag-and-drop move (mouse). Course with price. Monthly report → 10-sheet Excel. Attendance history row → record modal (click and Enter). Student debt and receipts on a phone. |
| Measured tasks | 7 / 7. Find a student: 2 interactions, 0.44 s. Open payment from the list: 1, 0.07 s. Standard payment: 3, 0.41 s. Teacher attendance: 3, 0.16 s. Room check: 1, 0.07 s. Monthly Excel: 2, 0.43 s. New student + course + first payment: 9, 1.24 s. |
| Dead-button sweep | 405 distinct buttons pressed across all roles; **0** did nothing |
| Manager money leak | none (navigation, URLs, on-screen text) |
| Page-wide horizontal overflow | none at 360 / 768 / 1440. Wide tables scroll inside their own box. |
| Console errors; English or broken date text | none |
| Timings (mock) | First contentful paint 0.40 s, 130 KB JS on login. Login → dashboard 0.17 s. Route loads about 0.56–0.59 s. In-app navigation 40–77 ms. Monthly report opens in 1.19 s. No long tasks. |
| Harness noise | 6 "Target page … closed" messages from the script closing pages with requests still pending. These are not app errors. |

**What I saw in the phone screenshots myself** (things the script does not measure):
- **Payment dialog at 360 px** (`flow-payment-phone-validation.png`): the course choice cards are **cut off on the right**, so the "Qarz" label and the amounts are partly hidden. The page has no overflow, so the automatic check misses this. [BROWSER] The cause is in `features/finance/PaymentDialog.tsx` (course card layout): **[UNVERIFIED]**, not traced to a line.
- Teacher Davomat on a phone: cards are readable, and the status, time and "Davomat ›" action are visible. [BROWSER]
- Student profile on a phone: header, debt facts and actions fit. The tab strip scrolls sideways ("Faoliyat" is partly off-screen). [BROWSER]
- Timetable on a phone: day view only fits one column. The filter row scrolls sideways (the third filter is off-screen). [BROWSER]
- Debtors on a phone: the KPI amounts wrap onto 3 lines ("7 700 000 so'm"). The table scrolls inside its box. [BROWSER]
- Student "To'lovlarim" on a phone: debt card, overdue months and bottom tabs are all clear. [BROWSER]

**Not covered by this run:**
- **[UNVERIFIED]** Drag-and-drop on a **touch** device. The script moves lessons with a mouse. HTML5 drag events usually do not fire from touch, so on phones and tablets the lesson panel's suggestions and the edit dialog are the reliable ways to move a lesson. Check: `features/timetable/TimeGrid.tsx` `onMove` on a real phone.
- **[UNVERIFIED]** Loading states under real network latency. The mock answers instantly. `VITE_MOCK_LATENCY_MS` can simulate delay ([CODE] `client.ts`); it was not used in this run.
- **[UNVERIFIED]** Error states for real server errors (500, 401 expiry in the middle of a form). Only the mock network-failure hook (`__mockFailNext`) was exercised, on the attendance save.
- **[BROWSER]** The deployed demo (`76d4945`) was not re-tested. Its behaviour is in the findings you gave me.

**States per screen [CODE]** (shared kit, `components/kit.tsx`):
- **Loading:** `DataTable` skeleton rows or `PageLoading`.
- **Error:** `ErrorState` with a retry button. Mutations show the "Saqlanmadi" toast with the server message. The payment dialog and the attendance sheet show errors inline and keep the entered data.
- **Empty:** `EmptyState` per table and panel.
- **Success:** toast, or a success panel (registration, payment).

### B.20 Requirements R1–R8: where each stands

| Req | What it asks [REQ] | Current code (`653ff6e`) | What the backend must add or decide |
| --- | --- | --- | --- |
| R1 | Manager sees all branches; branch access separate from finance | ✓ The manager is all-branch with a branch filter and is finance-locked by code (`FINANCE_LOCKED`), not only by the matrix [CODE] A.1–A.2. Branch access is **role-based**, not data. | `user_branch_access` / `all_branches` (D.2), `branchAccess` in the session (C.3.1), server-side redaction (C.1 #6) |
| R2 | Teachers do attendance only; list student pages that depended on removed workflows | ✓ Teacher nav = Davomat only; pilot switches remove grades and content [CODE] A.2–A.3. Student Grades and Homework pages were deleted in `f9f29fc`. Remnants: progress `grades` and `homework`, the "Mavzu" columns, materials, the `averageGrade` risk filter (B.14 table). | Substitute-teacher visibility, dated rosters, version check (C.3.7, D.6) |
| R3 | No attendance in the admin workspace; name the shared components affected | ✓ Admin has no `attendance.read` or `attendance.write`; the mock nulls the figures [CODE]. Components that show or hide attendance by `attendance.read`: `StudentsPage` (column, `risk` filter), `StudentWorkspace` (Davomat tab), `GroupsPage` (column), `GroupDetailPage` (journal tab), `TeachersPage` (on-time column), `LessonPanel` ("Davomat kiritish"), `ReportsPage` (attendance section), `DirectorDashboard` and `ManagerDashboard`, `NetworkTable` (`views.tsx`), and on the server `adminDashboard` (`missingAttendance`, `atRisk`), accounting sheet 10 "Davomat". [CODE] grep of `attendance.read` / `attendanceRate` / `missingAttendance` in `client/src/features` | Same gating in serializers; skip computing attendance for callers without permission |
| R4 | Every name opens the same profile; another course under the same profile | ✓ (B.5, B.7, B.10, B.12; browser workflow in B.19) | `group_memberships` history (D.4); policy on two groups of one course (E.3 #2) |
| R5 | Simple payment, no transaction number, partial, cross-course allocation, counted once | ✓ in UI and mock (B.8). Allocation is computed, not stored. Targeting is per course, not per charge. | Port `billing.ts`; `charges` + `payment_allocations` (D.5); revenue = payments (E.2 #6) |
| R6 | Weekly rules (weekday, time, group, teacher, room) without date; dated instances for attendance; document conflicts | Partly: one slot for all weekdays, teacher implicit, 12-week one-off generation [CODE] B.13. Conflicts documented in B.13. | `schedule_rules` per weekday + generator job (C.3.6, D.3) |
| R7 | Report indicators and filters per role, per branch and all branches | ✓ 7 sections with per-permission gating (B.16 table); expenses have no source | Expenses decision (C.3.9); optional extra sections (C.3.10) |
| R8 | Buttons, mobile flows, loading / empty / error / success states | See B.19 (browser) and the shared states in the §B intro | Keep error `message` texts in Uzbek; return 409 / 422 as listed in C.2 |

---

## C. API handoff

### C.1 Conventions the backend must keep (so the frontend works unchanged)

| # | Convention | Label |
| --- | --- | --- |
| 1 | Base path `/api/v1`. JSON in and out. Auth header `Authorization: Bearer <token>`. | [CODE] `client/src/api/client.ts` |
| 2 | Error body `{ "message": "<Uzbek text shown to the user>" }`. The frontend keeps the whole body as `ApiError.details`, but **no screen reads anything except `message`**. Status codes used: 400 bad input, 401 not signed in or expired (→ forced logout), 403 not allowed, 404 not found, 409 conflict (duplicate, locked month, timetable clash, capacity), 422 validation or business rule. | [CODE] `client.ts` `ApiError`; `server.ts` `fail` |
| 3 | Missing, empty or `"all"` query params mean "no filter". | [CODE] `client.ts` `queryString` |
| 4 | Paged lists return `{items, total, page, pageSize}` (+ extra totals for payments and debts). Pages start at 1. | [CODE] `contracts.ts` `Paged` |
| 5 | Money is an integer number of so'm. Dates are `YYYY-MM-DD`, in the **Asia/Tashkent** business day. Times are `HH:MM`. | [CODE] `contracts.ts`; [CODE] `docs/API_CONTRACTS.md` §Scheduler |
| 6 | Responses are **redacted** by permission: finance keys for callers without `finance.read`, attendance keys for staff without `attendance.read` (§0.5 #8). This must be enforced server-side, in serializers, not only by hiding UI. | [CODE] `server.ts` `redact`, `hideAttendance` |
| 7 | Branch scope is applied **inside** every list or get: admin (and teacher, student) pinned to their branch, `branchId` param honoured only for director and manager. Access to an object outside scope → 403 (the mock uses 403 rather than 404). | [CODE] `server.ts` `branchScope`, `canSeeStudent` |
| 8 | Every write appends an audit entry `{at, userId, userName, action, entity, entityId, details}`. | [CODE] `server.ts` `audit` |
| 9 | `docs/openapi.yaml` and `docs/API_CONTRACTS.md` already describe this contract. **[UNVERIFIED]**: they were updated in `f9f29fc` and `653ff6e`, but were not diffed line by line against `endpoints.ts` for this report. | [CODE]/[UNVERIFIED] |
| 10 | `client.ts` `viaMock` has a test hook (`window.__mockFailNext = "PUT"` makes the next PUT fail like a network error). It works only in mock mode and is not part of the backend contract. | [CODE] |

### C.2 Existing endpoints (what the frontend calls today)

Source for every row: `client/src/api/endpoints.ts` (path, method, types) and `client/src/mock/server.ts` (rules). "Used by" names the screen from §B; **unused** means no caller exists in `client/src/features` or `client/src/app`. All rows are [CODE].

**Auth, search, reference data**

| Method & path | Params / body | Response | Access (effective) | Errors | Used by |
| --- | --- | --- | --- | --- | --- |
| POST `/auth/login` | `{username, password}` | `Session {token, user, permissions[]}` | public | 401 wrong credentials, 403 blocked | Login |
| GET `/auth/me` | — | `Session` | signed in | 401 | session restore |
| POST `/auth/password` | `{currentPassword, newPassword}` (≥ 8) | `{ok: true}` | signed in | 422 | Profile |
| GET `/search` | `q` (≥ 2 chars) | `SearchHit[] {kind: student\|group\|teacher\|course, id, title, subtitle}`: max 6 students, 4 groups, 3 teachers, courses | staff (students get `[]`) | — | Ctrl+K |
| GET `/branches`, POST, PATCH `/branches/{id}` | `Branch {name, code, address, phone, workingHours {start, end, days[]}, active}` | `Branch` | read: all; write: `branches.manage` | 409 duplicate code, 422 | Settings, filters |
| GET `/holidays`, POST, DELETE `/holidays/{id}` | `{date, name, branchId\|null}` | `{holiday, lessonsCancelled}` / `{lessonsRestored}` | write: `branches.manage` | 409 duplicate | Calendar |
| GET `/rooms`, POST, PATCH `/rooms/{id}` | `?branchId`; `{name, capacity, equipment[], online, active, branchId?}` | `Room` | read: academic; write: `rooms.write` (admin pinned) | 422 | Rooms, forms |
| GET `/courses`, POST, PATCH `/courses/{id}` | `?status`; `Course` minus `priceHistory` | `CourseRow` / `Course` (`monthlyFee`, `priceHistory` FINANCE) | read: academic; write: `courses.write` | 422 | Courses, forms |
| GET/POST `/courses/{id}/materials` | `{title, url, kind}` | `Material` | read: academic + student of the course; write: `courses.write` | 422 | Courses, student Kurslarim |
| GET `/teachers`, GET/POST/PATCH `/teachers/{id}` | `?branchId`; `Teacher` | `TeacherRow` (`attendanceOnTime` gated) | read: academic; write: `teachers.write` | 422 "Filialni tanlang" (director, see B.15) | Teachers |

**Students and enrollments**

| Method & path | Params / body | Response | Access | Errors | Used by |
| --- | --- | --- | --- | --- | --- |
| GET `/students` | `q, groupId, courseId, filter=new\|debtors\|risk\|frozen, sort=name\|registered\|attendance\|debt, branchId, page, pageSize` | `Paged<StudentRow>` (active only) | `students.read` | — | Students, pickers, duplicate check |
| POST `/students` | `RegisterInput` (B.6) | `RegisterResult` | `students.write` (+ `payments.write` for `firstPayment`) | 409 duplicate phone / group full / locked month, 422 | Registration |
| GET `/students/{id}` | — | `StudentRow` | `students.read`, in scope | 403, 404 | Profile |
| PATCH `/students/{id}` | names, phone, guardian, birthDate, notes, `status` | `Student` | `students.write` | 422 archive with active course | Profile |
| GET `/students/{id}/progress` | — | `StudentProgress {courses[] {attendanceRate, grades[], averageGrade…}, attendance: AttendanceHistoryRow[] {id = "lessonId:studentId" (stable), lessonId, date, start, end, courseName, groupName, teacherName, mark, topic, note}, homework[]}` | staff with access, or the student themself | 403 | Profile Davomat, student cabinet |
| GET `/students/{id}/account` | — | `StudentAccount` | `finance.read` | 403 | Profile, Money tab |
| GET `/enrollments` | `studentId, groupId, status` | `EnrollmentRow[]` | `students.read` / `enrollments.write` | — | Profile, Enrollments |
| POST `/enrollments` | `{studentId, groupId, startDate, monthlyFee?, discount?, mode?}` | `Enrollment` | `enrollments.write` | 409 already enrolled / full / locked month, 422 | Profile, Group |
| POST `/enrollments/{id}/transfer` | `{groupId, date, monthlyFee?, discount?}` | `Enrollment` (new one when the course changes) | `enrollments.write` | 409, 422 | Profile, Group |
| POST `/enrollments/{id}/status` | `{status: active\|frozen\|terminated, reason}` | `Enrollment` | `enrollments.write` | 422 invalid transition / no reason | Profile, Group |
| PATCH `/enrollments/{id}/billing` | `{from, monthlyFee, discount, reason}` | `Enrollment` (appends a billing version) | `payments.correct` | 409 locked month, 422 | Money tab |
| GET/POST `/applications`, POST `/applications/{id}/reject` | `{fullName, phone, courseId, preferredTime, source}` | `Application` | `enrollments.write` | — | **unused** (hidden in pilot) |

**Groups, lessons, attendance**

| Method & path | Params / body | Response | Access | Errors | Used by |
| --- | --- | --- | --- | --- | --- |
| GET `/groups` | `q, courseId, teacherId, status, branchId` | `GroupRow[]` | academic / students.read; teacher: own; student: own | — | Groups, pickers |
| GET `/groups/{id}` | — | `GroupRow + roster[]` | same | 403, 404 | Group page |
| POST `/groups` | `GroupInput {name, courseId, teacherId, roomId, days[], startTime, durationMinutes, startDate, capacity, branchId?}` | `{group, lessonsCreated}` | `groups.write` | 409 conflicts, 422 working hours / closed day | New group |
| PATCH `/groups/{id}` | `{name, teacherId, roomId, capacity}` | `Group` (cascades teacher/room to future lessons) | `groups.write` | 404 | Group settings |
| POST `/groups/{id}/close` | — | `Group` | `groups.write` | — | Group settings |
| POST `/groups/check` | `GroupInput + excludeGroupId?` | `Conflict[]` | `groups.write` / `lessons.write` | — | New group, weekly dialog |
| PUT `/groups/{id}/schedule` | `ScheduleInput {days[], startTime, endTime, roomId, ignoreConflicts?}` | `{group, lessonsCreated, lessonsRemoved}` | `lessons.write` | 409 conflicts, 422 | Timetable weekly dialog |
| GET `/groups/{id}/journal` | — | `{lessons[], students[], cells{lessonId:studentId → record}}` | `attendance.read` | 403 | Group journal |
| GET `/lessons` | `from, to, groupId, teacherId, status, branchId` | `LessonRow[]` | academic / student own / teacher own | — | Timetable, Rooms, Attendance, dashboards |
| POST `/lessons` | `{groupId, date, start, end, roomId, teacherId, topic}` | `Lesson` | `lessons.write` | 409, 422 | One-off lesson |
| PATCH `/lessons/{id}` | `{date, start, end, roomId, teacherId, ignoreConflicts?}` | `Lesson` | `lessons.write` | 409, 422 | Timetable, panel, rooms |
| POST `/lessons/{id}/cancel` / `/restore` | `{reason}` / — | `Lesson` | `lessons.write` | 409, 422 | Timetable, panel |
| POST `/lessons/check` | candidate lesson + `lessonId?` | `Conflict[] {lessonId, kind: teacher\|room\|group, …}` | `lessons.write` | — | Lesson dialog |
| GET `/lessons/{id}/sheet` | — | `LessonSheet` | own teacher; `attendance.read` | 403 | Lesson page |
| PUT `/lessons/{id}/sheet` | `{records[], topic, homework}` | `LessonSheet` | own teacher, inside edit window | 403, 422 outside window / cancelled | Lesson page |

**Money**

| Method & path | Params / body | Response | Access | Errors | Used by |
| --- | --- | --- | --- | --- | --- |
| GET `/finance/summary` | `month=YYYY-MM, branchId` | `FinanceSummary {month, received, receivedToday, charged, totalDebt, overdueDebt, debtors, overdueDebtors, dueSoon, byMethod[], byBranch[]}` | `finance.read` | 403 | Director dashboard |
| GET `/payments` | `q, from, to, methodId, kind, status, branchId, page, pageSize` | `PaymentsPage` | `finance.read` | — | Payments |
| GET `/payments/{id}` | — | `PaymentRow` | `finance.read` | 404 | Payments drawer |
| POST `/payments` | `PaymentInput` (B.8; `reference` optional, not sent by the UI) | `{payment, account, repeated?}` | `payments.write`; refund `payments.correct` | 409 locked month, 422 amount / method / date / refund > credit | Payment dialog |
| POST `/payments/{id}/void` | `{reason}` | `PaymentRow` | `payments.correct` | 409, 422 | Payments, Money tab |
| POST `/payments/{id}/correct` | `{amount?, methodId?, date?, reference?, note?, enrollmentId?, reason}` | `PaymentRow` (new) | `payments.correct` | 409, 422 | Payments, Money tab |
| POST `/adjustments` | `{studentId, obligationId, amount, reason}` | `Adjustment` | `payments.correct` | 422 not started / > obligation | Money tab |
| GET `/debts` | `q, filter, minDays, sort, branchId, page, pageSize` | `DebtsPage` | `finance.read` | — | Debtors |
| GET `/me/account` | — | `MyAccount` | student | — | Student cabinet |
| GET/POST/PATCH `/payment-methods` | `{name, active}` | `PaymentMethod` | read: `finance.read` or `paymentMethods.manage`; write: `paymentMethods.manage` | 409 duplicate, 422 last active | Billing, payment dialog |
| GET/PUT `/billing-settings` | `BillingSettings` | same | `billing.manage` (read also `finance.read`) | 422 | Billing |
| GET `/accounting/reports` | `month` | `MonthlyReportSummary[]` | `accounting.export\|approve` | — | Accounting |
| POST `/accounting/reports` | `{month}` | `MonthlyReport` | `accounting.export` | 409 approved | Accounting |
| GET `/accounting/reports/{id}` | — | `MonthlyReport` | same | 404 | Report page |
| POST `/accounting/reports/{id}/approve` / `archive` / `correct` | — / — / `{reason}` | `MonthlyReport` | `accounting.approve` | 409 unfinished month or failing checks | Report page |

**Dashboards, reports, system**

| Method & path | Params | Response | Access | Used by |
| --- | --- | --- | --- | --- |
| GET `/dashboards/admin` | `branchId` | `AdminDashboard` (finance block redacted, attendance gated) | `academic.read` / `students.read` | admin, manager, director dashboards |
| GET `/reports/network` | `months` (default 6) | `NetworkReport {totals, branches[]}` | `reports.network` | director, manager dashboards |
| GET `/reports/section` | `section, from, to, branchId` | `SectionReport` (B.16) | section-specific (B.16) | Reports |
| GET `/reports/admin` (`days`), `/reports/branch` (`branchId, months`), `/reports/teacher` | — | `AdminReport`, `BranchReport`, `TeacherReport` | various | **unused** |
| GET `/users` (`role`), POST, PATCH `/users/{id}`, POST `/users/{id}/reset-password` | B.18 | `User` / `{user, temporaryPassword}` | `users.manage` | Users |
| GET `/roles`, PUT `/roles/{role}` | `{permissions[]}` | `RolePermissions` | `roles.manage` | Roles |
| GET/PUT `/settings` | `SystemSettings` | same | `settings.manage` (GET: all signed-in) | General |
| GET `/audit` | `q, entity, page, pageSize` | `Paged<AuditEntry>` | `audit.read` | Audit |

### C.3 Proposed FastAPI endpoints (deltas to the existing contract)

Everything in C.2 should be implemented **as is**: same path, same shape. The rows below are additions or changes that the requirements R1–R8 or the gaps in §B make necessary. All rows are **[PROPOSED]** unless marked otherwise.

#### C.3.1 Login and session

| Method & path | Body / params | Example response | Access | Errors |
| --- | --- | --- | --- | --- |
| POST `/auth/google` | `{ "idToken": "<Google ID token from Google Identity Services>" }` | `{"token":"<jwt>","expiresAt":"2026-12-02T23:00:00+05:00","user":{"id":"u-12","username":"a.karimov","fullName":"Karimov Azizbek","role":"admin","branchId":"b-chi","personId":null,"email":"a.karimov@kingdom.uz","active":true},"permissions":["students.read","…"],"branchAccess":{"all":false,"branchIds":["b-chi"]}}` | public | 401 bad or expired token / wrong audience; 403 email not registered or account blocked; 403 domain not allowed |
| GET `/auth/me` | — | same `Session` (incl. `branchAccess`) | signed in | 401 |
| POST `/auth/logout` | — | `{ "ok": true }` (revokes the session server-side) | signed in | — |
| POST `/auth/login` | `{username, password}` | `Session` | **only when `AUTH_PASSWORD_ENABLED=true`** (demo, local dev) | 401, 403 |
| POST `/auth/password` | — | — | remove, or keep only for password accounts | — |

- `branchAccess` replaces the `!user.branchId` heuristic (A.1). The frontend change is small: use `session.branchAccess.all` where `multiBranch` is computed today. [CODE] places: `StudentsPage.tsx`, `DebtsPage.tsx`, `PaymentsPage.tsx`, `TimetablePage.tsx`, `GroupsPage.tsx`, `TeachersPage.tsx`, `RegisterDrawer.tsx`, `ReportsPage.tsx`.
- Token: short-lived signed JWT (for example 8 h = `sessionTimeoutMinutes`) or an opaque session id stored in `auth_sessions` (§D.7). With opaque sessions, logout and blocking can revoke a session immediately. Recommended.

#### C.3.2 Branches, users, access

| Method & path | Purpose | Access |
| --- | --- | --- |
| GET `/branches` | unchanged; add `?active=true` | signed in |
| PUT `/users/{id}/branch-access` `{all: bool, branchIds: []}` | R1: branch access separate from role and finance. Default by role: director and manager `all=true`, admin one branch. | `users.manage` |
| PATCH `/users/{id}` add `personId` | link a user to a teacher or student record (fixes the B.15 gap) | `users.manage` |
| POST `/teachers/{id}/account` `{email}` | create or link the teacher's Google login from the teacher record | `users.manage` |

Errors: 409 email already linked; 422 admin without branch, or a finance-locked role given finance.

#### C.3.3 Dashboard and search

| Method & path | Example response (trimmed) | Notes |
| --- | --- | --- |
| GET `/dashboards/admin?branchId=` | unchanged `AdminDashboard` | Do not compute attendance blocks for callers without `attendance.read` (R3). |
| GET `/dashboards/director` | `{"finance":{…FinanceSummary},"branches":[{"branchId":"b-chi","name":"Chilonzor","activeStudents":212,"attendanceRate":91,"received":48600000,"debt":7300000,"debtors":18}],"attention":{"unapprovedReportId":"RPT-2026-11-ALL-v1","overdueDebtors":9,"missingAttendance":4,"conflicts":2}}` | Replaces 4 calls made today (B.3). Director only. |
| GET `/search?q=` | unchanged | Searches **all statuses** of students (today the list hides archived students). Add `status` to the subtitle. |

#### C.3.4 Students and enrollments

| Method & path | Change | Example / rule |
| --- | --- | --- |
| GET `/students` | add `status=active\|archived\|all` (default active) | gives archived students a way back (B.5) |
| POST `/enrollments` | unchanged contract; **DB rule**: at most one non-ended enrollment per (student, group). A second group of the **same course** is a policy decision (B.7). | 409 `{"message":"O'quvchi bu guruhda allaqachon o'qiydi."}` |
| POST `/enrollments/{id}/transfer` | Same course: **close the current `group_membership` row (`valid_to = date − 1`) and open a new one** instead of overwriting `groupId`. The enrollment and its billing continue. Response adds `membership`. | `{"enrollment":{…},"membership":{"id":"gm-88","groupId":"g-14","validFrom":"2026-12-05","validTo":null}}` |
| GET `/enrollments/{id}/memberships` | new: dated group history for the profile's "Kurslar tarixi" and for attendance rosters | `[{"groupId":"g-3","groupName":"IELTS 2","validFrom":"2026-09-01","validTo":"2026-12-04"},{"groupId":"g-14",…}]` |
| POST `/enrollments/{id}/status` | add optional `date` (today default). A freeze writes `enrollment_freezes`. | 422 date in a locked month |

#### C.3.5 Courses, groups, teachers, rooms

- Unchanged contracts. **Server-side checks that are missing in the mock** [CODE gaps → PROPOSED]:
  - `PATCH /groups/{id}` must run the conflict check on teacher and room changes (409) and check `capacity ≥ enrolled` (422).
  - `POST /teachers` must accept `branchId` from the director (or the UI must send it).
  - Group form: teacher and room must belong to the group's branch (422).

#### C.3.6 Timetable: weekly rules vs dated sessions (R6)

| Method & path | Body | Response | Rules |
| --- | --- | --- | --- |
| GET `/groups/{id}/schedule` | — | `{"rules":[{"id":"sr-1","weekday":1,"start":"14:00","end":"15:30","roomId":"r-2","teacherId":"t-4","validFrom":"2026-12-03","validTo":null}]}` | academic |
| PUT `/groups/{id}/schedule` | **Backward compatible**: accept today's `ScheduleInput {days, startTime, endTime, roomId, ignoreConflicts}` (one slot for all days, teacher = group teacher), **and** the richer `{rules:[{weekday, start, end, roomId, teacherId?}], effectiveFrom?: date (default tomorrow), ignoreConflicts?}` | `{group, rules[], lessonsCreated, lessonsRemoved, conflicts[]}` | `lessons.write`. Closes the current rule set (`valid_to = effectiveFrom − 1`), opens new rules, deletes future sessions **without attendance** generated from old rules, regenerates. 409 with conflicts unless `ignoreConflicts`. |
| POST `/groups/check` | unchanged; also accept `rules[]` | `Conflict[]` | — |
| (job) `generate_sessions` | — | — | Daily 02:00 Asia/Tashkent: for every active group, materialise sessions up to **today + 8 weeks** from the active rules, skipping holidays and closed days. Idempotent through the unique (group, date, start) key (§D.3). |
| GET `/lessons` | unchanged | `LessonRow[]` + `ruleId` (null = one-off) | — |
| POST `/lessons` | unchanged (one-off session, has a date) | `Lesson` | — |
| PATCH `/lessons/{id}` | unchanged (exception to one date): sets `is_exception = true` so regeneration never overwrites it | `Lesson` | — |

**Conflict policy to implement** [PROPOSED, derived from current behaviour [CODE] §B.13]:
- A conflict means the same teacher, the same non-online room or the same group in overlapping time on the same date.
- Rule saves check the next 8 weeks of would-be sessions. A conflict is a hard block (409, with the list) unless the caller has `lessons.write` and sends `ignoreConflicts` (today only drag-and-drop does).
- A forced override is written to the audit log.
- Working hours, closed days and holidays → 422, never overridable.

#### C.3.7 Attendance (R2)

| Method & path | Change |
| --- | --- |
| GET `/attendance/my-lessons?from=&to=` | **New, optional.** Teacher lessons where `lesson_sessions.teacher_id = me` (**any group**, so substitutes work). Today `/lessons?teacherId=` fails for substitutes (B.14). Alternatively, fix `/lessons` scoping for teachers: show lessons where `lesson.teacher_id = me` **or** `group.teacher_id = me` (read-only for the latter). |
| GET `/lessons/{id}/sheet` | Roster = enrollments whose **group membership covers `lesson.date`** and that are **not frozen on that date**, plus anyone with a saved record. Add `version` (int) and `savedAt`, `savedBy`. |
| PUT `/lessons/{id}/sheet` | Body `{records:[{studentId, mark, note}], version}`. Upsert per (session, enrollment). 409 if `version` is stale (two devices). 422 if a student is not on the roster or the mark is unknown. 403 outside the edit window (`attendanceEditDays`). Drop `grade`, `topic` and `homework` for the pilot, or ignore them. |

Example `PUT` response: `{"lesson":{"id":"l-901","attendanceTaken":true,"status":"done"},"records":[{"studentId":"s-4","enrollmentId":"e-7","mark":"late","note":"10 daqiqa"}],"version":3,"savedAt":"2026-12-02T15:41:00+05:00","savedBy":"u-31","editable":true}`

#### C.3.8 Payments and debtors (R5)

| Method & path | Change | Example |
| --- | --- | --- |
| POST `/payments` | Keep the body. Optional new `obligationId` (pay a specific monthly charge first) **only if the product wants it**. Response adds `allocations[]`. | `{"payment":{"id":"TX-000231","receiptNo":"KV-2026-000231","amount":600000,"enrollmentId":null,…},"allocations":[{"obligationId":"OB-e-7-20261101","enrollmentId":"e-7","month":"2026-11","amount":450000},{"obligationId":"OB-e-9-20261105","enrollmentId":"e-9","month":"2026-11","amount":150000}],"account":{"debt":300000,"overdue":0,"credit":0,…}}` |
| GET `/payments/{id}` | add `allocations[]` | — |
| POST `/payments/{id}/correct` | unchanged; the UI should expose `enrollmentId` (B.9) | — |
| GET `/debts` | unchanged; optionally add `groupBy=course` for a per-course debtor list | — |

Errors: 409 `{"message":"2026-10 oyi hisoboti tasdiqlangan — o'zgartirib bo'lmaydi."}` (locked month); 422 for amount ≤ 0, an inactive method, a future date, or a refund > credit. A repeated `requestId` → 200 with `repeated: true` (not an error).

#### C.3.9 Expenses (no source today)

**[CODE]** No expense model or API exists. `CLAUDE.md` lists "full FMS" as out of scope, and `docs/API_CONTRACTS.md` gives expenses to the FMS. **[REQ]** The request asks to cover expenses, and the Reports "Xarajatlar" section waits for a source. **[PROPOSED]** A minimal branch expense ledger, enough for the report section:

| Method & path | Body | Access | Errors |
| --- | --- | --- | --- |
| GET `/expenses` | `from, to, branchId, categoryId, q, page, pageSize` → `Paged<Expense> & {sum}` | `finance.read` | — |
| POST `/expenses` | `{date, branchId?, categoryId, amount, methodId?, note, requestId}` | new `expenses.write` (director, admin) | 409 locked month, 422 |
| POST `/expenses/{id}/void` | `{reason}` | `expenses.write` (or `payments.correct`) | 409 locked month |
| GET/POST/PATCH `/expense-categories` | `{name, active}` | director | 409 duplicate |

Then `/reports/section?section=expenses` returns rows `date, category, branch, amount, note` (the columns already exist, [CODE] `buildSection`). **Decision needed:** build this in the LMS backend, or wait for the FMS.

#### C.3.10 Reports and settings

- `GET /reports/section`: unchanged. Add sections later if R7 is widened: `enrollments` (by course and status), `methods` (payments by method), `teachers` (lessons held, attendance on time).
- **Implement `/reports/network` and `/reports/section` first.** `/reports/admin`, `/reports/branch` and `/reports/teacher` can be skipped (unused, B.16).
- Settings endpoints unchanged. Enforce `sessionTimeoutMinutes` as the session lifetime. `gradeScale` can be dropped while grades are out of the pilot.

### C.4 Demo login vs the Google sign-in the ERP requires

| Aspect | Demo frontend today [CODE] | Required ERP sign-in [REQ] → design [PROPOSED] |
| --- | --- | --- |
| Credential | Username and password (`demo1234`) checked by the mock against `seed.ts` users | Google account. The browser gets an ID token from Google Identity Services; the backend verifies signature, `aud` = our client id, `iss`, `exp`, `email_verified`, and optionally `hd` (the Workspace domain). |
| Who may sign in | Any seeded username | Only emails that a director pre-registered in `users` (no self-sign-up). An unknown email → 403 "Hisobingiz tizimda yo'q. Administratorga murojaat qiling." |
| Token | `mock-<userId>`, never expires, kept in a cookie by `lib/cookieUtils.ts` | Server session (opaque id in `auth_sessions`, or a JWT) with a lifetime of `sessionTimeoutMinutes`, revocable on logout or block |
| Role and permissions | From `users.role` + `effectivePermissions` | Same: Google only proves identity; role, branch access and permissions come from our DB |
| Logout | Client only | `POST /auth/logout` revokes the session; the frontend also calls `google.accounts.id.disableAutoSelect()` |
| Account creation | `POST /users` returns a temporary password; registration creates a student user with a temporary password | `POST /users {email, role, branchAccess}`, no password. The temporary-password UI (UsersPage, RegisterDrawer success screen, reset-password) must be removed or hidden. |
| Students | Get logins automatically at registration | **Decision needed:** do students sign in at all in the pilot, and with which Google account (personal Gmail)? If not, skip creating student users. |
| Demo | Shortcut buttons and reset data | Keep only for the mock build (`USING_MOCK_API`). The production backend should disable `/auth/login` (`AUTH_PASSWORD_ENABLED=false`). |
| Frontend changes needed | — | A "Google bilan kirish" button on `LoginPage.tsx` calling `POST /auth/google`. Remove the password change from `ProfilePage.tsx` for Google accounts. Use `branchAccess` (C.3.1). |

---

## D. PostgreSQL requirements

Everything in this section is **[PROPOSED]** except where a row cites the frontend fact it is built on. The design keeps the frontend contract (§C.2) working unchanged. The mock's in-memory model (`client/src/mock/seed.ts` `MockDb`, `client/src/api/contracts.ts`) is the starting point.

### D.1 Principles

1. **IDs:** `text` primary keys keep the frontend's readable formats where users see them: `TX-000123` payments, `KV-2026-000001` receipts, `KE-10001` student codes, `RPT-2026-11-ALL-v1` reports ([CODE] `server.ts` `nextId`, `buildPayment`, `register`). For everything else, use `uuid` or `bigint identity` and expose it as a string. The frontend treats every id as an opaque string ([CODE] `contracts.ts` `type ID = string`).
2. **Money:** `bigint` so'm, with `CHECK (amount >= 0)` and the sign carried by `kind`. Never `numeric` with decimals, never `float`. [CODE] `contracts.ts` `Money`.
3. **Dates:** `date` for business dates, `timestamptz` for events, `time` for lesson times. The business timezone is `Asia/Tashkent`; compute "today" there.
4. **Append-only money.** Payments, refunds, adjustments and billing versions are never updated in place except for the void fields. Fixes are new rows. [CODE] `CLAUDE.md` "Fixes are new records".
5. **Derived values are not editable.** Balances, debt, overdue days and obligation status are computed ([CODE] `domain/billing.ts`). Charges and allocations may be **materialised** for reporting, but only by the billing service, deterministically (D.5).
6. **Every table has `created_at`, `created_by`** (user id). Every write produces an `audit_log` row in the same transaction.
7. **Branch on every operational row** (`branch_id NOT NULL`), so scope filters are a simple `WHERE branch_id = ANY(:allowed)`.

### D.2 Organisation, users, access, audit

```sql
branches (
  id text PK, code text UNIQUE NOT NULL, name text NOT NULL, address text, phone text,
  work_start time NOT NULL, work_end time NOT NULL CHECK (work_start < work_end),
  work_days smallint[] NOT NULL CHECK (cardinality(work_days) >= 1),   -- ISO 1..7
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
)
holidays (
  id text PK, date date NOT NULL, name text NOT NULL, branch_id text NULL REFERENCES branches,  -- NULL = all branches
  UNIQUE NULLS NOT DISTINCT (date, branch_id)                                   -- [CODE] 409 duplicate date
)
users (
  id text PK, email citext UNIQUE NOT NULL,             -- Google identity (C.4)
  google_sub text UNIQUE NULL,                          -- filled at first Google sign-in
  username text UNIQUE NULL, password_hash text NULL,   -- demo / dev only
  full_name text NOT NULL, role text NOT NULL CHECK (role IN ('director','manager','admin','teacher','student')),
  home_branch_id text NULL REFERENCES branches,
  teacher_id text NULL REFERENCES teachers, student_id text NULL REFERENCES students,   -- replaces personId
  CHECK (NOT (teacher_id IS NOT NULL AND student_id IS NOT NULL)),
  CHECK (role <> 'teacher' OR teacher_id IS NOT NULL),  -- fixes B.15 "teacher login sees nothing"
  CHECK (role <> 'student' OR student_id IS NOT NULL),
  active boolean NOT NULL DEFAULT true, last_login_at timestamptz
)
user_branch_access (                                     -- R1: branch access is data, not role
  user_id text REFERENCES users ON DELETE CASCADE, branch_id text REFERENCES branches,
  PRIMARY KEY (user_id, branch_id)
)
-- plus users.all_branches boolean NOT NULL DEFAULT false (director, manager = true)
role_permissions (role text, permission text, PRIMARY KEY (role, permission))   -- the editable matrix (RolesPage)
auth_sessions (
  id text PK (random 256-bit), user_id text REFERENCES users, created_at timestamptz, expires_at timestamptz,
  revoked_at timestamptz NULL, user_agent text, ip inet
)
audit_log (
  id bigint identity PK, at timestamptz NOT NULL DEFAULT now(), user_id text, user_name text,
  action text NOT NULL, entity text NOT NULL, entity_id text NOT NULL, details text,
  branch_id text NULL, before jsonb NULL, after jsonb NULL
)  -- index (entity, entity_id), (at DESC); no 2000-row cap (the mock caps it, [CODE] server.ts audit)
```

Permission rules that must live in **code**, not in the editable matrix ([CODE] `client/src/app/permissions.ts`):
- `FINANCE_LOCKED`: manager and teacher can never hold finance permissions.
- `PILOT_REVOKED`: the pilot switches.
- `LOCKED_GRANTS`: the director keeps `users.manage` and `roles.manage`.

Effective permissions = `role_permissions(role)` − finance locks − pilot switches, exactly like `effectivePermissions`.

### D.3 Academic structure: courses, rooms, teachers, groups, weekly rules, dated sessions

```sql
courses (id text PK, name text NOT NULL, level text, description text, duration_months int, total_lessons int,
         lesson_minutes int NOT NULL DEFAULT 90, active boolean NOT NULL DEFAULT true)
course_prices (course_id text REFERENCES courses, valid_from date NOT NULL, monthly_fee bigint NOT NULL CHECK (monthly_fee >= 0),
               set_by text, PRIMARY KEY (course_id, valid_from))          -- = Course.priceHistory; current = latest
course_materials (id text PK, course_id text REFERENCES courses, title text, url text, kind text CHECK (kind IN ('link','file')), added_at timestamptz)
rooms (id text PK, branch_id text NOT NULL REFERENCES branches, name text NOT NULL, capacity int NOT NULL CHECK (capacity > 0),
       equipment text, online boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true, UNIQUE (branch_id, name))
teachers (id text PK, branch_id text NOT NULL REFERENCES branches, last_name text NOT NULL, first_name text NOT NULL, middle_name text,
          phone text NOT NULL, email citext, subjects text[], max_weekly_hours int, active boolean NOT NULL DEFAULT true)
groups (
  id text PK, branch_id text NOT NULL REFERENCES branches, course_id text NOT NULL REFERENCES courses,
  name text NOT NULL, teacher_id text NOT NULL REFERENCES teachers,   -- default teacher of the group
  room_id text NOT NULL REFERENCES rooms,                                -- default room
  capacity int NOT NULL CHECK (capacity > 0), start_date date NOT NULL, end_date date NULL,
  status text NOT NULL CHECK (status IN ('active','closed')),
  UNIQUE (branch_id, name)
)
schedule_rules (                                     -- R6: weekly rule, no calendar date of its own
  id text PK, group_id text NOT NULL REFERENCES groups,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time time NOT NULL, end_time time NOT NULL CHECK (start_time < end_time),
  room_id text NOT NULL REFERENCES rooms, teacher_id text NOT NULL REFERENCES teachers,
  valid_from date NOT NULL, valid_to date NULL,     -- versioning: a schedule change closes the old rules
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
)
-- one rule per group+weekday+start at any time:
--   EXCLUDE USING gist (group_id WITH =, weekday WITH =, daterange(valid_from, valid_to, '[]') WITH &&,
--                       tsrange-of-times WITH &&)   (needs btree_gist)
lesson_sessions (                                    -- dated instance; attendance hangs on this
  id text PK, group_id text NOT NULL REFERENCES groups, branch_id text NOT NULL, course_id text NOT NULL,
  rule_id text NULL REFERENCES schedule_rules,      -- NULL = one-off lesson
  date date NOT NULL, start_time time NOT NULL, end_time time NOT NULL CHECK (start_time < end_time),
  teacher_id text NOT NULL REFERENCES teachers, room_id text NOT NULL REFERENCES rooms,
  status text NOT NULL CHECK (status IN ('scheduled','done','cancelled')),
  cancel_reason text, is_exception boolean NOT NULL DEFAULT false,   -- moved or edited by hand; generator leaves it alone
  attendance_taken boolean NOT NULL DEFAULT false,                 -- cached flag; true iff records exist
  attendance_version int NOT NULL DEFAULT 0, attendance_saved_at timestamptz, attendance_saved_by text,
  topic text, homework text,                                        -- kept for later; unused in the pilot
  UNIQUE (group_id, date, start_time)                               -- makes generation idempotent
)
-- indexes: (branch_id, date), (teacher_id, date), (room_id, date)
```

**Rules vs sessions.**
- **[CODE]** Today the rule is `groups.days + start_time + duration + room + teacher`, and 12 weeks of sessions are generated once (`server.ts` `generateLessons`, `setSchedule`).
- **[PROPOSED]** Store the rules in `schedule_rules`, one row per weekday slot with its own time, room and teacher, as R6 asks. A generator job materialises sessions 8 weeks ahead (C.3.6). Keep `groups.teacher_id` and `room_id` as defaults for the form and for the existing `Group` response. `Group.days`, `startTime` and `durationMinutes` in the API can be **derived from the active rules** when they all share one slot, so the current frontend keeps working.
- **Teacher, room and group conflicts are not DB constraints.** They can be overridden ([CODE] drag-and-drop `ignoreConflicts`). They are checked in the service with an overlap query on `lesson_sessions` (same date, `(start, end)` overlaps, status ≠ cancelled, and `room.online = false` for room clashes).
- **Holidays and closed days** are checked by the generator and by every write (422).

### D.4 Students, enrollments, group membership history

```sql
students (
  id text PK, code text UNIQUE NOT NULL,            -- KE-10001
  branch_id text NOT NULL REFERENCES branches,      -- home branch; payments are attributed here today ([CODE] buildPayment)
  last_name text NOT NULL, first_name text NOT NULL, middle_name text, birth_date date,
  phone text NOT NULL, guardian_name text, guardian_phone text, notes text,
  status text NOT NULL CHECK (status IN ('active','archived')),
  registered_at timestamptz NOT NULL, registered_by text REFERENCES users
)
-- phone normalised to the last 9 digits in a generated column; index it for duplicate lookup and search
-- duplicate phones are allowed on purpose (siblings: allowDuplicate, [CODE] register) -> no UNIQUE
enrollments (                                       -- one per student per COURSE STINT; several per student (R4)
  id text PK, student_id text NOT NULL REFERENCES students, course_id text NOT NULL REFERENCES courses,
  branch_id text NOT NULL REFERENCES branches,      -- branch of the current group
  status text NOT NULL CHECK (status IN ('active','frozen','terminated','completed')),
  start_date date NOT NULL, end_date date NULL CHECK (end_date IS NULL OR end_date >= start_date - 1),
  billing_mode text NOT NULL CHECK (billing_mode IN ('enrollment','calendar')),
  transferred_from text NULL REFERENCES enrollments,  -- course change ([CODE] transfer to another course)
  created_at timestamptz, created_by text
)
group_memberships (                                 -- NEW: dated group history (fixes B.7 / B.14 gaps)
  id text PK, enrollment_id text NOT NULL REFERENCES enrollments, student_id text NOT NULL, group_id text NOT NULL REFERENCES groups,
  valid_from date NOT NULL, valid_to date NULL, reason text,
  EXCLUDE USING gist (enrollment_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&),   -- one group at a time per enrollment
  EXCLUDE USING gist (student_id WITH =, group_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&)  -- never twice in one group
)
enrollment_freezes (id text PK, enrollment_id text REFERENCES enrollments, from_date date NOT NULL, to_date date NULL, reason text NOT NULL,
                    EXCLUDE USING gist (enrollment_id WITH =, daterange(from_date, to_date, '[]') WITH &&))
enrollment_events (id bigint identity PK, enrollment_id text REFERENCES enrollments, at timestamptz, action text CHECK (action IN
                   ('enrolled','transferred','frozen','resumed','terminated','completed','billing')), by_user text, note text)
                   -- = Enrollment.history ([CODE] contracts.ts EnrollmentEvent)
applications (...)                                  -- optional; hidden in the pilot ([CODE] EnrollmentsPage)
```

- **One student profile, many enrollments (R4).** Today [CODE] the mock refuses a second **active or frozen** enrollment in the **same group** only. **[PROPOSED]** Enforce this in the DB with the second exclusion constraint above. Allowing two active enrollments in the **same course** (different groups) is a product decision (B.7). If it is forbidden, add a partial unique index `(student_id, course_id) WHERE status IN ('active','frozen')`.
- **Group transfer (same course):** close the membership (`valid_to = date − 1`), open a new one, and update `enrollments.branch_id`. Billing continues on the same enrollment. **Course transfer:** terminate the enrollment (`end_date = date − 1`), create a new enrollment with `transferred_from` and its own billing versions ([CODE] behaviour, kept).
- **Capacity** (`groups.capacity`) is checked in the service when a membership opens: count memberships covering the date in non-terminated enrollments. It is not a DB constraint (409, [CODE]).
- **Roster of a session** = memberships with `group_id = session.group_id` and `session.date BETWEEN valid_from AND coalesce(valid_to, ∞)`, whose enrollment is not frozen on that date (no freeze row covers the date) and not ended before it. This replaces the mock's "current state" rule (B.14 gap).

### D.5 Money: billing versions, charges, payments, allocations, adjustments, expenses

```sql
billing_settings (singleton row: default_mode, calendar_due_day 1..28, grace_days 0..31, first_calendar_month ('full','prorated'),
                  freeze_policy ('skip','charge'), due_soon_days 0..31, round_to IN (1,100,1000))   -- [CODE] BillingSettings
enrollment_billing_versions (                      -- = Enrollment.billing.versions ([CODE])
  enrollment_id text REFERENCES enrollments, valid_from date NOT NULL,
  monthly_fee bigint NOT NULL CHECK (monthly_fee >= 0),
  discount_kind text NOT NULL CHECK (discount_kind IN ('none','percent','amount')), discount_value bigint NOT NULL DEFAULT 0,
  discount_reason text, CHECK (discount_kind = 'none' OR discount_reason <> ''),
  CHECK (discount_kind <> 'percent' OR discount_value BETWEEN 0 AND 100),
  set_by text, reason text, created_at timestamptz,
  PRIMARY KEY (enrollment_id, valid_from)
)
payment_methods (id text PK, name text UNIQUE NOT NULL, active boolean NOT NULL DEFAULT true)
payments (
  id text PK,                                        -- TX-000123 (sequence)
  receipt_no text UNIQUE NOT NULL,                   -- KV-YYYY-000001 (per-year sequence)
  kind text NOT NULL CHECK (kind IN ('payment','refund')),
  student_id text NOT NULL REFERENCES students, branch_id text NOT NULL REFERENCES branches,
  enrollment_id text NULL REFERENCES enrollments,    -- target course; NULL = oldest debt first
  amount bigint NOT NULL CHECK (amount > 0 AND amount <= 100000000),
  date date NOT NULL, method_id text NOT NULL REFERENCES payment_methods,
  reference text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '',
  CHECK (kind <> 'refund' OR note <> ''),
  status text NOT NULL CHECK (status IN ('active','voided')),
  void_reason text, voided_at timestamptz, voided_by text,
  correction_of text NULL REFERENCES payments, corrected_by text NULL REFERENCES payments,
  request_id text NULL, UNIQUE (request_id),         -- idempotency ([CODE] requestId)
  created_at timestamptz NOT NULL, created_by text NOT NULL
)
charges (                                           -- MATERIALISED obligations ("monthly charge")
  id text PK,                                        -- 'OB-{enrollmentId}-{yyyymmdd}' to match the frontend ([CODE] obligation id)
  enrollment_id text NOT NULL REFERENCES enrollments, student_id text NOT NULL, branch_id text NOT NULL, course_id text NOT NULL,
  month char(7) NOT NULL, period_start date NOT NULL, period_end date NOT NULL,
  due_date date NOT NULL, deadline date NOT NULL,
  base_amount bigint NOT NULL, discount_amount bigint NOT NULL, prorated boolean NOT NULL,
  frozen boolean NOT NULL DEFAULT false,
  billing_version_from date NOT NULL,               -- which version produced it
  generation int NOT NULL,                          -- bump when recomputed (price change, freeze, transfer)
  UNIQUE (enrollment_id, period_start)
)
adjustments (                                       -- reductions of one charge ([CODE] Adjustment)
  id text PK,                                        -- ADJ-000001
  charge_id text NOT NULL REFERENCES charges, enrollment_id text, student_id text, branch_id text,
  amount bigint NOT NULL CHECK (amount > 0), reason text NOT NULL, date date NOT NULL,
  created_at timestamptz, created_by text
)
payment_allocations (                               -- MATERIALISED result of the allocation algorithm
  payment_id text REFERENCES payments, charge_id text REFERENCES charges,
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (payment_id, charge_id)
)
student_credit (student_id PK, amount bigint NOT NULL CHECK (amount >= 0))   -- materialised "advance"; optional
expense_categories (id text PK, name text UNIQUE NOT NULL, active boolean)       -- C.3.9, decision pending
expenses (id text PK, branch_id text NOT NULL, date date NOT NULL, category_id text REFERENCES expense_categories,
          amount bigint NOT NULL CHECK (amount > 0), method_id text NULL, note text,
          status text CHECK (status IN ('active','voided')), void_reason text, request_id text UNIQUE,
          created_at timestamptz, created_by text)
```

**How the stored and computed parts fit (important):**

| Concept | Today [CODE] | PostgreSQL [PROPOSED] |
| --- | --- | --- |
| Monthly charge (obligation) | Computed on every read from enrollment + billing versions + freezes + settings (`billing.ts` `obligationsFor`) | Materialised in `charges` by a **billing service that is a 1:1 port of `billing.ts`**. The whole set for an enrollment is regenerated in the same transaction after every change that affects it: new enrollment, billing version, freeze or resume, transfer, termination, billing settings. Rows whose period already started and that have allocations are never deleted silently: a changed amount means a new `generation`, and the reconciliation check flags any change in a locked month. |
| Charge status (paid / partial / pending / overdue / frozen / upcoming), `paidAmount`, `balance`, `overdueDays` | Computed | **Computed at read** from `charges` + `adjustments` + `payment_allocations` and "today". Never stored. |
| Allocation | Computed: target course first (oldest started month), then the oldest started month of any course, then credit. Refunds take credit first, then reverse allocations last-in-first-out (`computeAccount`). | Materialised in `payment_allocations`. Because a void, a correction or a price change can reshuffle **later** allocations, recompute **all allocations of the student** in the write transaction with the same algorithm (lock the student row: `SELECT … FOR UPDATE`). The result must equal `computeAccount` for every case in `billing.test.ts`. |
| Revenue | Sum of active payment rows (minus refunds) in the period, by `payments.branch_id` | Same. **Never** sum allocations for revenue: a payment split across 2 courses counts once (R5). |
| Debt per course | Sum of open charge balances of that enrollment | Same, from `charges` − `adjustments` − allocations |
| Balance, credit | `BalanceSummary` computed | Computed (or `student_credit` as a cache, recomputed with the allocations) |
| Branch of a payment | Student's home branch | **Decision needed:** keep the home branch, or attribute through allocations to `charges.branch_id` (the course's branch). B.7 and B.16 show the difference. |

**Constraints a DB can enforce:**
- One charge per enrollment per period: `UNIQUE (enrollment_id, period_start)`.
- `SUM(allocations of a payment) ≤ payment.amount`: check it in the service or with a deferred constraint trigger.
- `SUM(allocations of a charge) ≤ charge net amount` (base − discount − adjustments): same.
- Idempotency: `UNIQUE (request_id)`.
- No writes in a locked month: a trigger on `payments`, `adjustments`, `enrollment_billing_versions`, `expenses` and `group_memberships` that checks `month_locks` (D.7). This mirrors `assertOpen` [CODE].

### D.6 Attendance

```sql
attendance_records (
  lesson_session_id text NOT NULL REFERENCES lesson_sessions ON DELETE RESTRICT,
  enrollment_id text NOT NULL REFERENCES enrollments,
  student_id text NOT NULL REFERENCES students,      -- denormalised; the API speaks studentId ([CODE] AttendanceRecord)
  mark text NOT NULL CHECK (mark IN ('present','late','absent','excused')),
  note text NOT NULL DEFAULT '',
  grade smallint NULL,                               -- kept for later; unused in the pilot (R2)
  saved_at timestamptz NOT NULL, saved_by text NOT NULL REFERENCES users,
  PRIMARY KEY (lesson_session_id, enrollment_id),    -- one record per enrollment per lesson
  UNIQUE (lesson_session_id, student_id)
)
attendance_record_history (...)                      -- optional: old value on every re-save ("teacher reopen" audit)
```

- **Save** = upsert of the posted rows + delete of rows no longer posted (the API replaces the whole sheet, [CODE] `PUT /lessons/{id}/sheet`). Increment `lesson_sessions.attendance_version`. Set `attendance_taken = true` and `status = 'done'`. All in one transaction, with an optimistic `version` check (409).
- **Edit window:** `session.date BETWEEN today − attendanceEditDays AND today`, own teacher only. In the service, not the DB.
- **Session deletion:** the generator may delete only future sessions **without** attendance ([CODE] `setSchedule` keeps recorded lessons). `ON DELETE RESTRICT` enforces this.
- **Never delete existing attendance or grade data** ([CODE] `CLAUDE.md` pilot rule).
- **History row id [CODE]:** the frontend keys attendance history rows by `"{lessonId}:{studentId}"` (`contracts.ts` `AttendanceHistoryRow`, opened by that id in `AttendanceHistory.tsx`). The backend must return exactly this id. The `UNIQUE (lesson_session_id, student_id)` key above guarantees it is unique.

### D.7 Monthly accounting and month locks

```sql
monthly_reports (id text PK,                         -- RPT-2026-11-ALL-v1
  month char(7) NOT NULL, branch_id text NULL, version int NOT NULL,
  status text CHECK (status IN ('draft','approved','archived','superseded')),
  generated_at timestamptz, generated_by text, automatic boolean,
  approved_at timestamptz, approved_by text, archived_at timestamptz,
  correction_reason text, supersedes text NULL REFERENCES monthly_reports,
  checks jsonb NOT NULL, sheets jsonb NOT NULL, totals jsonb NOT NULL,     -- frozen snapshot at approval
  UNIQUE NULLS NOT DISTINCT (month, branch_id, version))
month_locks (month char(7), branch_id text NULL, report_id text REFERENCES monthly_reports, locked_at timestamptz,
             PRIMARY KEY (month, branch_id))     -- [CODE] docs/API_CONTRACTS.md mentions month_locks
```

The approval writes the snapshot and the lock in one transaction. A correction version removes the lock until it is approved again. Jobs ([CODE] `docs/API_CONTRACTS.md` §Scheduler): `month_end_report` at 00:05 Asia/Tashkent on the 1st, `overdue_snapshot` daily. Plus the new `generate_sessions` job (C.3.6).

### D.8 Stored vs calculated: summary

| Value | Stored | Calculated at read | Notes |
| --- | :-: | :-: | --- |
| Student, enrollment, membership, freeze, billing version | ✓ | | source of truth |
| Course current price | ✓ (`course_prices`) | latest row | new enrollments copy it into their first billing version |
| Weekly rule | ✓ | | |
| Lesson session | ✓ (materialised by job) | | idempotent generation |
| Attendance record | ✓ | | |
| `attendance_taken` flag | ✓ (cache) | | kept in sync in the save transaction |
| Attendance rate (student, group, branch) | | ✓ | from records; `attendance.read` only |
| Charge (obligation) amounts | ✓ (materialised by the billing service) | | port of `billing.ts`; regenerated on change |
| Charge status, paid amount, balance, overdue days | | ✓ | depends on "today" |
| Payment, refund, adjustment, expense | ✓ (append-only) | | |
| Allocation | ✓ (materialised) | | recomputed per student on every money write |
| Student balance, debt, credit, overdue | | ✓ (or cache) | never editable |
| Revenue | | ✓ | sum of payments, not allocations |
| Monthly report | ✓ (snapshot) | draft: recomputed | approved snapshot never changes |
| Dashboard and report figures | | ✓ | consider materialised views for network reports if slow |

### D.9 Names to check against the Uzbek "database and backend plan" and the TZ

**[UNVERIFIED]** These documents are not in the repo (§0.3), so none of the names above could be aligned with them. When they arrive, compare at least these:
- **Tables:** branches, users, user_branch_access, students, enrollments, group_memberships, schedule_rules, lesson_sessions, attendance_records, charges, payments, payment_allocations, adjustments, expenses, monthly_reports, month_locks, audit_log.
- **Status words:** active, frozen, terminated, completed, archived; present, late, absent, excused; draft, approved, archived, superseded.
- **Billing modes:** enrollment, calendar.
- **Roles:** director, manager, admin, teacher, student.

Also check whether the plan stores charges, or computes them as the frontend does. That decision changes D.5.

---

## E. Build order and acceptance checks

### E.1 Build order [PROPOSED]

Each step ends with the frontend pointed at the backend (`VITE_API_BASE_URL=https://…`) and the listed screens working with **no frontend change**, except where marked "FE".

| Step | Backend work | Screens that then work on the real API | Depends on |
| --- | --- | --- | --- |
| 0 | FastAPI skeleton: `/api/v1`, error format `{message}`, Asia/Tashkent "today", audit middleware, Alembic migrations, the Pydantic models generated from or checked against `docs/openapi.yaml`. Port `billing.ts` to Python and **make every test in `client/src/domain/billing.test.ts` pass** against the port (golden cases). | — | — |
| 1 | Auth: `users`, `auth_sessions`, `role_permissions` with `effectivePermissions` (finance lock, pilot switches, locked grants), `user_branch_access`. `POST /auth/google`, `GET /auth/me`, `POST /auth/logout`; `POST /auth/login` behind a flag. Scope helper `allowed_branches(user)`. Redaction serializers (finance, attendance). | Login (FE: Google button), app shell, navigation | 0 |
| 2 | Reference data: branches, holidays, rooms, courses + prices, teachers, payment methods, billing settings, system settings, users, roles, audit. | Settings (all), Rooms list, Courses, Teachers | 1 |
| 3 | Groups + `schedule_rules` + `lesson_sessions` + generator job + conflict service. `POST /groups`, `/groups/check`, `PUT /groups/{id}/schedule`, `/lessons*` (except the sheet), close group. | Groups, Timetable, Rooms grid, conflict banner | 2 |
| 4 | Students, enrollments, `group_memberships`, freezes, events, billing versions. `POST /students` (all-or-nothing **without** the first payment first), `/enrollments*`, `/students/{id}`, `/search`. | Students, Registration (no payment), Profile (non-money tabs), Enrollments | 3 |
| 5 | Money: charges (materialised by the port), `POST /payments` with idempotency and allocations, void, correct, refunds, adjustments, `/students/{id}/account`, `/me/account`, `/debts`, `/payments`, `/finance/summary`. Registration with `firstPayment`. Month-lock trigger (no locks exist yet). | Payment dialog, Payments, Debtors, Money tab, Registration success, student Payments | 4 |
| 6 | Attendance: sheet GET/PUT with dated rosters, version check, edit window, teacher scoping incl. substitutes. Journal, progress (attendance part). | Teacher Davomat, Lesson page, group journal, profile Davomat, student Davomat | 3, 4 |
| 7 | Dashboards and reports: `/dashboards/admin`, (new) `/dashboards/director`, `/reports/network`, `/reports/section` for all 7 sections. | All dashboards, Reports + Excel | 5, 6 |
| 8 | Monthly accounting: report generation (port `mock/accounting.ts`: 10 sheets, 7 checks), approve, archive, correct, `month_locks`, `month_end_report` and `overdue_snapshot` jobs. | Oylik hisobot, Excel | 5 |
| 9 | Expenses (if decided, C.3.9) and the report section. | Reports → Xarajatlar | 7 |
| 10 | Hardening: rate limits, backups, load test (`docs/CHECKLIST.md` "Needs the real backend"), remove the mock-only paths from production builds. | — | all |

### E.2 Acceptance checks

Each check names the API calls and the database state to verify. "UI path" is the existing screen ([CODE]). Run them on the backend with the current frontend. They match the workflow list in `scripts/ui-check.mjs` where one exists ([CODE] header of that file).

| # | Check | UI path | Expected API / DB result |
| --- | --- | --- | --- |
| 1 | **Second course under the same student** | Admin → Students → name → "Kurs qo'shish" → pick a group of another course → billing → save | `POST /enrollments` → 201. `students` has 1 row, `enrollments` has 2 rows with the same `student_id`, each with its own `group_memberships` and billing version. The profile shows 2 course cards with separate debt. Enrolling again in the same group → 409. Registering a new student with the same phone shows the "already exists" warning (B.6). |
| 2 | **Group transfer** | Profile ⋯ → "Guruhni almashtirish" → same course, date D | The old membership `valid_to = D − 1`, a new membership from D, same `enrollment_id`, billing unchanged, event `transferred`. Attendance saved in the old group before D still appears in the old group's journal. A lesson in the new group before D does **not** list the student. Other course: old enrollment `terminated`, `end_date = D − 1`; new enrollment with `transferred_from`. Full target group → 409. D in a locked month → 409. |
| 3 | **Weekly timetable** | Timetable → "Dars qo'shish" → "Haftalik jadval" → group, Mon/Wed/Fri 14:00–15:30, room → save | `PUT /groups/{id}/schedule` (no date in the body) → rules stored, sessions generated from tomorrow to the horizon, holidays skipped. The calendar shows them. Re-saving with Tue/Thu deletes future sessions **without** attendance and keeps recorded ones. A clash with another group's room → the dialog lists the conflict and Save stays disabled; the server returns 409 for a forced request without `ignoreConflicts`. After 9 weeks the job has created new sessions (no gap after 12 weeks). |
| 4 | **Teacher attendance: save and reopen** | `teacher.demo` → Davomat → today's lesson → mark 1 late, 1 absent with a note → Saqlash → back → open again → change a mark → save | First PUT: one `attendance_records` row per roster enrollment, `attendance_taken = true`, `status = done`, version 1. Reopen shows the saved marks. Second PUT: version 2, one updated row, audit entries for both saves. A save with a stale `version` → 409. Another teacher → 403. A lesson older than `attendanceEditDays` → read-only. A substitute teacher assigned to one lesson can open and save it. A frozen student is not on the roster for dates inside the freeze. |
| 5 | **Partial payment** | Debtors → "To'lov" → amount < debt → method → save | `POST /payments` → one `payments` row, no transaction number needed, receipt `KV-…`. `payment_allocations` covers the oldest started charge of the chosen course first. The response `account.debt` = previous debt − amount. Charge status `partial`. Double-click (same `requestId`) → the same payment, no second row. Future date → 422. |
| 6 | **Allocation across courses, counted once** | Student with 2 courses → payment "Barcha kurslar bo'yicha" larger than course A's debt | Allocations exist on charges of both enrollments, and their sum = the payment amount (rest = credit). `/finance/summary.received` and the payments report section increase by the payment amount **once**. Payment void → allocations removed, debts restored, revenue reduced. |
| 7 | **Debt updates** | Debtors list before and after #5 and a void | `GET /debts` shows the new `debt`, `overdue`, `lastPaymentDate`. The admin dashboard "overdue" counter, the student profile header, and the director's debt KPI all change after one refresh, with no stored balance anywhere. A price change (`PATCH /enrollments/{id}/billing` from next month) changes only future charges. |
| 8 | **Branch-scoped admin** | `admin.demo` (Chilonzor) and `admin2.demo` (Yunusobod) | Every list (students, groups, lessons, payments, debts, teachers, rooms, reports) returns only own-branch rows even with `?branchId=<other>`. `GET /students/{otherBranchId}` → 403. Creating a teacher, room or group forces the own branch. No attendance numbers in any admin response (`attendanceRate*` null, `missingAttendance` empty) and `/lessons/{id}/sheet` → 403. |
| 9 | **Manager across all branches** | `manager.demo` | Dashboard and Reports show all branches with a branch filter. `?branchId=` narrows correctly. **No money anywhere**: `monthlyFee`, `priceHistory`, `billing`, `account` and `finance` are absent from every response; `/payments`, `/debts`, `/finance/summary`, `/students/{id}/account`, `/accounting/*` → 403. Reports sections `payments`, `debts`, `expenses` → 403. (`scripts/ui-check.mjs` "manager money-leak check" also scans the screen text.) |
| 10 | **Director reports** | `director.demo` → Hisobotlar → each section × {this month, last month, custom} × {all branches, one branch} | Cards, table and Excel use the same filter. All-branch cards equal a recount over all branches, not a naive sum (distinct students). The per-branch table has one row per active branch. Payments section revenue = `/finance/summary.received` for the same month. The attendance section rate matches the journal. Expenses → "missing source" until C.3.9 exists. Monthly accounting: generate, approve (finished month, checks OK) → later writes dated in that month → 409. |
| 11 | **Mobile** | Phone 360×740: admin dashboard → payment; teacher → attendance save; student cabinet | No horizontal overflow. The payment dialog and the attendance sticky save bar are usable with a thumb. Bottom tabs for students. The timetable lesson panel opens as a bottom sheet. See B.19 for the results on the current build. |
| 12 | **Registration all-or-nothing** | New student with 2 groups, one of them full | 409, and **no** student, enrollment, payment or user row is created. |
| 13 | **Month lock** | Approve last month → try a back-dated payment, void, adjustment, enrollment start, billing change in that month | Each → 409 with the Uzbek message. A correction version unlocks it until re-approved. |
| 14 | **Google sign-in** | Registered email → in; unregistered → 403; blocked user → 403; logout → token rejected (401) | `auth_sessions.revoked_at` set on logout. |

### E.3 Decisions the backend cannot make alone

These are **[UNVERIFIED] / open product decisions**. `docs/BUSINESS_RULES.md` §5.1 D1–D12 lists more, for billing.

1. Should students have logins in the pilot, and with which Google account? (B.6, C.4)
2. May a student hold two active enrollments in the same course (different groups)? (B.7)
3. Is revenue attributed to the student's home branch (today) or to the course's branch? (B.7, B.16, D.5)
4. Are expenses kept in the LMS now, or do they wait for the FMS? (C.3.9)
5. Can a payment target a specific monthly charge, or only a course? (B.8)
6. Should payment methods stay global, with the admin able to edit them? (A.2)
7. Do students keep course materials, now that lesson content is off? (B.14)
8. How far ahead should sessions be generated (proposed: 8 weeks)? (C.3.6)
9. Where do the Uzbek DB plan and the TZ live, and does either override §D naming? (§0.3)
