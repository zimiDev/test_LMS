# Kingdom Education — API contracts (LMS frontend ↔ centralized FastAPI backend)

The LMS frontend is complete and runs against an in-browser mock (`client/src/mock`). The centralized backend must implement the endpoints below with the **same paths, JSON shapes and status codes**; then set `VITE_API_BASE_URL` and the frontend works unchanged.

| Artifact | Purpose |
| --- | --- |
| `docs/openapi.yaml` | OpenAPI 3.1 description of every endpoint (generate FastAPI stubs / Pydantic models from it) |
| `client/src/api/contracts.ts` | TypeScript types — the source of truth for JSON shapes |
| `client/src/api/endpoints.ts` | One function per endpoint, as the UI calls them |
| `client/src/api/client.ts` | The interchangeable adapter: mock when `VITE_API_BASE_URL` is empty, `fetch` otherwise |
| `client/src/domain/billing.ts` | Reference billing engine — port 1:1 (tests: `billing.test.ts`) |
| `client/src/mock/server.ts`, `mock/accounting.ts` | Reference behaviour: validation, scoping, locking, workbook |

**Language.** Every request carries `Accept-Language: uz` (default) or `ru`. Human-readable texts the server produces — error `message`s, report section titles and card labels, accounting sheet titles and column labels, conflict labels — must be in that language; codes, IDs, statuses and stored data (names, titles, topics) are returned unchanged. The mock does the same from the interface language.
| `client/src/mock/workflows.test.ts` | Executable contract tests — port them to the backend suite |
| `docs/BUSINESS_RULES.md`, `docs/ROLE_PERMISSIONS.md` | Rules and authorization the server must enforce |

## Conventions

| Item | Rule |
| --- | --- |
| Base path | `{VITE_API_BASE_URL}/api/v1` |
| Auth | `Authorization: Bearer <token>` on every call except `POST /auth/login` |
| Format | JSON, UTF-8 |
| Money | integer so'm (`Money`), never float or string |
| Dates | `YYYY-MM-DD` (branch-local, Asia/Tashkent); times `HH:MM`; timestamps ISO-8601 UTC; months `YYYY-MM` |
| Weekdays | ISO numbers, 1 = Monday … 7 = Sunday |
| Errors | non-2xx with `{ "message": "<Uzbek, user-facing>" }` — the UI shows it as is |
| Status codes | `401` session invalid (UI signs out) · `403` not allowed · `404` not found · `405` method not allowed (e.g. writing a computed balance) · `409` conflict (duplicate, full group, schedule clash, **locked month**) · `422` validation |
| Paging | `?page=1&pageSize=25` → `{ items, total, page, pageSize }` (students, payments, debts, audit) |
| Filters | empty or `all` query values mean "no filter" (the client omits them) |
| Redaction | for callers without `finance.read` (except a student's own data) remove keys `monthlyFee`, `priceHistory`, `billing`, `account`, `finance` from every response |
| Default names | names the system itself created — the default payment methods (`Naqd pul`, `Plastik karta (Uzcard/Humo)`, `Bank o'tkazmasi`) and rooms named `NNN-xona` — are returned in the caller's language (`Наличные`, `Кабинет 101`) in `name`, `roomName`, `methodName`, `method`. A write that sends such a translated default back stores the Uzbek default. Names users typed are returned as stored. (v2.7) |
| Dates of "today" | due/overdue maths use the Asia/Tashkent date, not the server or device clock |

## Session and search
| Method | Path | Body / query | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ username, password }` | `Session { token, user, permissions }` (finance permissions never listed for manager/teacher) |
| GET | `/auth/me` | — | `Session` |
| POST | `/auth/password` | `{ currentPassword, newPassword }` (≥ 8) | `{ ok: true }` |
| GET | `/search` | `q` (≥ 2) | `SearchHit[]` (students, groups, teachers in scope) |

## Reference data and self-service settings
| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/branches` | any | `Branch { id, code, name, address, active, workingHours { start, end, days[] } }` |
| POST, PATCH | `/branches`, `/branches/{id}` | `branches.manage` | `code` 2–5 letters, unique (`409`); hours validated |
| GET | `/holidays` | any | `Holiday[]` |
| POST | `/holidays` | `branches.manage` | `{ date, name, branchId|null }` → `{ holiday, lessonsCancelled }`; cancels that day's scheduled lessons |
| DELETE | `/holidays/{id}` | `branches.manage` | → `{ lessonsRestored }` |
| GET / POST, PATCH | `/rooms?branchId=` / `/rooms`, `/rooms/{id}` | scoped / `rooms.write` | online rooms never clash |
| GET | `/courses?branchId=` | any | `CourseRow[]` incl. `monthlyFee`, `priceHistory` (FINANCE) |
| POST, PATCH | `/courses`, `/courses/{id}` | `courses.write` | POST requires `monthlyFee`; a changed fee appends `priceHistory` and does not touch existing enrollments |
| GET, POST | `/courses/{id}/materials` | — | **Removed (v2.6)**: 404. Stored material records are kept untouched. |
| GET / POST, PATCH | `/teachers`, `/teachers/{id}` | `academic.read` / `teachers.write` | |
| GET, PUT | `/settings` | read: any · write: `settings.manage` | `SystemSettings` |
| GET, PUT | `/billing-settings` | read: `finance.read` · write: `billing.manage` | `BillingSettings` (BUSINESS_RULES §5) |
| GET | `/payment-methods` | `finance.read` | `PaymentMethod[]` |
| POST, PATCH | `/payment-methods`, `/payment-methods/{id}` | `paymentMethods.manage` | at least one must stay active |
| GET, POST, PATCH | `/users`, `/users/{id}`, `POST /users/{id}/reset-password` | `users.manage` | admin/teacher/student need `branchId` |
| GET / PUT | `/roles` / `/roles/{role}` | `roles.manage` | `422` for finance on manager/teacher, or removing director's `users.manage`/`roles.manage` |
| GET | `/audit?q=&entity=&page=&pageSize=` | `audit.read` | every write appends an entry |

