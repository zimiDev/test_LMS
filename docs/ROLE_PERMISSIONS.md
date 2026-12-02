# Roles and permissions

Source of truth: `client/src/app/permissions.ts`. The mock API (`client/src/mock/server.ts`) enforces the same matrix and scoping; **the backend must enforce it too** — frontend checks are a UI convenience, not security.

## The five roles

| Role | Demo login | Data scope | In one sentence |
| --- | --- | --- | --- |
| Direktor (`director`) | `director.demo` | All branches | Sees and configures everything: money, academics, reports, settings, users, roles. |
| Menejer (`manager`) | `manager.demo` | All branches, **no money** | Watches operations: students, teachers, groups, schedule, attendance and its reports; combined or per-branch. Read-only. |
| Administrator (`admin`) | `admin.demo` (Chilonzor), `admin2.demo` (Yunusobod), `admin3.demo` (Samarqand) | Own branch | Registers students, enrolls, runs the timetable, takes payments, follows debts, operational and financial reports. **No attendance in the pilot.** |
| Ustoz (`teacher`) | `teacher.demo`, `teacher2.demo` | Own lessons | **Pilot: attendance only** — today's lessons and lessons missing attendance. |
| O'quvchi (`student`) | `student.demo` | Self | Own courses, timetable, attendance, payment history, debt and deadlines. |

All demo passwords: `demo1234`.

## Permission matrix (defaults)

✓ = granted by default · 🔒 = can never be granted (business rule) · ⏸ = switched off for the pilot (`PILOT_REVOKED` in `permissions.ts`; stored grants are kept but ignored) · — = not granted, director may grant

| Permission | Director | Manager | Admin | Teacher | Student |
| --- | :-: | :-: | :-: | :-: | :-: |
| `students.read` O'quvchilarni ko'rish | ✓ | ✓ | ✓ | — | — |
| `students.write` Ro'yxatga olish, tahrirlash | ✓ | — | ✓ | — | — |
| `enrollments.write` Kursga yozish, ko'chirish, muzlatish | ✓ | — | ✓ | — | — |
| `courses.write` Kurslar va narxlar | ✓ | — | — | — | — |
| `groups.write` Guruhlar | ✓ | — | ✓ | — | — |
| `teachers.write` Ustozlar | ✓ | — | ✓ | — | — |
| `rooms.write` Xonalar | ✓ | — | ✓ | — | — |
| `lessons.write` Darslarni ko'chirish/bekor qilish | ✓ | — | ✓ | — | — |
| `lessons.content` Mavzu, uy vazifasi | — | — | ⏸ | ⏸ | — |
| `attendance.write` Davomat kiritish | — | — | ⏸ | ✓ | — |
| `attendance.read` Davomat ko'rsatkichlari, jurnali, hisobotlari | ✓ | ✓ | ⏸ | — | — |
| `grades.write` Baho | — | — | — | ⏸ | — |
| `academic.read` Jadval, guruhlar | ✓ | ✓ | ✓ | — | — |
| `reports.branch` Filial operatsion hisobotlari | ✓ | — | ✓ | — | — |
| `reports.network` Barcha filiallar o'quv hisobotlari | ✓ | ✓ | — | — | — |
| `reports.teacher` O'z guruhlari natijalari | — | — | — | ⏸ | — |
| `reports.self` Shaxsiy kabinet (incl. own payments) | — | — | — | — | ✓ |
| `finance.read` To'lov, qarz, summalarni ko'rish | ✓ | 🔒 | ✓ | 🔒 | — |
| `payments.write` To'lov qabul qilish | ✓ | 🔒 | ✓ | 🔒 | — |
| `payments.correct` Tuzatish, bekor qilish, qaytarish, chegirma | ✓ | 🔒 | ✓ | 🔒 | — |
| `paymentMethods.manage` To'lov usullari | ✓ | 🔒 | ✓ | 🔒 | — |
| `billing.manage` To'lov qoidalari | ✓ | 🔒 | — | 🔒 | — |
| `accounting.export` Oylik hisobot: yaratish, yuklab olish | ✓ | 🔒 | — | 🔒 | — |
| `accounting.approve` Tasdiqlash, arxiv, tuzatish versiyasi | ✓ | 🔒 | — | 🔒 | — |
| `users.manage` Xodimlar va kirish | ✓ (🔒 kept) | — | — | — | — |
| `roles.manage` Rollar va huquqlar | ✓ (🔒 kept) | — | — | — | — |
| `branches.manage` Filiallar, ish vaqti, bayramlar | ✓ | — | — | — | — |
| `settings.manage` Umumiy sozlamalar | ✓ | — | — | — | — |
| `audit.read` O'zgarishlar jurnali | ✓ | — | — | — | — |

## Hard rules (cannot be changed in the Roles screen)

1. **Managers and teachers never get money.** `PUT /roles/manager` or `/roles/teacher` with any finance permission → 422. Even if stored, the server ignores finance permissions for these roles (`can()` filters them) and `session.permissions` omits them.
2. **Response redaction.** For any caller without `finance.read` (except a student reading their own data), the API removes the keys `monthlyFee`, `priceHistory`, `billing`, `account`, `finance` from every response. Finance endpoints (`/payments`, `/debts`, `/finance/*`, `/accounting/*`, `/students/{id}/account`, `/billing-settings`, `/payment-methods`) return 403.
3. The director always keeps `users.manage` and `roles.manage` (422 otherwise), so the matrix can always be repaired.
4. Administrators are pinned to `user.branchId`: any `branchId` query that differs is ignored; writes to another branch's records → 403.
5. Teachers see only groups where `group.teacherId = user.personId`, their lessons and those groups' students; grades only on their own lessons.
6. Students see only their own record (`user.personId`), including `/me/account`.
7. **Pilot restrictions** (`PILOT_REVOKED`, applied by `effectivePermissions` in the session and on every request): no grading or lesson content for anyone; administrators have no attendance (write or read); teachers have no results page. Roles without `attendance.read` (except teacher/student on their own data) get `attendanceRate*` as `null` and `missingAttendance`/`atRisk` as `[]`; lesson sheets → 403. Existing attendance and grade records are kept untouched.

Tests: `workflows.test.ts` → "managers and teachers never see money", "branch and role scoping". Browser: `scripts/ui-check.mjs` → manager navigation, blocked URLs and on-screen text check.

## Navigation per role

| Director | Manager | Administrator | Teacher | Student |
| --- | --- | --- | --- | --- |
| Bosh sahifa | Bosh sahifa | Bosh sahifa | Davomat (start page) | Bosh sahifa |
| **Moliya:** To'lovlar, Qarzdorlar, Oylik hisobot | O'quvchilar | **Kundalik ish:** O'quvchilar, To'lovlar, Qarzdorlar, Dars jadvali | | Jadval |
| **O'quv jarayoni:** O'quvchilar, Guruhlar, Dars jadvali, Ustozlar, Hisobotlar | Guruhlar | **Boshqaruv:** Guruhlar, Yozilishlar, Ustozlar, Xonalar, Hisobotlar, Sozlamalar | | To'lovlar |
| Sozlamalar | Dars jadvali, Ustozlar, Kurslar, Hisobotlar | | | Davomat, Kurslarim |

Students get a bottom tab bar on phones (first four items + "Yana" for the rest and the profile). Teachers have a single screen, so no tab bar. Items a user cannot open are hidden; a direct URL shows "Bu sahifa sizning rolingiz uchun emas".
