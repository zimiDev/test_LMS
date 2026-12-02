# Roles and permissions (v2.5, 2026-12-02)

Source of truth: `client/src/app/permissions.ts`. The mock API (`client/src/mock/server.ts`) enforces the same matrix and scoping on every request. **The backend must enforce it too.** Today the rules are enforced only at the in-browser mock boundary; frontend checks are a convenience, not security.

## The five roles

| Role | Demo login | Data scope | In one sentence |
| --- | --- | --- | --- |
| Direktor (`director`) | `director.demo` | All branches | Courses and prices, branches and holidays, staff, roles, attendance (and its correction), audit. **Views** payments, receipts, debts and the timetable of every branch (timetable read-only with branch/teacher/group filters). Corrects, cancels and refunds payments but **does not accept new payments** and does not create, edit, move or cancel lessons or groups. Prepares, refreshes, approves and exports the monthly accounting report. |
| Menejer (`manager`) | `manager.demo` | All branches | Runs operations: teachers, courses (create, set prices), groups, rooms, timetables, students, enrolments. **Reads** payments, receipts, balances and debts but never changes money. Attendance is read-only. Views and exports reports and the monthly workbook; cannot prepare/approve it or manage roles. |
| Administrator (`admin`) | `admin.demo` (Chilonzor), `admin2.demo` (Yunusobod), `admin3.demo` (Samarqand) | Own branch | Registers students, edits profiles and start dates, second course, transfer, freeze/end; branch groups, rooms and timetable; accepts full and partial payments; branch debts and the branch monthly workbook. No attendance, corrections/refunds, price editing or organisation settings. |
| Ustoz (`teacher`) | `teacher.demo`, `teacher2.demo` | Own groups and lessons | Davomat only: weekly timetable, groups, rosters, attendance history, group summaries; marks Keldi/Kechikdi/Kelmadi/Sababli and saves. |
| O'quvchi (`student`) | `student.demo` | Self | Read-only: next lesson, timetable, courses (group, teacher, weekly schedule), attendance, payments, receipts, per-course balances and due dates. |

All demo passwords: `demo1234`. Landing page: Bosh sahifa (`/dashboard`) for everyone except the teacher (`/attendance`).

## Permission matrix (defaults)

✓ = granted by default · 🔒 = can never be granted to this role (`ROLE_LOCKED`) · ⏸ = switched off for the pilot (`PILOT_REVOKED`) · — = not granted, the director may grant

| Permission | Director | Manager | Admin | Teacher | Student |
| --- | :-: | :-: | :-: | :-: | :-: |
| `students.read` | ✓ | ✓ | ✓ | — | — |
| `students.write` Ro'yxatga olish, tahrirlash | ✓ | ✓ | ✓ | 🔒 | — |
| `enrollments.write` Kursga yozish, ko'chirish, muzlatish | ✓ | ✓ | ✓ | 🔒 | — |
| `courses.write` Kurslar va narxlar | ✓ | ✓ | 🔒 | 🔒 | — |
| `groups.write` / `lessons.write` Guruhlar, dars jadvali | 🔒 | ✓ | ✓ (own branch) | 🔒 | — |
| `teachers.write` / `rooms.write` | ✓ | ✓ | ✓ | 🔒 | — |
| `academic.read` Jadval, guruhlar | ✓ | ✓ | ✓ | — | — |
| `attendance.write` Davomat kiritish / tuzatish | ✓ | 🔒 | 🔒 | ✓ | — |
| `attendance.read` Davomat ko'rsatkichlari va hisobotlari | ✓ | ✓ | 🔒 | — | — |
| `reports.branch` / `reports.network` | ✓ / ✓ | — / ✓ | ✓ / 🔒 | — | — |
| `finance.read` To'lov, qarz, kvitansiya, balanslarni ko'rish | ✓ | ✓ | ✓ | 🔒 | — |
| `payments.write` To'lov qabul qilish | 🔒 | 🔒 | ✓ (own branch) | 🔒 | — |
| `payments.correct` Tuzatish, bekor qilish, qaytarish, chegirma, individual narx | ✓ | 🔒 | 🔒 | 🔒 | — |
| `paymentMethods.manage` / `billing.manage` | ✓ | 🔒 | 🔒 | 🔒 | — |
| `accounting.export` Oylik hisobotni ko'rish va Excel | ✓ | ✓ | ✓ (own branch) | 🔒 | — |
| `accounting.approve` Tayyorlash, yangilash, tasdiqlash, arxiv | ✓ | 🔒 | 🔒 | 🔒 | — |
| `users.manage` / `roles.manage` | ✓ (always kept) | 🔒 | 🔒 | 🔒 | — |
| `branches.manage` / `settings.manage` | ✓ | 🔒 | 🔒 | 🔒 | — |
| `audit.read` | ✓ | — | 🔒 | 🔒 | — |
| `grades.write` / `lessons.content` | ⏸ | ⏸ | ⏸ | ⏸ | — |
| `reports.self` Shaxsiy kabinet | — | — | — | — | ✓ |