## Students, registration, enrollments
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/students?q=&groupId=` (… `q` also matches phone digits typed without spaces or +998)&courseId=&filter=new\|risk\|frozen\|debtors&sort=name\|registered\|attendance\|debt&branchId=&page=&pageSize=` | `Paged<StudentRow>`; `account: BalanceSummary` for finance roles |
| GET | `/students/{id}` | `StudentRow` |
| POST | `/students` | **Registration** — `RegisterInput { …person, branchId?, enrollments: [{ groupId, startDate, monthlyFee?, discount?, mode? }], firstPayment?: { amount, methodId, date, enrollmentIndex|null }, applicationId?, allowDuplicate? }` → `{ student, enrollments, payment|null, account, login }`. All-or-nothing. `409` duplicate phone / full group / locked month, `422` validation, `403` first payment without `payments.write`. |
| PATCH | `/students/{id}` | profile fields and `status: active\|archived` (any `account`/`balance` key is ignored). Archiving with an active/frozen enrollment → `422`. |
| GET | `/students/{id}/progress` | `StudentProgress`; `attendance[]` rows are `AttendanceHistoryRow` with a stable `id` = `lessonId:studentId` (the history table opens a record by it) |
| GET | `/students/{id}/account` | `StudentAccount` — `finance.read` in scope, or the student themself |
| GET | `/enrollments?studentId=&groupId=&status=&branchId=` | `EnrollmentRow[]` |
| POST | `/enrollments` | `{ studentId, groupId, startDate, monthlyFee?, discount?, mode? }` |
| POST | `/enrollments/{id}/transfer` | `{ groupId, date, monthlyFee?, discount? }` — same course: moves the enrollment; other course: ends it on `date − 1`, returns the new enrollment (`transferredFrom`) |
| POST | `/enrollments/{id}/status` | `{ status: frozen\|active\|terminated, reason }`; maintains `freezes[]` |
| PATCH | `/enrollments/{id}/billing` | `payments.correct` — `{ from, monthlyFee, discount, reason }` adds a billing version |
| GET, POST | `/applications`, `/applications/{id}/reject` | waiting list |

## Money (FINANCE — all require `finance.read` unless stated)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/payments?q=&from=&to=&methodId=&kind=payment\|refund&status=active\|voided&studentId=&branchId=&page=&pageSize=` | `Paged<PaymentRow> & { sum, count }` (sum of active, refunds negative) |
| GET | `/payments/{id}` | `PaymentRow` (receipt data) |
| POST | `/payments` | `payments.write` (refund: `payments.correct`) — `{ studentId, amount, methodId, date, enrollmentId|null, note?, kind?, requestId? }` → `{ payment, account }`. **Idempotent by `requestId`**: a repeated request returns the first payment (`repeated: true`) and never creates a second one. `422` amount/method/future date/refund > advance/refund without reason; `409` locked month |
| POST | `/payments/{id}/void` | `payments.correct` — `{ reason }` |
| POST | `/payments/{id}/correct` | `payments.correct` — `{ reason, amount?, methodId?, date?, reference?, note?, enrollmentId? }` → replacement `PaymentRow` |
| POST | `/adjustments` | `payments.correct` — `{ studentId, obligationId, amount, reason }` → `Adjustment` |
| GET | `/debts?q=&filter=overdue\|today\|due_soon&minDays=&sort=days\|amount\|name&branchId=&page=&pageSize=` | `Paged<DebtRow> & { totalDebt, totalOverdue }`. Each row: balance summary + `courses` (unpaid), `oldestDueDate`, `lastPaymentDate`, `lastPaymentAmount`, `partial`, `dueToday`. Any non-GET → `405` |
| GET | `/finance/summary?month=&branchId=` | `FinanceSummary` |
| GET | `/me/account` | student only → `StudentAccount` |

