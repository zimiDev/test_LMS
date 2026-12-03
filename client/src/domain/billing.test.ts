/**
 * Billing engine acceptance tests (docs/BUSINESS_RULES.md §2–§4).
 * The backend port must pass the same cases.
 */
import { describe, expect, it } from "vitest";
import type { Adjustment, BillingSettings, Enrollment, EnrollmentBilling, Payment } from "@/api/contracts";
import { addMonthsClamped, computeAccount, dueState, obligationsFor, periodsFor, studentAccount, tashkentNowHm, tashkentTodayIso } from "./billing";

const S: BillingSettings = { defaultMode: "enrollment", calendarDueDay: 5, graceDays: 3, firstCalendarMonth: "prorated", freezePolicy: "skip", dueSoonDays: 5, roundTo: 1000 };
type E = Enrollment & { billing: EnrollmentBilling };
const enr = (over: Partial<E> = {}, fee = 300_000, mode: EnrollmentBilling["mode"] = "enrollment"): E => ({
  id: "e1", studentId: "s1", groupId: "g1", courseId: "c1", branchId: "b1", status: "active", startDate: "2026-09-10", endDate: null, history: [], freezes: [], transferredFrom: null,
  billing: { mode, versions: [{ from: over.startDate ?? "2026-09-10", monthlyFee: fee, discount: { kind: "none", value: 0, reason: "" }, setBy: "t", reason: "" }] }, ...over,
});
let n = 0;
const pay = (amount: number, date: string, over: Partial<Payment> = {}): Payment => ({
  id: `TX-${++n}`, receiptNo: `KV-${n}`, kind: "payment", studentId: "s1", branchId: "b1", enrollmentId: null, amount, date, methodId: "pm-cash", reference: "", note: "",
  createdAt: `${date}T10:00:${String(n).padStart(2, "0")}.000Z`, createdBy: "u", createdByName: "Admin", status: "active", voidReason: "", voidedAt: null, voidedByName: "", correctionOf: null, correctedBy: null, ...over,
});

describe("periods", () => {
  it("clamps the anchor day in short months and keeps the original anchor", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsClamped("2026-01-31", 2)).toBe("2026-03-31");
    const p = periodsFor({ startDate: "2026-01-31", endDate: null, status: "active" }, "enrollment", S, "2026-04-15");
    expect(p.map((x) => x.start)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(p[0].end).toBe("2026-02-27");
  });
  it("adds exactly one upcoming period while the enrollment is running", () => {
    const p = periodsFor({ startDate: "2026-09-10", endDate: null, status: "active" }, "enrollment", S, "2026-11-20");
    expect(p.map((x) => x.start)).toEqual(["2026-09-10", "2026-10-10", "2026-11-10", "2026-12-10"]);
  });
  it("stops after the end date and adds no upcoming period once terminated", () => {
    const p = periodsFor({ startDate: "2026-09-10", endDate: "2026-10-20", status: "terminated" }, "enrollment", S, "2026-12-31");
    expect(p.map((x) => x.start)).toEqual(["2026-09-10", "2026-10-10"]);
  });
  it("calendar mode: prorates the first month and uses the configured due day", () => {
    const obs = obligationsFor(enr({ startDate: "2026-11-16" }, 300_000, "calendar"), S, "2026-12-10");
    expect(obs[0]).toMatchObject({ periodStart: "2026-11-16", periodEnd: "2026-11-30", baseAmount: 150_000, prorated: true, dueDate: "2026-11-16", deadline: "2026-11-19" });
    expect(obs[1]).toMatchObject({ periodStart: "2026-12-01", baseAmount: 300_000, dueDate: "2026-12-05", deadline: "2026-12-08" });
  });
  it("calendar mode: first due date is the due day when it is still ahead in the month", () => {
    expect(obligationsFor(enr({ startDate: "2026-11-03" }, 300_000, "calendar"), S, "2026-11-10")[0].dueDate).toBe("2026-11-05");
  });
  it("calendar mode: charges a full first month when configured", () => {
    expect(obligationsFor(enr({ startDate: "2026-11-16" }, 300_000, "calendar"), { ...S, firstCalendarMonth: "full" }, "2026-11-20")[0].baseAmount).toBe(300_000);
  });
});

