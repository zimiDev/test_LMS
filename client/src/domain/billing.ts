/**
 * Billing engine — the reference implementation of docs/BUSINESS_RULES.md §2–§4.
 *
 * Pure functions, no I/O. The mock API calls them on every read, so balances are
 * always derived from enrollments + payments + adjustments and can never be typed
 * in by hand. The FastAPI backend must port this module 1:1 (its tests live in
 * billing.test.ts and are the acceptance criteria).
 *
 * Every policy choice comes from `BillingSettings`; nothing money-related is
 * hard-coded here except arithmetic.
 */
import type {
  Adjustment, BalanceSummary, BillingSettings, BillingVersion, Discount, Enrollment, EnrollmentBilling, FreezePeriod, Money, Obligation, Payment,
} from "@/api/contracts";

import { tl } from "@/lib/i18n";
// ---- dates (local calendar dates as YYYY-MM-DD strings) ---------------------------
const pad = (n: number) => String(n).padStart(2, "0");
export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
export const addDaysIso = (iso: string, n: number) => { const d = parse(iso); d.setDate(d.getDate() + n); return toIso(d); };
export const daysInMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();
export const monthOf = (iso: string) => iso.slice(0, 7);
export const diffDays = (later: string, earlier: string) => Math.round((parse(later).getTime() - parse(earlier).getTime()) / 86400000);
/** Tashkent is UTC+5 all year (no daylight saving). Date-only comparisons use the Tashkent calendar date, whatever zone the device clock is in. */
const TASHKENT_OFFSET_MS = 5 * 3600_000;
const tashkent = (now: Date) => new Date(now.getTime() + TASHKENT_OFFSET_MS);
export const tashkentTodayIso = (now: Date = new Date()) => { const t = tashkent(now); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
export const tashkentNowHm = (now: Date = new Date()) => { const t = tashkent(now); return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`; };

/**
 * Where one unpaid month stands on `today` (§2.4). The single source for every
 * "Bugun to'lanadi / N kun kechikkan" text: dashboard, debts, student card, payment form.
 * - before the due date: upcoming (days until it; 1 = tomorrow)
 * - on the due date: today
 * - after the due date up to the deadline (dueDate + graceDays): grace — not overdue yet
 * - after the deadline: overdue, counted from the deadline
 */
export type DueState =
  | { kind: "upcoming"; days: number }
  | { kind: "today" }
  | { kind: "grace"; daysLeft: number; deadline: string }
  | { kind: "overdue"; days: number; deadline: string };
export function dueState(dueDate: string, graceDays: number, today: string): DueState {
  const deadline = addDaysIso(dueDate, Math.max(0, graceDays));
  if (today < dueDate) return { kind: "upcoming", days: diffDays(dueDate, today) };
  if (today === dueDate) return { kind: "today" };
  if (today <= deadline) return { kind: "grace", daysLeft: diffDays(deadline, today), deadline };
  return { kind: "overdue", days: diffDays(today, deadline), deadline };
}
/** Same day-of-month `k` months later; the 31st becomes the last day of shorter months. */
export function addMonthsClamped(anchorIso: string, k: number) {
  const a = parse(anchorIso);
  const total = a.getMonth() + k;
  const y = a.getFullYear() + Math.floor(total / 12);
  const m0 = ((total % 12) + 12) % 12;
  return toIso(new Date(y, m0, Math.min(a.getDate(), daysInMonth(y, m0))));
}
export const monthStart = (ym: string) => `${ym}-01`;
export const monthEnd = (ym: string) => { const [y, m] = ym.split("-").map(Number); return `${ym}-${pad(daysInMonth(y, m - 1))}`; };
export const nextMonth = (ym: string) => monthOf(addMonthsClamped(monthStart(ym), 1));
export const prevMonth = (ym: string) => monthOf(addMonthsClamped(monthStart(ym), -1));

// ---- amounts -------------------------------------------------------------------------
export const roundMoney = (v: number, to: number) => Math.max(0, Math.round(v / to) * to);

export function discountAmount(base: Money, d: Discount, roundTo: number): Money {
  if (d.kind === "percent") return Math.min(base, roundMoney((base * Math.min(100, Math.max(0, d.value))) / 100, roundTo));
  if (d.kind === "amount") return Math.min(base, Math.max(0, Math.round(d.value)));
  return 0;
}
export const NO_DISCOUNT: Discount = { kind: "none", value: 0, reason: "" };

/** Billing version in force for a period that starts on `periodStart`. */
export function versionAt(billing: EnrollmentBilling, periodStart: string): BillingVersion {
  const sorted = [...billing.versions].sort((a, b) => a.from.localeCompare(b.from));
  return [...sorted].reverse().find((v) => v.from <= periodStart) ?? sorted[0];
}
export const currentVersion = (billing: EnrollmentBilling, today: string) => versionAt(billing, today);
/** Net monthly price after discount, for display. */
export const netFee = (v: Pick<BillingVersion, "monthlyFee" | "discount">, roundTo = 1) => v.monthlyFee - discountAmount(v.monthlyFee, v.discount, roundTo);

const inFreeze = (date: string, freezes: FreezePeriod[]) => freezes.some((f) => f.from <= date && (f.to === null || date < f.to));

// ---- periods ---------------------------------------------------------------------------
export type Period = { start: string; end: string; due: string; fraction: number };

/**
 * Billing periods of an enrollment that start on or before `until`, plus — while
 * the enrollment is still running — the first one after it (shown as "upcoming").
 */
export function periodsFor(e: Pick<Enrollment, "startDate" | "endDate" | "status">, mode: EnrollmentBilling["mode"], s: BillingSettings, until: string): Period[] {
  const out: Period[] = [];
  const stopAfter = e.endDate ?? null;
  const running = e.status === "active" || e.status === "frozen";
  for (let k = 0; k < 240; k += 1) {
    let p: Period;
    if (mode === "enrollment") {
      const start = addMonthsClamped(e.startDate, k);
      p = { start, end: addDaysIso(addMonthsClamped(e.startDate, k + 1), -1), due: start, fraction: 1 };
    } else if (k === 0) {
      const start = e.startDate;
      const [y, m, d] = start.split("-").map(Number);
      const dim = daysInMonth(y, m - 1);
      const dueDay = `${monthOf(start)}-${pad(Math.min(s.calendarDueDay, dim))}`;
      const prorate = s.firstCalendarMonth === "prorated" && d > 1;
      p = { start, end: monthEnd(monthOf(start)), due: dueDay > start ? dueDay : start, fraction: prorate ? (dim - d + 1) / dim : 1 };
    } else {
      const ym = monthOf(addMonthsClamped(`${monthOf(e.startDate)}-01`, k));
      const [y, m] = ym.split("-").map(Number);
      p = { start: `${ym}-01`, end: monthEnd(ym), due: `${ym}-${pad(Math.min(s.calendarDueDay, daysInMonth(y, m - 1)))}`, fraction: 1 };
    }
    if (stopAfter && p.start > stopAfter) break;
    if (p.start > until) { if (running && !stopAfter) out.push(p); break; }
    out.push(p);
  }
  return out;
}

/** Unallocated obligations (paid amounts still zero) of one enrollment as of `asOf`. */
export function obligationsFor(e: Enrollment & { billing: EnrollmentBilling }, s: BillingSettings, asOf: string): Obligation[] {
  return periodsFor(e, e.billing.mode, s, asOf).map((p) => {
    const v = versionAt(e.billing, p.start);
    const frozen = s.freezePolicy === "skip" && inFreeze(p.start, e.freezes ?? []);
    const base = frozen ? 0 : p.fraction === 1 ? v.monthlyFee : roundMoney(v.monthlyFee * p.fraction, s.roundTo);
    const disc = frozen ? 0 : discountAmount(base, v.discount, s.roundTo);
    return {
      id: `OB-${e.id}-${p.start.replace(/-/g, "")}`, enrollmentId: e.id, studentId: e.studentId, branchId: e.branchId, courseId: e.courseId,
      month: monthOf(p.start), periodStart: p.start, periodEnd: p.end, dueDate: p.due, deadline: addDaysIso(p.due, s.graceDays),
      baseAmount: base, prorated: p.fraction !== 1, discountAmount: disc, adjustmentAmount: 0, amount: base - disc,
      paidAmount: 0, balance: base - disc, status: frozen ? "frozen" : "pending", overdueDays: 0, paidAt: null,
    };
  });
}

// ---- allocation & account ------------------------------------------------------------------
/** Money of one payment applied to one obligation (a split receipt has several). */
export type Allocation = { paymentId: string; obligationId: string; enrollmentId: string; month: string; amount: Money };
export type AccountResult = BalanceSummary & { obligations: Obligation[]; allocations: Allocation[] };

/**
 * Applies adjustments and allocates payments to obligations, then summarises.
 *
 * Allocation (docs/BUSINESS_RULES.md §3):
 *  1. Payments are processed by date. A payment for a specific course first closes
 *     that course's started months, oldest first; the rest — and every payment
 *     without a course — closes the oldest started month of any course.
 *  2. Money left after every started month is paid is an advance (credit); it is
 *     shown against upcoming months but is not counted as paid for them yet.
 *  3. A refund takes money from the advance; if a later correction removed that
 *     advance, it reopens the most recently paid months.
 */
export function computeAccount(drafts: Obligation[], payments: Payment[], adjustments: Adjustment[], s: BillingSettings, asOf: string): AccountResult {
  const adj = new Map<string, number>();
  adjustments.filter((a) => a.date <= asOf).forEach((a) => adj.set(a.obligationId, (adj.get(a.obligationId) ?? 0) + a.amount));
  const obs = drafts.map((o) => {
    const adjustmentAmount = Math.min(adj.get(o.id) ?? 0, o.baseAmount - o.discountAmount);
    const amount = o.baseAmount - o.discountAmount - adjustmentAmount;
    return { ...o, adjustmentAmount, amount, paidAmount: 0, balance: amount, paidAt: null as string | null };
  }).sort((a, b) => (a.dueDate + a.periodStart + a.enrollmentId).localeCompare(b.dueDate + b.periodStart + b.enrollmentId));

  const started = obs.filter((o) => o.periodStart <= asOf && o.status !== "frozen");
  const upcoming = obs.filter((o) => o.periodStart > asOf && o.status !== "frozen");
  const order: typeof obs = []; // allocation order, for LIFO reversal on refunds
  const allocations: Allocation[] = [];
  /** Unapplied money (the advance), kept per source payment so every applied amount can be traced to its receipt. */
  let pool: { paymentId: string; amount: number }[] = [];
  const poolTotal = () => pool.reduce((t, x) => t + x.amount, 0);
  const fill = (targets: typeof obs, sources: { paymentId: string; amount: number }[], date: string) => {
    for (const o of targets) {
      for (const src of sources) {
        if (o.balance <= 0) break;
        const take = Math.min(o.balance, src.amount);
        if (take <= 0) continue;
        o.paidAmount += take; o.balance -= take; src.amount -= take;
        if (o.balance === 0) o.paidAt = date;
        order.push(o);
        const last = allocations[allocations.length - 1];
        if (last && last.paymentId === src.paymentId && last.obligationId === o.id) last.amount += take;
        else allocations.push({ paymentId: src.paymentId, obligationId: o.id, enrollmentId: o.enrollmentId, month: o.month, amount: take });
      }
    }
    return sources.filter((x) => x.amount > 0);
  };
  const live = payments.filter((p) => p.status === "active" && p.date <= asOf).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  for (const p of live) {
    if (p.kind === "payment") {
      let money = [...pool, { paymentId: p.id, amount: p.amount }]; pool = [];
      if (p.enrollmentId) money = fill(started.filter((o) => o.enrollmentId === p.enrollmentId), money, p.date);
      pool = fill(started, money, p.date);
    } else {
      let need = p.amount;
      // A refund takes the newest advance first.
      for (let i = pool.length - 1; i >= 0 && need > 0; i -= 1) { const back = Math.min(pool[i].amount, need); pool[i].amount -= back; need -= back; }
      pool = pool.filter((x) => x.amount > 0);
      while (need > 0 && order.length) {
        const o = order[order.length - 1];
        const back = Math.min(o.paidAmount, need);
        o.paidAmount -= back; o.balance += back; o.paidAt = null; need -= back;
        // The reopened money no longer belongs to the obligation: take it off its newest allocations.
        let undo = back;
        for (let i = allocations.length - 1; i >= 0 && undo > 0; i -= 1) { const x = allocations[i]; if (x.obligationId !== o.id) continue; const t = Math.min(x.amount, undo); x.amount -= t; undo -= t; }
        if (o.paidAmount === 0) order.pop();
      }
    }
  }
  const credit = poolTotal();
  // Show the advance against upcoming months (display only).
  let advance = credit;
  for (const o of upcoming) { const take = Math.min(o.balance, advance); o.paidAmount += take; o.balance -= take; advance -= take; }

  for (const o of obs) {
    if (o.status === "frozen") continue;
    const isUpcoming = o.periodStart > asOf;
    const late = !isUpcoming && o.balance > 0 && asOf > o.deadline;
    o.overdueDays = late ? diffDays(asOf, o.deadline) : 0;
    o.status = o.balance === 0 ? "paid" : isUpcoming ? "upcoming" : late ? "overdue" : o.paidAmount > 0 ? "partial" : "pending";
  }

  const charged = started.reduce((t, o) => t + o.amount, 0);
  const paid = live.reduce((t, p) => t + (p.kind === "payment" ? p.amount : -p.amount), 0);
  const overdueObs = started.filter((o) => o.status === "overdue");
  const open = obs.filter((o) => o.balance > 0 && o.status !== "overdue" && o.status !== "frozen").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const oldestOpen = started.filter((o) => o.balance > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const next = open[0];
  const overdue = overdueObs.reduce((t, o) => t + o.balance, 0);
  const debt = started.reduce((t, o) => t + o.balance, 0);
  const firstLate = overdueObs.sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  const dueSoon = !!next && diffDays(next.dueDate, asOf) <= s.dueSoonDays && !(next.status === "upcoming" && credit >= next.amount);
  return {
    obligations: obs,
    allocations: allocations.filter((x) => x.amount > 0),
    charged, paid, debt, credit, overdue,
    overdueDays: firstLate ? diffDays(asOf, firstLate.deadline) : 0,
    overdueDueDate: firstLate?.dueDate ?? null,
    graceDays: s.graceDays,
    debtStartDate: firstLate ? addDaysIso(firstLate.deadline, 1) : null,
    oldestUnpaidMonth: oldestOpen?.month ?? null,
    nextDueDate: next?.dueDate ?? null,
    nextDeadline: next?.deadline ?? null,
    nextDueAmount: next?.balance ?? 0,
    status: overdue > 0 ? "overdue" : dueSoon || debt > 0 ? "due_soon" : credit > 0 ? "advance" : "clear",
  };
}

/** Convenience: whole account of one student from raw records. */
export function studentAccount(enrollments: (Enrollment & { billing: EnrollmentBilling })[], payments: Payment[], adjustments: Adjustment[], s: BillingSettings, asOf: string) {
  const drafts = enrollments.flatMap((e) => obligationsFor(e, s, asOf));
  return computeAccount(drafts, payments, adjustments, s, asOf);
}

/** Human description of the payment schedule, for registration and the student card. */
export function scheduleText(mode: EnrollmentBilling["mode"], startDate: string, s: BillingSettings) {
  if (mode === "enrollment") return tl("Har oyning {0}-sanasida (kursga yozilgan kun bo'yicha)", Number(startDate.slice(8, 10)));
  return tl("Har oyning {0}-sanasida (kalendar oy bo'yicha){1}", s.calendarDueDay, s.firstCalendarMonth === "prorated" ? tl("; birinchi oy qolgan kunlar uchun") : "");
}