## Monthly accounting
| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/accounting/monthly?month=&branchId=` | `accounting.export` or `.approve` | `AccountingMonthly { report, prepared, versions }`: the approved/archived snapshot, else the open draft, else a live build (`status: "live"`, `version: 0`). Administrators always get their own branch |
| GET | `/accounting/monthly?month=&branchId=&summary=1` | same | as above, but every sheet has `rows: []` and `rowCount` — the screen's fast first load |
| GET | `/accounting/monthly/{code}?month=&branchId=` | same | one `ReportSheet` with rows (opened on demand). Rows with a student carry `studentId` (not an Excel column) |
| GET | `/accounting/reports?month=` | same | `MonthlyReportSummary[]` newest first (admins: own branch) |
| GET | `/accounting/reports/{id}` | same | `MonthlyReport` with `sheets[]` (each may carry a `note`), `checks[]`, `totals` |
| POST | `/accounting/reports` | `accounting.approve` | `{ month, branchId? }` → creates v1 draft or refreshes the open draft; `409` if the month is approved |
| POST | `/accounting/reports/{id}/approve` | `accounting.approve` | rebuilds the draft, then: finished month, all checks OK → locks the month |
| POST | `/accounting/reports/{id}/archive` | `accounting.approve` | approved → archived |
| POST | `/accounting/reports/{id}/correct` | `accounting.approve` | `{ reason }` → new draft version, month unlocked until approved |

`ReportSheet { code, name, title, note?, columns: [{ key, label, type: text\|id\|money\|date\|datetime\|int\|pct }], rows, totalKeys }`. Six sheets (01…06, see BUSINESS_RULES §6). `totals { opening, charged, discounts, adjustments, received, refunds, net, expenses: null, closing, debt, credit, transactions, receipts }` — `expenses` is `null` because the LMS has no expense source. The browser renders `.xlsx` (`client/src/lib/accountingExcel.ts`); the backend may also serve `GET /accounting/reports/{id}.xlsx`.

### Scheduler (backend job, not in the frontend)

| Job | When | Does |
| --- | --- | --- |
| `month_end_report` | 00:05 Asia/Tashkent on the 1st | `buildMonthlyReport(prevMonth, branch=None)` → store as `draft`, `automatic=true`; idempotent per month (record the run) |
| `overdue_snapshot` (recommended) | daily 00:10 | store debt totals per branch for trend reports (balances are always recomputed; this is only history) |

Persistence requirements: reports are immutable snapshots once approved (store the generated sheets as JSON and/or the .xlsx in object storage with a checksum); versions are append-only; `month_locks(month, branch_id, report_id)` is derived from the latest approved version; all money writes check the lock inside the same DB transaction.

## Groups, lessons, attendance
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/groups?courseId=&teacherId=&status=&branchId=&q=` | `GroupRow[]` (teachers: own) |
| GET | `/groups/{id}`, `/groups/{id}/journal` | roster (with `account` for finance roles), journal grid |
| POST | `/groups/check`, `/groups` | conflicts; create generates 12 weeks of lessons skipping holidays and closed days; `422` outside working hours |
| PATCH | `/groups/{id}`, POST `/groups/{id}/close` | |
| PUT | `/groups/{id}/schedule` | `groups.write` or `lessons.write` — recurring weekly pattern `{ days, startTime, endTime, roomId, ignoreConflicts? }`, group teacher, no dates. Replaces lessons from tomorrow without attendance, regenerates 12 weeks → `{ group, lessonsCreated, lessonsRemoved }`; `409` with `Conflict[]` naming the colliding lesson (`date, start, end, label`) |
| GET | `/lessons?from=&to=&groupId=&teacherId=&status=&branchId=` | `LessonRow[]` |
| POST | `/lessons` | one-time lesson: `{ groupId, date (required), start, end, roomId, teacherId? }` → `Lesson` with `seriesId: null`. `422` outside working hours, on a holiday or without a date; `409` with `details: Conflict[]` unless `ignoreConflicts` |
| POST | `/lessons/series` | `lessons.write` — weekly recurring: `{ groupId, weekdays[1..7], start, end, teacherId, roomId, ignoreConflicts? }`, no dates. One series per weekday from its next occurrence, 12 weeks, skipping holidays and closed days → `{ seriesIds, lessonsCreated }`; `409` with `details: Conflict[]` |
| POST | `/lessons/plan` | dry run for the form: `{ groupId?, lessonId?, scope?, date? \| weekdays?, start, end, roomId?, teacherId? }` → `PlanCheck { conflicts, lessons, freeRooms[], freeTeachers[] }` (free rooms/teachers only when the room/teacher is booked) |
| PATCH | `/lessons/{id}` | `{ date?, start?, end?, roomId?, teacherId?, scope?: "one" \| "following", ignoreConflicts? }` → `Lesson & { changed, holidays }`. A moved lesson that lands on a holiday is cancelled (reason `Bayram: …`) instead of blocking; `holidays` counts them. `following` changes this lesson and the later lessons of its `seriesId` that have no attendance (a date change shifts them by the same days) and gives them a new `seriesId`; earlier lessons and lessons with attendance are never touched. `422`/`409` as above |
| POST | `/lessons/{id}/cancel`, `/lessons/{id}/restore`, `/lessons/check` | |
| GET, PUT | `/lessons/{id}/sheet` | GET: own lesson (teacher) or `attendance.read` → `LessonSheet { lesson, records: SheetRecord[] (mark null until saved), editable, saved, editableUntil }`; GET never creates records. PUT: `attendance.write` — teacher on own lesson until lesson date + `attendanceEditDays`, director any held lesson; every roster student must be marked (422). Pilot: grades, topic and homework in the body are ignored (no `grades.write`/`lessons.content`); existing values are kept |
| GET | `/attendance/journal?from=&to=&branchId=&groupId=` | `attendance.read` (director, manager; v2.7) — read-only journal: `AttendanceJournal { from, to, rows: AttendanceJournalRow[], totals { lessons, taken, missing, notStarted, absent } }`. One row per non-cancelled lesson: date, time, group, course, branch, teacher, room, students, `status` `taken` | `missing` (started, no attendance) | `not_started`, `absent` (null unless taken), `late`. Defaults to today; range at most 62 days (`422`). No money. |