describe("discounts, freezes and price changes", () => {
  it("applies percent and fixed discounts and rounds", () => {
    const pct = enr(); pct.billing.versions[0].discount = { kind: "percent", value: 15, reason: "x" };
    expect(obligationsFor(pct, S, "2026-09-10")[0]).toMatchObject({ baseAmount: 300_000, discountAmount: 45_000, amount: 255_000 });
    const fixed = enr(); fixed.billing.versions[0].discount = { kind: "amount", value: 50_000, reason: "x" };
    expect(obligationsFor(fixed, S, "2026-09-10")[0].amount).toBe(250_000);
  });
  it("skips months that start during a freeze (skip policy) and charges them under the charge policy", () => {
    const e = enr({ status: "frozen", freezes: [{ from: "2026-10-01", to: "2026-11-01", reason: "kasal" }] });
    const skip = obligationsFor(e, S, "2026-11-20");
    expect(skip.find((o) => o.periodStart === "2026-10-10")).toMatchObject({ status: "frozen", amount: 0 });
    expect(skip.find((o) => o.periodStart === "2026-11-10")!.amount).toBe(300_000);
    expect(obligationsFor(e, { ...S, freezePolicy: "charge" }, "2026-11-20").find((o) => o.periodStart === "2026-10-10")!.amount).toBe(300_000);
  });
  it("uses the billing version in force at each period start", () => {
    const e = enr();
    e.billing.versions.push({ from: "2026-11-01", monthlyFee: 360_000, discount: { kind: "none", value: 0, reason: "" }, setBy: "t", reason: "narx" });
    expect(obligationsFor(e, S, "2026-11-20").map((o) => o.amount)).toEqual([300_000, 300_000, 360_000, 360_000]);
  });
});

describe("allocation, debts and overdue", () => {
  const e = enr();
  it("closes the oldest month first and reports partial payments", () => {
    const a = studentAccount([e], [pay(450_000, "2026-09-10")], [], S, "2026-10-11");
    expect(a.obligations.map((o) => [o.status, o.paidAmount])).toEqual([["paid", 300_000], ["partial", 150_000], ["upcoming", 0]]);
    expect(a).toMatchObject({ charged: 600_000, paid: 450_000, debt: 150_000, credit: 0, overdue: 0, status: "due_soon" });
  });
  it("counts overdue only after the grace period and reports days and debt start", () => {
    const onDeadline = studentAccount([e], [], [], S, "2026-09-13");
    expect(onDeadline.overdue).toBe(0);
    const late = studentAccount([e], [], [], S, "2026-09-20");
    expect(late).toMatchObject({ overdue: 300_000, overdueDays: 7, debtStartDate: "2026-09-14", oldestUnpaidMonth: "2026-09", status: "overdue" });
  });
  it("keeps an advance as credit, shows it against the upcoming month, and never makes debt negative", () => {
    const a = studentAccount([e], [pay(700_000, "2026-09-10")], [], S, "2026-10-15");
    expect(a).toMatchObject({ debt: 0, credit: 100_000, status: "advance" });
    expect(a.obligations.find((o) => o.periodStart === "2026-11-10")).toMatchObject({ paidAmount: 100_000, status: "upcoming" });
  });
  it("sends a course-specific payment to that course first", () => {
    const e2 = enr({ id: "e2", courseId: "c2", startDate: "2026-09-01" }, 200_000);
    const a = studentAccount([e, e2], [pay(300_000, "2026-09-12", { enrollmentId: "e1" })], [], S, "2026-09-20");
    expect(a.obligations.find((o) => o.enrollmentId === "e1" && o.periodStart === "2026-09-10")!.status).toBe("paid");
    expect(a.obligations.find((o) => o.enrollmentId === "e2" && o.periodStart === "2026-09-01")!.status).toBe("overdue");
  });
  it("takes refunds from the advance, then reopens the newest paid month", () => {
    const refunded = studentAccount([e], [pay(400_000, "2026-09-10"), pay(100_000, "2026-09-15", { kind: "refund" })], [], S, "2026-09-20");
    expect(refunded).toMatchObject({ paid: 300_000, credit: 0, debt: 0 });
    const reopened = studentAccount([e], [pay(300_000, "2026-09-10"), pay(100_000, "2026-09-15", { kind: "refund" })], [], S, "2026-09-20");
    expect(reopened.obligations[0]).toMatchObject({ paidAmount: 200_000, status: "overdue" });
  });
  it("ignores voided payments and payments after the as-of date", () => {
    const a = studentAccount([e], [pay(300_000, "2026-09-10", { status: "voided" }), pay(300_000, "2026-10-01")], [], S, "2026-09-20");
    expect(a.paid).toBe(0);
  });
  it("applies adjustments as recorded reductions without editing the obligation", () => {
    const adj: Adjustment = { id: "A1", obligationId: "OB-e1-20260910", enrollmentId: "e1", studentId: "s1", branchId: "b1", amount: 50_000, reason: "kasal", date: "2026-09-12", createdAt: "", createdByName: "" };
    const a = studentAccount([e], [], [adj], S, "2026-09-20");
    expect(a.obligations[0]).toMatchObject({ baseAmount: 300_000, adjustmentAmount: 50_000, amount: 250_000 });
    expect(computeAccount(obligationsFor(e, S, "2026-09-11"), [], [adj], S, "2026-09-11").obligations[0].adjustmentAmount).toBe(0);
  });
  it("supports multiple enrollments with independent start dates and fees", () => {
    const e2 = enr({ id: "e2", courseId: "c2", startDate: "2026-09-25" }, 250_000);
    const a = studentAccount([e, e2], [], [], S, "2026-10-01");
    expect(a.charged).toBe(550_000);
    expect(a.obligations.filter((o) => o.enrollmentId === "e2")[0]).toMatchObject({ dueDate: "2026-09-25", amount: 250_000 });
  });
});

