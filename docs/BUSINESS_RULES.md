# Kingdom Education LMS — Business rules

Reference implementation: `client/src/domain/billing.ts` (money), `client/src/mock/server.ts` (everything else), `client/src/mock/accounting.ts` (monthly workbook).
Executable acceptance criteria: `client/src/domain/billing.test.ts`, `client/src/mock/workflows.test.ts` (`npm test`). The FastAPI backend must pass the same cases.

Money is an **integer number of so'm**. Dates are branch-local calendar dates (`YYYY-MM-DD`, Asia/Tashkent).

---

## 1. Registration and enrollments

0. **Course prices** (v2.7): only roles with `finance.read` set or change a course price (director; administrators have `courses.write` locked). A manager may create a course without a price; enrolling into a course that has no price is refused (422) until the director sets one.

1. One form registers a student: personal data, branch, any number of courses (each = one group), and an optional first payment.
2. The server generates, in one all-or-nothing transaction:
   - student ID `KE-<number>`,
   - one **enrollment** per group (`e-<number>`), which is also the group membership and gives timetable access,
   - the enrollment's **billing configuration** (own start date, monthly fee, discount, billing mode),
   - the payment obligations (computed — see §2),
   - the first payment and its receipt, if given,
   - a student login with a temporary password.
3. The monthly fee defaults to the course's current price; the administrator may change it per enrollment (recorded as "Maxsus narx").
4. A discount needs a reason. Percent 1–100, or a fixed amount ≤ fee.
5. A phone number already used by an active student blocks registration unless the user confirms it is a different person.
6. A full group cannot take more students; a closed group none.
7. An enrollment cannot start in a month whose accounting report is approved (§6.4).
8. **Statuses:** `active` → `frozen` ↔ `active` → `terminated`; `completed` when the group closes. Freeze and termination need a reason; every change is kept in the enrollment history.
9. **Transfer within a course** moves the enrollment to another group of the same course. Billing, attendance and grades are unchanged.
10. **Transfer to another course** ends the old enrollment the day before the transfer date and creates a new one (with the new course's price, the old discount carried over unless changed). `transferredFrom` links them. Debt or advance stays on the student.
11. **Price change for a running enrollment** = a new billing *version* effective from a date. Months starting before that date keep their price.
12. A **course price change** applies only to enrollments created afterwards; every change is kept in `priceHistory`.

## 2. Monthly payment obligations (computed, never stored, never typed in)

An obligation is one month's charge of one enrollment. It is recomputed on every read from the enrollment, its billing versions and freezes, and the billing settings.

### 2.1 Billing modes (per enrollment)

| Mode | Periods | Due date |
| --- | --- | --- |
| `enrollment` ("yozilgan kun bo'yicha") | start date + k months, same day of month (31st → last day of shorter months) | period start |
| `calendar` ("kalendar oy bo'yicha") | first: start date → month end; then whole calendar months | first: the later of start date and this month's due day; then the configured due day (1–28) |

### 2.2 Amount of a period

`amount = baseAmount − discountAmount − adjustmentAmount`

- `baseAmount` = fee of the billing version in force at the period start. Calendar mode, first month starting after the 1st: full fee or `fee × remainingDays / daysInMonth`, per setting `firstCalendarMonth`, rounded to `roundTo`.
- `discountAmount` = percent of base (rounded to `roundTo`) or the fixed amount, never more than base.
- `adjustmentAmount` = sum of recorded adjustments (§4.4) dated on or before the as-of date.

### 2.3 Which periods exist

- Every period that starts on or before today, plus — while the enrollment runs — the next one, shown as **upcoming** (not counted as debt).
- Periods starting after the enrollment's end date do not exist.
- A period that starts while the enrollment is frozen: amount 0, status `frozen` (setting `freezePolicy = skip`) or charged normally (`charge`).

### 2.4 Deadline and overdue

- `deadline = dueDate + graceDays`.
- A started period with an unpaid balance is **overdue** when today > deadline. `overdueDays = today − deadline`.
- Student **debt start date** = the day after the deadline of the oldest overdue period.
- **"Today" is the Tashkent date** (UTC+5, no DST) for every due/overdue calculation, on the screen and in the API (`tashkentTodayIso` in `domain/billing.ts`) — never the device clock.
- **Wording** (one shared helper, `dueState` → `dueText`/`graceNote` in `features/finance/components.tsx`), with due date D and grace g:
  before D → "N kundan keyin" / "Ertaga"; on D → "Bugun to'lanadi"; D+1 … D+g → "Imtiyoz: N kun qoldi" (last day: "Imtiyozning oxirgi kuni"); after D+g → "N kun kechikkan".
  Wherever a number of overdue days is shown, the grace is spelled out next to it ("muddat 19-noyabr + 3 kun imtiyoz"), so 19 Nov → 3 Dec reads "11 kun kechikkan", not 14.
- The payment form separates the **overdue balance** (with its due date and days late) from the **next payment** (the next unpaid period that is not overdue, its own date and amount).

### 2.5 Statuses

| Obligation | Meaning |
| --- | --- |
| `paid` | balance 0 |
| `partial` | something paid, not overdue |
| `pending` | nothing paid, not overdue |
| `overdue` | past deadline with a balance |
| `upcoming` | starts in the future (may be covered by an advance) |
| `frozen` | not charged because of a freeze |

| Student account | Rule |
| --- | --- |
| `overdue` (Qarzdor) | any overdue balance |
| `due_soon` (To'lov kutilmoqda) | open balance, or next due date within `dueSoonDays` |
| `advance` (Avans) | money paid beyond all started periods |
| `clear` (To'langan) | none of the above |

## 3. Payments and allocation

1. A payment: amount (integer > 0), date (≤ today, not in a locked month), method (active), course (preselected when the student has one active course; with several, the administrator picks one or chooses "Barcha kurslar bo'yicha" = rule 2.2), optional note. **No transaction/cheque number is asked for any method** (pilot decision 2026-12-02); `reference` stays an optional API field and older payments keep theirs. Receipt `KV-<year>-<6 digits>` and transaction `TX-<6 digits>` are generated; the administrator who recorded it is stored.
2. **Allocation**, processed by payment date:
   1. a payment marked for a course first closes that course's started months, oldest first;
   2. the rest — and every payment without a course — closes the oldest started month of any course (ties: due date, period start, enrollment);
   3. what remains is an **advance** (credit). It is shown against upcoming months but counted as paid only once they start.
3. Balances are always `charged − paid`; there is **no endpoint that sets a balance** (`PATCH /debts` → 405). Corrections happen only through recorded transactions (§4).
4. Partial payments and advance payments are normal payments.
5. **Form** (`PaymentDialog`): Student → Course → Amount → Method → Save. One *Summa* field plus one *Qarz summasini qo'yish* button (the open debt of the selected course, or of all courses); no presets. Empty, 0 and negative amounts are refused ("-1" is kept as -1 and rejected, never turned into 1). Methods: Naqd pul, Plastik karta (Uzcard/Humo), Click, Payme, Bank o'tkazmasi. Date (default today) and note are folded under *Qo'shimcha*. When spreading over several courses the preview shows each allocation. After saving: receipt and remaining balance; history and debts refresh; `?new=1` is removed, so a reload keeps the payment and does not reopen the form.
6. **Allocation records.** The billing engine records every allocation `{ paymentId, obligationId, enrollmentId, month, amount }`; refunds take the newest money first. Each course keeps its own balance.
7. Who accepts payments: **only the branch administrator** (v2.5). Director and manager see payments, receipts, balances and debts of every branch read-only; the director still refunds, voids and corrects.

## 4. Corrections (every one is a new record; nothing is deleted)

1. **Void** a payment: status `voided`, reason, who and when. It stops counting immediately.
2. **Correct** a payment: the original is voided and a replacement is created with `correctionOf` → original, `correctedBy` ← replacement. All-or-nothing.
3. **Refund**: kind `refund`, needs a reason, only up to the current advance. To refund money that paid for a month (e.g. after termination), first reduce that month with an adjustment, which turns it into an advance.
4. **Adjustment** of one month (write-off, goodwill): amount ≤ that month's current amount, reason required, only for months that have started.
5. Who: `payments.correct` — **director only** (v2.4). Administrators and managers cannot void, correct, refund, adjust or change an individual price.

## 5. Billing settings (Sozlamalar → To'lov qoidalari)

| Setting | Default | Allowed |
| --- | --- | --- |
| `defaultMode` | `enrollment` | `enrollment`, `calendar` |
| `calendarDueDay` | 5 | 1–28 |
| `graceDays` | 3 | 0–31 |
| `firstCalendarMonth` | `prorated` | `prorated`, `full` |
| `freezePolicy` | `skip` | `skip`, `charge` |
| `dueSoonDays` | 5 | 0–31 |
| `roundTo` | 1000 | 1, 100, 1000 |

Changing a setting recomputes every open balance. Approved monthly reports are snapshots and do not change.

### 5.1 Decisions the business still has to confirm

These are **not** resolved by Kingdom Education yet. Each is either a configurable setting with a provisional default, or a provisional rule written here so it is visible — please confirm or correct:

| # | Question | Provisional rule in the frontend | Where to change |
| --- | --- | --- | --- |
| D1 | Default billing mode for new enrollments | `enrollment` | Settings |
| D2 | Calendar mode due day, grace days | 5th, 3 days | Settings |
| D3 | First calendar month: full or prorated | prorated | Settings |
| D4 | Is a frozen month charged? | not charged if it *starts* during the freeze; a month already started is charged in full | Settings (`freezePolicy`); partial-month freeze credit is not implemented |
| D5 | Termination mid-month: refund unused days? | the started month is charged in full; refund only via adjustment + refund | §4.3–4.4 |
| D6 | Transfer to another course mid-month | old month charged in full, new course starts a new period on the transfer date | §1.10 |
| D7 | Course price change for existing students | does not apply | §1.12 |
| D8 | Payment without a course: which debt first | oldest due month first | §3.2 |
| D9 | Maximum discount without director approval | no limit, reason required | — |
| D10 | Refund method and cash-desk approval | administrator with `payments.correct`, up to the advance | §4.3 |
| D11 | Back-dated payments | allowed in any unlocked month | §3.1 |
| D12 | Who approves the monthly report | director (`accounting.approve`) | Roles |

## 6. Monthly accounting report

1. **Where.** Hisobotlar → *Oylik hisobot* (first section, `/reports?section=accounting`): month, branch (not for administrators) and one primary action *Excel yuklab olish*; the month and scope as a heading; four totals — *Hisoblangan*, *Tushum* (received − refunds), *Xarajatlar* ("Manba yo'q"), *Oy yakunidagi qarz*. Each total opens the records behind it (`&detail=charges|payments|expenses|debts`, same month and branch; the list's sum equals the card). The director's prepare/approve bar shows only while the month is live or a draft. Roll-forward, checks and the six worksheets are folded. Until the director prepares a report the figures are **live** (`live`, "Tayyorlanmagan").
   Loading: totals first (`summary=1`), a worksheet's rows when it is opened, the whole workbook only on export.
2. **Generation.** On the 1st of each month at 00:05 (backend scheduler) a **draft** for the previous month is generated automatically; the mock simulates it. The director can prepare/refresh a draft for any month up to the current one, for all branches or one.
3. **Workbook v2 — one per month and scope, 6 sheets:**
   - 01 Oylik xulosa — per branch: opening, charges, discounts, adjustments, received, refunds, expenses, closing, debt, advances.
   - 02 Hisoblanganlar — student ID, name, branch, course, group, billing month, due date, price, discount, net.
   - 03 To'lovlar — payment date, receipt, branch, student, course/allocation, billing month, amount, receipt total, method, staff. A receipt split over courses has one row per allocation; the receipt total is on the first row only, so it is counted once. Money kept as an advance is its own row.
   - 04 Qarz va avanslar — per student × course: opening, charges, paid this month, closing, days overdue; the advance on the student's first row.
   - 05 Chegirma va tuzatish — discounts, adjustments, refunds, voided and corrected payments, with the linked receipt and staff.
   - 06 Xarajatlar — **no source in the LMS**: the sheet stays empty with a note; nothing is invented. The summary shows expenses as "manba yo'q".
   The payment date is separate from the billing month; opening and closing balances are computed (closing = opening + charged − adjustments − received + refunds).
4. **Scope** applies to every sheet: the director picks all branches or one; the administrator only their own branch (`branchId` is pinned). The manager has no access (v2.7).
5. **Checks** (all must pass to approve): 03 receipts = 01 received − refunds; 03 allocations = receipts (each receipt once); 02 net = 01 charged; 02 discounts = 01 discounts; 04 closing = 01 debt; 04 advances = 01 advances; the roll-forward; every payment has receipt, method and staff.
6. **Approval** (`accounting.approve`, director only): only finished months, only when checks pass; locks the month (409 on payments, voids, corrections, enrolment starts or price versions dated in it).
7. **Correction version**: opened from the latest approved/archived version with a reason; the month unlocks while the draft exists; approving supersedes the previous version. All versions are kept. Approved reports can be archived.
8. Teachers, students and the manager (v2.7) never see the report.
9. **Document status vs. checks** (v2.7). The status is one word beside the month and branch — *Tayyorlanmagan* (live), *Qoralama*, *Tasdiqlangan*, *Arxivda*, *Eskirgan versiya* — with one line on what it means. Reconciliation (*Moslik tekshiruvi*) is shown separately and never reads as approval. The workbook carries the same status on every sheet (row 3, "HUJJAT HOLATI: …"), in the file properties and in the draft file name (`-qoralama`, `-tayyorlanmagan`). Missing expenses are text, not 0: "Manba yo'q" in the summary cell and a line under the checks. The success message appears only after the download has been started.

## 7. Schedule, holidays and working hours

1. Each branch has working days and hours. Lessons and groups outside them are refused (422). **The same days drive the screens** (v2.7, `openWeekdays` in `features/timetable/schedule.ts`): the week view shows the open days of the branch in scope (all branches: the union), the day view steps over closed days, and the weekday pickers (recurring lesson, new group) disable closed days. A lesson that already exists on a closed day stays visible — its day is shown and marked *Dam olish* — so it can be moved or cancelled.
2. Adding a holiday cancels that day's scheduled lessons (reason `Bayram: <name>`); removing it restores those lessons when no conflict exists. New groups skip holidays and closed days.
3. Teacher, room (except online rooms) and group double-booking is a conflict (409) unless explicitly forced from the timetable. The form names the colliding lesson (date, time, group).
4. **Recurring weekly schedule** (`PUT /groups/{id}/schedule`): group, weekdays, start, end, room; the group's own teacher. No dates: it applies from tomorrow — future lessons of the group without attendance are removed and 12 weeks are regenerated. A single date is chosen only for a one-off lesson.
5. **Timetable lessons** come in two kinds. *Har hafta* (weekly recurring: weekday, start, end, group, teacher, room; no date) creates a series (`seriesId`) from the next occurrence for 12 weeks. *Bir martalik* (one-time) requires a calendar date and has no series.
6. **Editing or moving a weekly lesson** asks *Faqat shu dars* (only this one) or *Shu va keyingi haftalar* (this and the later lessons of the series). Earlier lessons and any lesson that already has attendance are never changed; the changed part becomes its own series.
7. **Holidays inside a moved series** do not block the move: the lesson that lands on a holiday is moved and cancelled with reason `Bayram: <name>` (only that date is closed); the other weeks move. The move dialog has no holiday banner; the result message says how many dates fell on a holiday. Real conflicts are still reported with date, time and the booked resource.
8. Before saving, the form shows what is booked (room, teacher or group, with date and the other lesson) and offers free rooms or teachers for that time; saving with a conflict is only possible through the explicit *Baribir ko'chirish* override when moving.

## 8. Attendance and grades

1. Teachers can edit from the lesson date up to `attendanceEditDays` days later; after that it is read-only for them. The **director can always correct** a held lesson (audited as `attendance.correct`). Never for future or cancelled lessons.
2. Teachers mark attendance on their own lessons; managers read it; administrators neither mark nor see it. Marks: Keldi, Kechikdi, Kelmadi, Sababli, with an optional note.
2a. **Unsubmitted vs saved.** Opening a roster creates nothing: an unsaved lesson returns every student with `mark: null` and `saved: false` and the screen says "Davomat hali kiritilmagan". *Hammasi keldi* fills the marks; saving is enabled only when every student is marked (the server also refuses incomplete sheets, 422).
3. **Learning materials are removed** (v2.6) from every role, menu, search and the student portal; old links redirect (student → Kurslarim, others → landing page). Stored records are kept.
3a. **Pilot:** grading, topics and homework are hidden. Grades 1…`gradeScale` stay in the data model; existing grades and homework are preserved and not changed by attendance saves.
4. A failed save keeps the teacher's marks on screen; saving again is safe (the sheet is replaced as a whole).

## 8.1 Reports (Hisobotlar)

Sections: students & enrollments · courses & groups · schedule & completed lessons · attendance (director, manager) · payments, debts, expenses (finance roles). One period (default: this month) and one branch filter drive the cards, the table and the Excel file (which repeats period and branch at the top). Network roles see a per-branch table and drill into a branch. **Expenses have no data source yet** — the section says so instead of showing zeros.

## 9. History and audit

Every write is logged (`/audit`): who, when, what, details. Payments, enrollments, reports and price changes are never deleted — they are voided, superseded or versioned.