## Dashboards and reports
| Method | Path | Permission | Shape |
| --- | --- | --- | --- |
| GET | `/dashboards/admin?branchId=` | `reports.branch` or `reports.network` | `AdminDashboard`: today's and upcoming lessons, conflicts, missing attendance, free rooms, `newStudents`, `atRisk` (attendance < 75 % in 30 days); for finance roles `finance { receivedToday, overdue[], dueToday[], upcoming[] (DebtRow, 6 each), counts }` `freeRoomsNow[].freeUntil` is the next lesson start `HH:MM`, or `null` = free until the end of the day (v2.7). |
| GET | `/reports/admin?days=&branchId=` | `reports.branch` or `.network` | `AdminReport` |
| GET | `/reports/branch?branchId=&months=` | `reports.network` (any) / `reports.branch` (own) | `BranchReport` |
| GET | `/reports/network?months=` | `reports.network` | `NetworkReport` |
| GET | `/reports/section?section=&from=&to=&branchId=` | `reports.branch`/`.network` + section rule (attendance → `attendance.read`; payments, debts, expenses → `finance.read`) | `SectionReport`: cards, columns, rows (with `studentId`/`groupId` for links), per-branch breakdown for network roles; `expenses` → `missingSource` (no expense records exist yet); `422` from > to |
| GET | `/reports/teacher` | `reports.teacher` | `TeacherReport` |

Metric definitions: attendance = (present + late) / (all marks except excused); retention (90 days) = active / (active + terminated in 90 days); room utilization = scheduled hours / (6 × 12 h); occupancy = active enrollments / capacity.

## Integration with the other Kingdom Education platforms

The LMS does not call FMS, HRM or the Executive Dashboard directly; all of them read the **same centralized backend**. Contracts they rely on:

| Consumer | Reads | Notes |
| --- | --- | --- |
| FMS (finance) | `/payments`, `/debts`, `/finance/summary`, `/accounting/reports/*`, `/students/{id}/account`, `/payment-methods`, `/billing-settings` | The LMS is the cashier front-end; FMS owns ledgers, expenses, payroll and bank reconciliation. A future FMS may become the writer of `/payments` — the LMS needs no change if the endpoint keeps its shape. |
| HRM | `/teachers`, `/users`, `/reports/branch` (teacher load, on-time attendance) | HRM owns contracts, salaries, leave. |
| Executive Dashboard | `/reports/network`, `/finance/summary`, `/accounting/reports` (approved only) | Read-only service account with `reports.network` + `finance.read`. |

Recommended for the backend: outbox events `payment.created`, `payment.voided`, `report.approved`, `enrollment.changed` for these consumers.