describe("overdue-date boundaries (one shared calculation, §2.4)", () => {
  it("reported case: due 19 Nov, 3 grace days, on 3 Dec = 11 days overdue (14 calendar days − 3 grace)", () => {
    expect(dueState("2026-11-19", 3, "2026-12-03")).toEqual({ kind: "overdue", days: 11, deadline: "2026-11-22" });
    const e = enr({ startDate: "2026-11-19" });
    const a = studentAccount([e], [], [], S, "2026-12-03");
    expect(a).toMatchObject({ overdueDays: 11, overdueDueDate: "2026-11-19", graceDays: 3, overdue: 300_000, status: "overdue" });
    expect(a.obligations[0]).toMatchObject({ dueDate: "2026-11-19", deadline: "2026-11-22", overdueDays: 11, status: "overdue" });
  });
  it("walks every boundary: before, due date, grace days, deadline, first overdue day", () => {
    expect(dueState("2026-11-19", 3, "2026-11-17")).toEqual({ kind: "upcoming", days: 2 });
    expect(dueState("2026-11-19", 3, "2026-11-18")).toEqual({ kind: "upcoming", days: 1 });
    expect(dueState("2026-11-19", 3, "2026-11-19")).toEqual({ kind: "today" });
    expect(dueState("2026-11-19", 3, "2026-11-20")).toEqual({ kind: "grace", daysLeft: 2, deadline: "2026-11-22" });
    expect(dueState("2026-11-19", 3, "2026-11-22")).toEqual({ kind: "grace", daysLeft: 0, deadline: "2026-11-22" });
    expect(dueState("2026-11-19", 3, "2026-11-23")).toEqual({ kind: "overdue", days: 1, deadline: "2026-11-22" });
  });
  it("with no grace days the day after the due date is overdue", () => {
    expect(dueState("2026-11-19", 0, "2026-11-19")).toEqual({ kind: "today" });
    expect(dueState("2026-11-19", 0, "2026-11-20")).toEqual({ kind: "overdue", days: 1, deadline: "2026-11-19" });
  });
  it("crosses month and year ends", () => {
    expect(dueState("2026-12-30", 3, "2027-01-03")).toEqual({ kind: "overdue", days: 1, deadline: "2027-01-02" });
    expect(dueState("2027-02-27", 3, "2027-03-02")).toEqual({ kind: "grace", daysLeft: 0, deadline: "2027-03-02" });
  });
  it("engine and dueState agree on the account (due date, grace, first overdue day)", () => {
    const e = enr({ startDate: "2026-11-19" });
    expect(studentAccount([e], [], [], S, "2026-11-19").obligations[0].status).toBe("pending");
    expect(studentAccount([e], [], [], S, "2026-11-22").overdue).toBe(0);
    expect(studentAccount([e], [], [], S, "2026-11-23")).toMatchObject({ overdue: 300_000, overdueDays: 1 });
  });
  it("a paid month is never overdue, even long after its deadline", () => {
    const e = enr({ startDate: "2026-11-19" });
    const a = studentAccount([e], [pay(300_000, "2026-11-25")], [], S, "2026-12-03");
    expect(a.obligations[0]).toMatchObject({ status: "paid", overdueDays: 0 });
    expect(a).toMatchObject({ overdue: 0, overdueDays: 0, overdueDueDate: null, debt: 0 });
  });
  it("partly paid month past its deadline is overdue for the rest only", () => {
    const e = enr({ startDate: "2026-11-19" });
    const a = studentAccount([e], [pay(100_000, "2026-11-20")], [], S, "2026-12-03");
    expect(a).toMatchObject({ overdue: 200_000, overdueDays: 11 });
    expect(a.obligations[0]).toMatchObject({ status: "overdue", paidAmount: 100_000 });
  });
  it("uses the Tashkent calendar date (UTC+5), not the device zone", () => {
    expect(tashkentTodayIso(new Date("2026-12-02T18:59:59Z"))).toBe("2026-12-02");
    expect(tashkentTodayIso(new Date("2026-12-02T19:00:00Z"))).toBe("2026-12-03");
    expect(tashkentNowHm(new Date("2026-12-02T19:05:00Z"))).toBe("00:05");
  });
});
