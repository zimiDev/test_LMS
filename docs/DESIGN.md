# Kingdom Education LMS — design

The UI implements the **Kingdom Education Design System** (tokens in `client/src/index.css`, components in `client/src/components/kit.tsx` and `components/ui/*`). Design-system reference: https://claude.ai/artifact/4xmqQXKJJDFTKmw5LrGrh4 · prototype canvas: https://claude.ai/artifact/CjT1XWSBMpcu4tUzNKDyze. Use Claude Design for new UI/UX concepts; implement them here with the kit below.

## Principles (v2.0 "extreme simplicity")

1. **Built around the job, not the database.** Every role lands on a screen that answers "what do I do now?" (admin: today's lessons, money taken today, who is late paying; teacher: today's lessons; student: next lesson, what to pay and when).
2. **One window per task.** Registration, payment intake, refunds and corrections each happen in one drawer or dialog, top to bottom, with numbered steps where there is more than one.
3. **Fewest steps for frequent work.** Payment: *Qarzdorlar → To'lov → "Qarz summasini qo'yish" → method → Saqlash* (4 clicks, receipt ready). The "To'lov" button also sits on every student row and in the student card.
4. **Computed, never typed.** Debts, deadlines, overdue days and statuses are always shown, never edited. Mistakes are fixed with explicit, recorded actions (Tuzatish, Bekor qilish, Kamaytirish, Qaytarish).
5. **Hide what is not yours.** Navigation, buttons, columns and tabs a role cannot use are not rendered (not just disabled). Managers and teachers never see a money word.
6. **No decorative dashboards.** At most 4–6 number tiles per screen; every tile links to the list behind it.
7. **Phone first for teachers and students:** bottom tabs + "Yana", 44 px touch targets (`pointer-coarse:`), attendance marked with one tap per student.

## Brand and tokens

| Token | Light | Use |
| --- | --- | --- |
| `--primary` | purple `#641C6C` (294 59% 27%) | primary buttons, active nav, links, headers of Excel sheets |
| `--gold` | `#E8B040` | marks only (active tab underline, "next lesson" border) — never body text on light backgrounds |
| `--destructive` / `--danger-soft` | red | debt, overdue, destructive actions |
| `--success` / `--success-soft` | green | paid, OK checks |
| `--warning` / `--warning-soft` | amber | due soon, partial, drafts |
| Font | Plus Jakarta Sans, 14/20 body, tabular numbers via `.num` | |
| Radius | 12 px cards (`--radius`), 6 px controls | |

Dark mode mirrors every token (`.dark`). Logo: `client/src/assets/kingdom-logo.png` (login, sidebar, receipts).

## Components (kit.tsx)

| Component | Use |
| --- | --- |
| `Page`, `PageHeader` (title, subtitle, actions, back link), `Panel`, `Toolbar` | page skeleton |
| `DataTable` | every list: sortable headers, client or server paging, row click, empty/error/loading states |
| `SearchInput`, `FilterSelect`, `Segmented` | filters; state kept in the URL (`useUrlState`) so reload/back keeps them |
| `Field` (labels, hints, errors; `group` for chip pickers), `MoneyInput` (thousand separators while typing) | forms |
| `Drawer` (records, long forms), `Modal` (one action), `ConfirmDialog` (optional required reason) | overlays |
| `Kpi`/`KpiRow`, `Stat` | number tiles |
| `StatusBadge` (enrollment, lesson, attendance), `MoneyBadge` (account, obligation, report), `Money` | status vocabulary |
| `features/finance/components.tsx`: `PaymentDialog`, `Receipt`, `AccountLine`, `StudentPicker`, `MethodPicker`, `DiscountEditor`, `VoidDialog`, `CorrectDialog`, `AdjustDialog`, `BillingDialog` | all money UI |

## Status vocabulary (one meaning everywhere)

Payment status of a month (`ObligationBadge`) — partial and overdue are independent facts and can show together:

| Badge | Tone | Meaning |
| --- | --- | --- |
| To'langan | green | month fully paid |
| Muddati kelmagan | grey | not due yet (also future months) |
| Bugun to'lanadi | amber | due date is today |
| Imtiyoz muddatida | amber | past the due date, inside the grace days (not late yet) |
| Qisman to'langan | amber | part paid, not late |
| Muddati o'tgan (+ "qisman" chip) | red | past the deadline; chip when part was paid |
| Muzlatilgan | grey | frozen, not charged |

Lateness is always written as words: **"12 kun kechikkan"**, "Bugun to'lanadi", "Imtiyoz: 2 kun qoldi", "Imtiyozning oxirgi kuni", "Ertaga", "3 kundan keyin" (`dueText(dueDate, graceDays)`, Tashkent date). Overdue days are counted after the grace days, so the grace is always written next to them: "11 kun kechikkan · muddat 19-noyabr + 3 kun imtiyoz" (`graceNote`).