## Hard rules

1. **Locked grants.** `PUT /roles/{role}` with a permission in `ROLE_LOCKED[role]` → 422 ("Bu huquqni ushbu rolga berib bo'lmaydi"). Stored grants are filtered again by `effectivePermissions` in the session and on every request, so old data cannot reopen them. The Roles screen shows them as locked.
2. **Only the branch administrator accepts new payments** (v2.5): `POST /payments` (kind payment) and a registration `firstPayment` → 403 for director and manager. The director keeps refunds (`payments.correct`), voids and corrections.
2a. **Timetable writes**: manager (all branches) and administrator (own branch). Director → 403 on `POST/PATCH /lessons*`, cancel/restore, `POST /groups`, `PUT /groups/{id}/schedule`, group edits. Holidays stay with the director (`branches.manage`).
2b. **Money is read-only for the manager.** Every money write (`POST /payments` incl. refunds, `/payments/{id}/void|correct`, `/adjustments`, `PATCH /enrollments/{id}/billing`, `/accounting/reports*` writes, `/billing-settings`, `/payment-methods`) → 403. The UI shows no action button at all.
3. **Teachers never see money.** For callers without `finance.read` (except a student reading their own data) the API strips `monthlyFee`, `priceHistory`, `billing`, `account`, `finance` and returns 403 on finance endpoints.
4. **Branch scope.** Administrators are pinned to `user.branchId`: list filters for another branch are ignored, another branch's record → 403, search never returns it, and the monthly workbook is always their own branch.
5. **Attendance.** Teachers see only their own groups and lessons. They can edit a held lesson until `lesson.date + attendanceEditDays`; after that it is read-only. The director can always correct (audited as `attendance.correct`). Opening a roster creates no records (`mark: null`, `saved: false`); saving needs every student marked.
6. Students see only their own record (`user.personId`).
7. The director always keeps `users.manage` and `roles.manage`.

## Unauthorized pages

Navigation (desktop sidebar, phone drawer, student tab bar) shows only what the role may open. An unauthorized URL, or another branch's record (API 403), **redirects silently** to the landing page. There is no access-denied screen and no flash of content. Signing in always opens the new role's landing page, never the previous user's URL. A permitted action that is incomplete is shown disabled; an unauthorized action is not rendered.

Tests: `client/src/mock/workflows.test.ts` ("managers read money but never change it", "roles v2.4: branch isolation…", attendance window). Browser: `scripts/ui-check.mjs` workflows `manager:`, `admin2 (Yunusobod)`, `teacher:`, `student:`; the screen pass flags any money action text on manager screens.

## Navigation per role

| Director | Manager | Administrator | Teacher | Student |
| --- | --- | --- | --- | --- |
| Bosh sahifa | Bosh sahifa | Bosh sahifa | Davomat (start page; tabs: Darslar, Jadval, Guruhlarim, Tarix) | Bosh sahifa |
| **Moliya:** To'lovlar, Qarzdorlar (read) | O'quvchilar, To'lovlar, Qarzdorlar | O'quvchilar, To'lovlar, Qarzdorlar, Dars jadvali, Guruhlar, Hisobotlar | | Jadval |
| **O'quv jarayoni:** O'quvchilar, Guruhlar, Dars jadvali, Ustozlar, Hisobotlar | Guruhlar, Dars jadvali, Ustozlar, Kurslar, Xonalar, Hisobotlar | **Boshqaruv:** Xonalar, Ustozlar | | To'lovlar, Davomat, Kurslarim |
| Sozlamalar | | | | |

There is no Yozilishlar page: enrolment actions live in the student profile (`/students/:id`) and rosters under Guruhlar; `/enrollments` redirects to the student list. The monthly accounting report is the first section of Hisobotlar (`/reports?section=accounting`); `/accounting` redirects there.