Student account (`MoneyBadge kind="account"`): To'langan · To'lov kutilmoqda · Qarzdor · Avans. Monthly report document status (one badge beside month and branch, with one line of meaning — `reportStatusLabel`/`reportStatusMeaning`): Tayyorlanmagan · Qoralama · Tasdiqlangan · Arxivda · Eskirgan versiya. Reconciliation (*Moslik tekshiruvi*) is a separate block and never uses these words.

Phones (< 640 px): lists that carry an action use `DataTable mobile=` cards (name, group, status/amount, action; whole card opens the record, the action button does not); page filters fold under one *Filtrlar* button with a count; tab strips that would clip become a select.

## Workspace patterns (v2.1 operational redesign)

| Screen | Pattern |
| --- | --- |
| Administrator dashboard | Four large quick actions (filled = primary: *Yangi o'quvchi*, *To'lov qabul qilish*; outlined: *Dars jadvali*, *Qarzdorlar* with overdue count). One-line status strip of clickable counters. Today's lessons (status only, no attendance). Payment work list with tabs *Kechikkan / Bugun / Yaqin kunlarda*, each row with *To'lov*; names open the profile. Side column: schedule conflicts, new students, rooms free now. **No attendance anywhere for administrators (pilot).** |
| Teacher (pilot) | One screen, *Davomat*, opened on sign-in: *Bugungi darslar*, *Davomat kiritilmagan*, *Yaqinda saqlangan*. Lesson sheet: one header, *Hammasi keldi*, four marks per student, sticky *Saqlash*. Save failure keeps the marks and shows *Qayta saqlash*. No grades, topics, homework, materials, groups or results. |
| Registration | Drawer with lettered sections. **A** Ism, Familiya, Telefon only; the rest folded under *Qo'shimcha ma'lumotlar*. A phone that already exists shows the student and offers *Shu o'quvchini yangi kursga yozish*. **B** course buttons (with price) → compact searchable group table (teacher, days·time, room, free places) → one compact row per selected course: start date, monthly fee, computed first deadline, *+ Chegirma qo'shish*. **C** optional first payment. A *Saqlanadi:* summary sits above the single primary button. |
| Student profile | One page `/students/:id` — **every student name in the app links here** (lists, groups, search, payments, debts, dashboards, report rows). Header: name, ID, branch, phone + guardian phone, status; facts row: active courses & groups, *Jami qarz*, *Muddati o'tgan*, *Keyingi to'lov*. Buttons: *To'lov qabul qilish*, *Kurs qo'shish*, *Tahrirlash*; ⋯ per course: *Guruhni almashtirish*, *Muzlatish/Davom ettirish*, *Yakunlash*, then *Arxivlash*. Umumiy: one card per course (monthly fee, debt, status, next deadline, *To'lov* preselecting that course) and the last five payments. Tabs: Umumiy · To'lovlar · Kurslar tarixi · (Davomat — only with `attendance.read`) · Faoliyat. |
| Payment intake | Wide dialog. Order: **student** (preselected from a profile/row) → **1 course** (one active course is preselected; several → a card per course with its debt, plus *Barcha kurslar bo'yicha*) → **2 amount**: one *Summa* field plus *Qarz summasini qo'yish* (no presets; empty, 0 and negative refused inline) → **3 method** chips (Naqd pul, Plastik karta (Uzcard/Humo), Click, Payme, Bank o'tkazmasi) → preview with the per-course allocation and confirm button stating the amount. **No transaction number.** Date (today) and note folded under *Qo'shimcha*. After saving: receipt + remaining balance; the URL loses `?new=1`. Failure: inline message, inputs kept. Double clicks are harmless (request id). |
| Timetable form | *Har hafta* (default): group, weekday chips, start, end, teacher (defaults to the group's teacher, marked *Guruh ustozi*), room; no date. *Bir martalik*: the same with a required date. A slot picked on the calendar prefills weekday and start; changing the start keeps the length. Live conflict box names the booked lesson and offers *Bo'sh xonaga o'tkazish* / *Bo'sh ustoz* buttons. Editing a weekly lesson asks *Faqat shu dars* / *Shu va keyingi haftalar*. Under the calendar: *Xonalar bandligi*. |
| Monthly accounting | First section of Hisobotlar, calm and spacious: filter row (month, branch, one primary *Excel yuklab olish*; sticky under the header on phones, button full width) → month as a 28 px heading with the scope and status → four total cards (rounded-xl, label + large tabular number + small "so'm"; the whole card is a link with hover and focus ring) → director approval bar only while live/draft → one bordered list of folded sections (roll-forward, checks, 01–06 with row counts, versions). Detail view (`detail=`): back link, same filters, title + scope + the card's total, table whose *Jami* equals the card; rows open the student's payments tab. |
| Clickable surfaces | A tile/card/row that stands for records is one link to them (no separate "open" button). Inner links (student name) keep their own target; rows get hover, `focus-visible` ring and Enter/Space. Back restores filters (URL) and scroll position (`scrollMemory`). |
| Teacher profile | Read view first: contacts (tel/mailto), subjects, branch (multi-branch roles), groups, this week's lessons grouped by weekday ("Dushanba · 15:00–16:30 · group · room"). *Tahrirlash* opens the form (authorized roles only). No weekly load anywhere. |
| Attendance sheet | Saved (green "Davomat saqlangan.") vs not entered (dashed "Davomat hali kiritilmagan."); unmarked students show "belgilanmagan"; *Saqlash* disabled with "Yana N ta o'quvchini belgilang". |
| Reports | Section chips, period presets (*Shu oy*, *O'tgan oy*, *30 kun*, *Tanlash*), branch filter for network roles → cards, per-branch table (click = drill down), detail table with profile links, *Excel* with the same filters. Missing data source is stated, not shown as zeros. |
| Debts | Columns O'quvchi · Kurs · Qarz summasi · To'lov muddati · Kechikish · Oxirgi to'lov · Amal (*To'lov*, *Profil*). Filters *Muddati o'tgan / Bugun to'lanadi / Muddati yaqin / Barcha*. |
| Timetable & classrooms | One `TimeGrid` for both: proportional blocks, visible time axis, current-time line, drag to move with live conflict preview. Cards: time, group (course only when different), room, teacher; the whole card opens details. No "+" in cells: hovering a free period shows a ghost *+ 14:30 — dars qo'shish*; a click or tap on a free period adds there; keyboard: Tab to a day column, ↑/↓ = 30 min, ←/→ = day, Enter = add. Moving a weekly lesson opens *Darsni ko'chirish* with the scope choice and the conflict check. Phones show a day-by-day agenda; lesson details have *Vaqtni o'zgartirish*. The new lesson is prefilled with date, time and — in the classroom view or with a room filter — the room. Classroom page adds a room list with "Hozir bo'sh / Band … gacha" and clickable free periods per day. |

Interaction targets (measured by `scripts/ui-check.mjs` → *tasks*): find a student 2 · open payment from the list 1 · standard payment 3 (+1 course pick when several) · teacher attendance after sign-in 3 · classroom availability 1 · monthly Excel 2. Every page is checked at 360, 768 and 1440 px for page-wide horizontal overflow.

## Uzbek (Latin) terminology

Use these words, nothing else, for the same thing:

| Concept | Word |
| --- | --- |
| payment / take a payment | to'lov / to'lov qabul qilish |
| debt / debtor | qarz / qarzdor |
| overdue | muddati o'tgan (… kun kechikdi) |
| deadline / due date | muddat / to'lov sanasi |
| advance, overpayment | avans, ortiqcha to'lov |
| refund | qaytarish |
| receipt | kvitansiya (chek) |
| discount | chegirma |
| monthly fee | oylik to'lov / oylik narx |
| enrollment | yozilish (kursga yozish) |
| freeze / resume / stop | muzlatish / davom ettirish / to'xtatish |
| correction / void | tuzatish / bekor qilish |
| monthly report | oylik hisobot (buxgalteriya) |
| approve / archive | tasdiqlash / arxivlash |
| schedule | dars jadvali |
| attendance | davomat (keldi, kechikdi, kelmadi, sababli) |

Formatting: never use `Intl` for dates (browsers print "M12 2, Wed" for Uzbek). Use `client/src/lib/format.ts`, which follows the interface language: `12.11.2026`; `2-dekabr, chorshanba` / `2 декабря, среда`; `Noyabr 2026` / `Ноябрь 2026`; `1 250 000 so'm` / `1 250 000 сум` (space thousands, comma decimals); `1 soat 30 daqiqa` / `1 ч 30 мин`.

Languages: Uzbek (default) and Russian, switched with *O'zbekcha / Русский* on the login page and in the header (compact *UZ / RU*). Russian status words: Присутствовал / Опоздал / Отсутствовал / Уважительная; Оплачено / Частично / Просрочено / Ожидается; Запланирован / Проведён / Отменён. Russian labels are longer: let titles wrap (`break-words`), let hints use `line-clamp-2`, and keep segmented tabs scrollable — the Russian ui-check run reports clipped labels. `scripts/ui-check.mjs` fails screens that show English or broken dates.

## Accessibility

Labels bound to every control (`Field`), `aria-invalid` + `role="alert"` errors, keyboard-reachable row actions (`RowLink`), radio groups for attendance and payment methods, focus rings on all interactive elements, reduced-motion respected, contrast ≥ 4.5:1 for text (gold is never text on light grounds).

## Print

Receipts print alone (`.print-area`, `@media print` in `index.css`): logo, branch, receipt number, student and ID, course, method and reference, amount, remaining debt, administrator, transaction ID, two signature lines.
