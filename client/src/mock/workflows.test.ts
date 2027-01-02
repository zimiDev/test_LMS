/**
 * Role and workflow tests against the centralized mock API.
 * They exercise the same endpoints the screens call, so they double as a
 * contract test for the future backend (see docs/API_CONTRACTS.md).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLang } from "@/lib/i18n";
import type {
  AdminDashboard, AttendanceJournal, BalanceSummary, Enrollment, GroupRow, Lesson, LessonRow, LessonSheet, MonthlyReport, MonthlyReportSummary, Paged, PaymentRow, Session, StudentAccount, StudentProgress, StudentRow,
} from "@/api/contracts";
import type { DebtsPage, PaymentsPage, RegisterResult } from "@/api/endpoints";
import { buildMonthlyReport } from "./accounting";
import { buildSeed } from "./seed";
import { handleMockRequest, resetMockDb } from "./server";

type Opts = { query?: Record<string, unknown>; body?: unknown };
const call = <T,>(token: string | undefined, method: string, path: string, o: Opts = {}) => handleMockRequest<T>({ method, path, query: o.query ?? {}, body: o.body, token });
const login = (username: string) => call<Session>(undefined, "POST", "/auth/login", { body: { username, password: "demo1234" } });
const as = (username: string) => { const s = login(username); return { s, get: <T,>(p: string, q?: Record<string, unknown>) => call<T>(s.token, "GET", p, { query: q }), send: <T,>(m: string, p: string, b?: unknown) => call<T>(s.token, m, p, { body: b }) }; };
const status = (fn: () => unknown) => { try { fn(); return 200; } catch (e) { return (e as { status: number }).status; } };
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => iso(new Date());
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const monthsAgo = (n: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
/** Anything that reveals money. */
const MONEY = /monthlyFee|priceHistory|"billing"|"account"|"finance"|payment|debt|balance|refund|receipt|so'm|credit|overdue/i;

beforeEach(() => resetMockDb(new Date()));

describe("authentication and the five roles", () => {
  it("logs in every role and rejects a wrong password", () => {
    for (const u of ["director.demo", "manager.demo", "admin.demo", "teacher.demo", "student.demo"]) expect(login(u).token).toMatch(/^mock-/);
    expect(login("director.demo").user.role).toBe("director");
    expect(login("manager.demo").user.role).toBe("manager");
    expect(status(() => call(undefined, "POST", "/auth/login", { body: { username: "admin.demo", password: "x" } }))).toBe(401);
    expect(status(() => call(undefined, "GET", "/students"))).toBe(401);
  });
  it("gives each role its own permissions", () => {
    expect(login("director.demo").permissions).toEqual(expect.arrayContaining(["finance.read", "accounting.approve", "users.manage", "roles.manage", "billing.manage"]));
    expect(login("admin.demo").permissions).toEqual(expect.arrayContaining(["students.write", "payments.write", "reports.branch", "accounting.export"]));
    for (const p of ["accounting.approve", "payments.correct", "courses.write", "paymentMethods.manage", "settings.manage"]) expect(login("admin.demo").permissions).not.toContain(p);
    const manager = login("manager.demo").permissions;
    expect(manager).toEqual(expect.arrayContaining(["courses.write", "students.write", "enrollments.write", "groups.write", "lessons.write", "attendance.read", "reports.network", "academic.read"]));
    // v2.7: no finance at all for the manager.
    for (const p of ["finance.read", "accounting.export", "payments.write", "payments.correct", "accounting.approve", "billing.manage", "paymentMethods.manage", "attendance.write", "roles.manage"]) expect(manager).not.toContain(p);
    expect(login("teacher.demo").permissions).toEqual(["attendance.write"]);
    expect(login("director.demo").permissions).toContain("attendance.write");
    // Pilot: no grading or lesson content anywhere; administrators do not handle attendance.
    for (const u of ["director.demo", "manager.demo", "admin.demo", "teacher.demo"]) expect(login(u).permissions).not.toEqual(expect.arrayContaining(["grades.write"]));
    expect(login("teacher.demo").permissions).not.toContain("lessons.content");
    expect(login("admin.demo").permissions).not.toContain("attendance.write");
    expect(login("admin.demo").permissions).not.toContain("attendance.read");
    expect(login("director.demo").permissions).toContain("attendance.read");
    expect(login("student.demo").permissions).toEqual(["reports.self"]);
  });
});

describe("managers never see or change money (v2.7); teachers never see it", () => {
  it("refuses every finance read for the manager, also as direct requests", () => {
    const m = as("manager.demo");
    const sid = m.get<Paged<StudentRow>>("/students").items[0].id;
    const pid = as("director.demo").get<PaymentsPage>("/payments", { pageSize: 1 }).items[0].id;
    const month = monthsAgo(1);
    for (const [path, q] of [
      ["/payments", {}], [`/payments/${pid}`, {}], ["/debts", {}], ["/finance/summary", {}], [`/students/${sid}/account`, {}],
      ["/accounting/reports", {}], ["/accounting/monthly", { month }], ["/billing-settings", {}], ["/payment-methods", {}],
      ["/reports/section", { section: "payments" }], ["/reports/section", { section: "debts" }], ["/reports/section", { section: "expenses" }],
    ] as const) expect(status(() => m.get(path, q)), path).toBe(403);
  });
  it("keeps the manager's academic screens free of money across branches", () => {
    const m = as("manager.demo");
    const students = m.get<Paged<StudentRow>>("/students", { pageSize: 500 });
    expect(new Set(students.items.map((s) => s.branchId)).size).toBeGreaterThan(1);
    expect(students.items.some((s) => s.account)).toBe(false);
    const sid = students.items[0].id;
    for (const body of [students, m.get(`/students/${sid}`), m.get("/courses"), m.get("/groups"), m.get("/groups/g-a1"), m.get("/search", { q: "ali" }), m.get("/reports/network"),
      m.get("/reports/section", { section: "students" }), m.get("/reports/section", { section: "courses" }), m.get("/dashboards/admin")]) expect(JSON.stringify(body)).not.toMatch(MONEY);
  });
  it("cannot give the manager finance permissions back", () => {
    const d = as("director.demo");
    for (const p of ["finance.read", "accounting.export", "payments.write"]) expect(status(() => d.send("PUT", "/roles/manager", { permissions: ["students.read", p] }))).toBe(422);
  });
  it("blocks every money change for the manager, also as direct requests", () => {
    const m = as("manager.demo");
    const p = as("director.demo").get<PaymentsPage>("/payments", { status: "active", kind: "payment" }).items[0];
    const sid = p.studentId;
    expect(status(() => m.send("POST", "/payments", { studentId: sid, amount: 1000, methodId: "pm-cash" }))).toBe(403);
    expect(status(() => m.send("POST", "/payments", { studentId: sid, kind: "refund", amount: 1000, methodId: "pm-cash", note: "x" }))).toBe(403);
    expect(status(() => m.send("POST", `/payments/${p.id}/void`, { reason: "x" }))).toBe(403);
    expect(status(() => m.send("POST", `/payments/${p.id}/correct`, { amount: 1, reason: "x" }))).toBe(403);
    expect(status(() => m.send("POST", "/adjustments", { studentId: sid, obligationId: "x", amount: 1, reason: "x" }))).toBe(403);
    expect(status(() => m.send("POST", "/accounting/reports", { month: monthsAgo(1) }))).toBe(403);
    expect(status(() => m.send("PUT", "/billing-settings", { graceDays: 1 }))).toBe(403);
    expect(status(() => m.send("PATCH", `/courses/${as("director.demo").get<{ id: string }[]>("/courses")[0].id}`, { monthlyFee: 1 }))).toBe(403);
    expect(as("director.demo").get<PaymentRow>(`/payments/${p.id}`).status).toBe("active");
  });
  it("cannot be granted locked permissions, even by the director", () => {
    const d = as("director.demo");
    expect(status(() => d.send("PUT", "/roles/manager", { permissions: ["students.read", "payments.write"] }))).toBe(422);
    expect(status(() => d.send("PUT", "/roles/manager", { permissions: ["students.read", "attendance.write"] }))).toBe(422);
    expect(status(() => d.send("PUT", "/roles/admin", { permissions: ["students.read", "payments.correct"] }))).toBe(422);
    expect(status(() => d.send("PUT", "/roles/teacher", { permissions: ["attendance.write", "finance.read"] }))).toBe(422);
    expect(status(() => d.send("PUT", "/roles/director", { permissions: ["finance.read"] }))).toBe(422);
  });
  it("teachers get no money fields either", () => {
    const t = as("teacher.demo");
    const sid = t.get<{ roster: StudentRow[] }>("/groups/g-a1").roster[0].id;
    [t.get("/groups"), t.get("/groups/g-a1"), t.get(`/students/${sid}/progress`), t.get("/courses")].forEach((p) => expect(JSON.stringify(p)).not.toMatch(MONEY));
    expect(status(() => t.get(`/students/${sid}/account`))).toBe(403);
  });
});

describe("branch and role scoping", () => {
  it("pins an administrator to their own branch, including money", () => {
    const chi = as("admin.demo"), yun = as("admin2.demo");
    const list = chi.get<Paged<StudentRow>>("/students", { pageSize: 200 });
    expect(list.items.every((s) => s.branchId === "b-chi")).toBe(true);
    expect(status(() => yun.get(`/students/${list.items[0].id}`))).toBe(403);
    expect(status(() => yun.send("POST", "/payments", { studentId: list.items[0].id, amount: 10_000, methodId: "pm-cash", date: today() }))).toBe(403);
    expect(yun.get<PaymentsPage>("/payments", { pageSize: 500 }).items.every((p) => p.branchId === "b-yun")).toBe(true);
    expect(yun.get<DebtsPage>("/debts", { pageSize: 500 }).items.every((d) => d.branchId === "b-yun")).toBe(true);
  });
  it("lets the director and manager see all branches", () => {
    const branchesOf = (u: string) => new Set(as(u).get<Paged<StudentRow>>("/students", { pageSize: 500 }).items.map((s) => s.branchId));
    expect(branchesOf("director.demo").size).toBe(3);
    expect(branchesOf("manager.demo").size).toBe(3);
  });
  it("lets a teacher see only their own groups and lessons", () => {
    const t = as("teacher.demo");
    const groups = t.get<GroupRow[]>("/groups");
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((g) => g.teacherId === "t-karimova")).toBe(true);
    const other = as("admin.demo").get<LessonRow[]>("/lessons").find((l) => l.teacherId !== "t-karimova")!;
    expect(status(() => t.get(`/lessons/${other.id}/sheet`))).toBe(403);
    expect(status(() => t.get("/students"))).toBe(403);
  });
  it("lets a student see only their own records, including their own payments", () => {
    const st = as("student.demo");
    expect(st.get<StudentProgress>(`/students/${st.s.user.personId}/progress`).courses.length).toBeGreaterThanOrEqual(2);
    const mine = st.get<StudentAccount>("/me/account");
    expect(mine.studentId).toBe(st.s.user.personId);
    expect(mine.obligations.length).toBeGreaterThan(0);
    expect(status(() => st.get("/students/s-2/account"))).toBe(403);
    expect(status(() => st.get("/payments"))).toBe(403);
    expect(status(() => st.get("/students"))).toBe(403);
  });
});

describe("registration with billing", () => {
  it("registers one student into two courses with independent start dates, fees and a first payment", () => {
    const admin = as("admin.demo");
    const res = admin.send<RegisterResult>("POST", "/students", {
      lastName: "Test", firstName: "Bola", phone: "+998 90 000 11 22",
      enrollments: [{ groupId: "g-a1b", startDate: daysAgo(20), monthlyFee: 450_000, discount: { kind: "percent", value: 10, reason: "Aka-uka" } }, { groupId: "g-speak", startDate: today(), mode: "calendar" }],
      firstPayment: { amount: 405_000, methodId: "pm-cash", date: today(), enrollmentIndex: 0 },
    });
    expect(res.student.code).toMatch(/^KE-\d+$/);
    expect(res.enrollments.map((e) => e.courseId).sort()).toEqual(["c-eng", "c-speak"]);
    expect(res.enrollments.map((e) => e.startDate)).toEqual([daysAgo(20), today()]);
    expect(res.enrollments[1].billing).toMatchObject({ mode: "calendar", versions: [{ monthlyFee: 250_000 }] });
    expect(res.payment?.receiptNo).toMatch(/^KV-\d{4}-\d{6}$/);
    expect(res.login.username).toBeTruthy();
    const acc = admin.get<StudentAccount>(`/students/${res.student.id}/account`);
    const first = acc.obligations.find((o) => o.enrollmentId === res.enrollments[0].id && o.periodStart === daysAgo(20))!;
    expect(first).toMatchObject({ baseAmount: 450_000, discountAmount: 45_000, amount: 405_000, paidAmount: 405_000, status: "paid" });
    expect(acc.paid).toBe(405_000);
    // a backdated start in an approved (locked) month is refused
    expect(status(() => admin.send("POST", "/students", { lastName: "Eski", firstName: "Oy", phone: "+998 90 321 00 11", enrollments: [{ groupId: "g-a1b", startDate: `${monthsAgo(2)}-10` }] }))).toBe(409);
    expect(acc.debt).toBe(acc.charged - 405_000);
    // group membership and timetable access come with it
    const group = admin.get<{ roster: StudentRow[] }>("/groups/g-a1b");
    expect(group.roster.some((s) => s.id === res.student.id)).toBe(true);
  });
  it("is all-or-nothing: a bad payment method saves nothing", () => {
    const admin = as("admin.demo");
    const before = admin.get<Paged<StudentRow>>("/students").total;
    expect(status(() => admin.send("POST", "/students", { lastName: "X", firstName: "Y", phone: "+998 90 444 55 66", enrollments: [{ groupId: "g-a1b", startDate: today() }], firstPayment: { amount: 100, methodId: "nope", date: today(), enrollmentIndex: null } }))).toBe(422);
    expect(admin.get<Paged<StudentRow>>("/students").total).toBe(before);
  });
  it("blocks duplicate phones unless confirmed", () => {
    const admin = as("admin.demo");
    const phone = admin.get<Paged<StudentRow>>("/students").items[0].phone;
    expect(status(() => admin.send("POST", "/students", { lastName: "X", firstName: "Y", phone, enrollments: [] }))).toBe(409);
    expect(status(() => admin.send("POST", "/students", { lastName: "X", firstName: "Y", phone, enrollments: [], allowDuplicate: true }))).toBe(200);
  });
  it("requires a reason for a discount", () => {
    const admin = as("admin.demo");
    expect(status(() => admin.send("POST", "/students", { lastName: "X", firstName: "Y", phone: "+998 90 111 00 99", enrollments: [{ groupId: "g-a1b", startDate: today(), discount: { kind: "percent", value: 20, reason: "" } }] }))).toBe(422);
  });
  it("places an application into a group", () => {
    const admin = as("admin.demo");
    const app = admin.get<{ id: string }[]>("/applications")[0];
    admin.send("POST", "/students", { lastName: "Xasanova", firstName: "Gulnoza", phone: "+998 90 777 12 34", enrollments: [{ groupId: "g-a1b", startDate: today() }], applicationId: app.id });
    expect(admin.get<{ id: string }[]>("/applications").find((a) => a.id === app.id)).toBeUndefined();
  });
});

describe("payments, debts and corrections", () => {
  const debtor = (admin: ReturnType<typeof as>) => admin.get<DebtsPage>("/debts", { filter: "overdue", pageSize: 500 }).items[0];
  it("reduces the debt when a payment is recorded and turns an overpayment into an advance", () => {
    const admin = as("admin.demo");
    const d = debtor(admin);
    const r = admin.send<{ payment: PaymentRow; account: BalanceSummary }>("POST", "/payments", { studentId: d.studentId, amount: d.debt + 50_000, methodId: "pm-cash", date: today() });
    expect(r.payment.createdByName).toBe("Mirzayeva Shahlo");
    expect(r.account).toMatchObject({ debt: 0, credit: 50_000, overdue: 0 });
    expect(admin.get<DebtsPage>("/debts", { pageSize: 500 }).items.find((x) => x.studentId === d.studentId)).toBeUndefined();
  });
  it("only refunds up to the advance (director); the administrator cannot refund", () => {
    const admin = as("director.demo");
    const d = debtor(as("admin.demo"));
    as("admin.demo").send("POST", "/payments", { studentId: d.studentId, amount: d.debt + 80_000, methodId: "pm-cash", date: today() });
    expect(status(() => admin.send("POST", "/payments", { studentId: d.studentId, kind: "refund", amount: 90_000, methodId: "pm-cash", date: today(), note: "x" }))).toBe(422);
    expect(status(() => admin.send("POST", "/payments", { studentId: d.studentId, kind: "refund", amount: 80_000, methodId: "pm-cash", date: today() }))).toBe(422); // reason required
    expect(status(() => as("admin.demo").send("POST", "/payments", { studentId: d.studentId, kind: "refund", amount: 10_000, methodId: "pm-cash", date: today(), note: "x" }))).toBe(403);
    const r = admin.send<{ account: BalanceSummary }>("POST", "/payments", { studentId: d.studentId, kind: "refund", amount: 80_000, methodId: "pm-cash", date: today(), note: "Ortiqcha" });
    expect(r.account.credit).toBe(0);
  });
  it("validates amount, method and date; never asks for a transaction number", () => {
    const admin = as("admin.demo");
    const d = debtor(admin);
    const base = { studentId: d.studentId, methodId: "pm-cash", date: today() };
    expect(status(() => admin.send("POST", "/payments", { ...base, amount: 0 }))).toBe(422);
    expect(status(() => admin.send("POST", "/payments", { ...base, amount: 10.5 }))).toBe(422);
    expect(status(() => admin.send("POST", "/payments", { ...base, amount: 1000, methodId: "pm-click", requestId: "r-click" }))).toBe(200); // no reference needed
    expect(status(() => admin.send("POST", "/payments", { ...base, amount: 1000, date: "2999-01-01" }))).toBe(422);
  });
  it("keeps course balance, total debt and history consistent after a partial payment to one course", () => {
    const admin = as("admin.demo");
    const d = debtor(admin);
    const before = admin.get<StudentAccount>("/students/" + d.studentId + "/account");
    const open = (a: StudentAccount, eid: string) => a.obligations.filter((o) => o.enrollmentId === eid && o.balance > 0 && o.status !== "upcoming" && o.status !== "frozen").reduce((t, o) => t + o.balance, 0);
    const target = before.enrollments.find((e) => open(before, e.id) > 1000)!;
    const amount = Math.min(50_000, open(before, target.id) - 1000);
    admin.send("POST", "/payments", { studentId: d.studentId, amount, methodId: "pm-cash", date: today(), enrollmentId: target.id, requestId: "partial-1" });
    admin.send("POST", "/payments", { studentId: d.studentId, amount, methodId: "pm-cash", date: today(), enrollmentId: target.id, requestId: "partial-1" }); // double submit
    const after = admin.get<StudentAccount>("/students/" + d.studentId + "/account");
    expect(open(after, target.id)).toBe(open(before, target.id) - amount);
    expect(after.debt).toBe(before.debt - amount);
    expect(after.payments.length).toBe(before.payments.length + 1);
    expect(after.payments[0].amount).toBe(amount);
  });
  it("voids and corrects payments without deleting them (director only)", () => {
    const admin = as("director.demo");
    expect(status(() => as("admin.demo").send("POST", `/payments/${admin.get<PaymentsPage>("/payments", { status: "active", kind: "payment", branchId: "b-chi" }).items[0].id}/void`, { reason: "x" }))).toBe(403);
    const p = admin.get<PaymentsPage>("/payments", { status: "active", kind: "payment" }).items[0];
    expect(status(() => admin.send("POST", `/payments/${p.id}/void`, { reason: "" }))).toBe(422);
    const fixed = admin.send<PaymentRow>("POST", `/payments/${p.id}/correct`, { amount: p.amount - 1000, reason: "Summa xato" });
    expect(fixed.correctionOf).toBe(p.id);
    const old = admin.get<PaymentRow>(`/payments/${p.id}`);
    expect(old).toMatchObject({ status: "voided", correctedBy: fixed.id, voidReason: "Summa xato" });
    expect(status(() => admin.send("POST", `/payments/${p.id}/void`, { reason: "again" }))).toBe(422);
  });
  it("has no way to type in a balance", () => {
    const admin = as("admin.demo");
    const d = debtor(admin);
    admin.send("PATCH", `/students/${d.studentId}`, { account: { debt: 0 }, balance: 0 });
    expect(admin.get<StudentAccount>(`/students/${d.studentId}/account`).debt).toBe(d.debt);
    expect(status(() => admin.send("PATCH", `/debts/${d.studentId}`, { debt: 0 }))).not.toBe(200);
  });
  it("reduces one month with a recorded adjustment", () => {
    const admin = as("director.demo");
    const d = debtor(admin);
    const acc = admin.get<StudentAccount>(`/students/${d.studentId}/account`);
    const ob = acc.obligations.find((o) => o.status === "overdue")!;
    expect(status(() => admin.send("POST", "/adjustments", { studentId: d.studentId, obligationId: ob.id, amount: ob.amount + 1, reason: "x" }))).toBe(422);
    admin.send("POST", "/adjustments", { studentId: d.studentId, obligationId: ob.id, amount: 20_000, reason: "Kasallik" });
    expect(admin.get<StudentAccount>(`/students/${d.studentId}/account`).debt).toBe(d.debt - 20_000);
  });
  it("changes price and discount from a date without touching earlier months", () => {
    const admin = as("director.demo");
    const e = admin.get<Enrollment[]>("/enrollments", { groupId: "g-a1b", status: "active" })[0];
    const before = admin.get<StudentAccount>(`/students/${e.studentId}/account`).obligations.filter((o) => o.enrollmentId === e.id && o.periodStart <= today()).map((o) => o.amount);
    admin.send("PATCH", `/enrollments/${e.id}/billing`, { from: today(), monthlyFee: 500_000, discount: { kind: "none" }, reason: "Yangi narx" });
    const after = admin.get<StudentAccount>(`/students/${e.studentId}/account`).obligations.filter((o) => o.enrollmentId === e.id && o.periodStart <= today()).map((o) => o.amount);
    expect(after).toEqual(before);
    expect(status(() => admin.send("PATCH", `/enrollments/${e.id}/billing`, { from: today(), monthlyFee: 1, reason: "" }))).toBe(422);
  });
  it("does not charge months that start while an enrollment is frozen", () => {
    const admin = as("admin.demo");
    const frozen = admin.get<Enrollment[]>("/enrollments", { status: "frozen" })[0];
    const acc = admin.get<StudentAccount>(`/students/${frozen.studentId}/account`);
    const during = acc.obligations.filter((o) => o.enrollmentId === frozen.id && o.periodStart >= frozen.freezes[0].from);
    expect(during.every((o) => o.status === "frozen" && o.amount === 0)).toBe(true);
  });
  it("transfers a student to another course: old enrollment ends, new one starts with the new price", () => {
    const admin = as("admin.demo");
    const e = admin.get<Enrollment[]>("/enrollments", { groupId: "g-a1b", status: "active" })[0];
    const next = admin.send<Enrollment>("POST", `/enrollments/${e.id}/transfer`, { groupId: "g-ielts", date: today() });
    expect(next).toMatchObject({ courseId: "c-ielts", transferredFrom: e.id, startDate: today(), billing: { versions: [{ monthlyFee: 750_000 }] } });
    const old = admin.get<Enrollment[]>("/enrollments", { studentId: e.studentId }).find((x) => x.id === e.id)!;
    expect(old.status).toBe("terminated");
    expect(old.endDate! < today()).toBe(true);
    expect(status(() => admin.send("POST", `/enrollments/${next.id}/transfer`, { groupId: "g-ielts" }))).toBe(422); // already there
  });
  it("keeps every financial action in the audit trail", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const debt = debtor(admin);
    admin.send("POST", "/payments", { studentId: debt.studentId, amount: 10_000, methodId: "pm-cash", date: today() });
    expect(d.get<Paged<{ action: string; details: string }>>("/audit", { q: "payment" }).items.some((a) => a.action === "payment.create")).toBe(true);
  });
});

describe("operational UX contracts (v2.1)", () => {
  it("never creates a second payment for the same request id (double click, retry)", () => {
    const admin = as("admin.demo");
    const d = admin.get<DebtsPage>("/debts", { pageSize: 1 }).items[0];
    const body = { studentId: d.studentId, amount: 10_000, methodId: "pm-cash", date: today(), requestId: "rq-test-1" };
    const first = admin.send<{ payment: PaymentRow }>("POST", "/payments", body);
    const second = admin.send<{ payment: PaymentRow }>("POST", "/payments", body);
    expect(second.payment.id).toBe(first.payment.id);
    expect(admin.get<PaymentsPage>("/payments", { studentId: d.studentId, pageSize: 500 }).items.filter((p) => p.amount === 10_000 && p.date === today()).length).toBe(1);
  });
  it("debt rows say which course, since when and the last payment; partial and overdue can both be true", () => {
    const admin = as("admin.demo");
    const rows = admin.get<DebtsPage>("/debts", { filter: "overdue", pageSize: 500 }).items;
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((r) => { expect(r.courses).toBeTruthy(); expect(r.oldestDueDate! <= today()).toBe(true); expect(r.overdueDays).toBeGreaterThan(0); });
    const s = rows[0];
    admin.send("POST", "/payments", { studentId: s.studentId, amount: 1000, methodId: "pm-cash", date: today() });
    const after = admin.get<DebtsPage>("/debts", { filter: "overdue", pageSize: 500 }).items.find((r) => r.studentId === s.studentId)!;
    expect(after).toMatchObject({ partial: true, lastPaymentDate: today(), lastPaymentAmount: 1000 });
    expect(after.overdue).toBeGreaterThan(0);
    admin.get<DebtsPage>("/debts", { filter: "today", pageSize: 500 }).items.forEach((r) => expect(r.dueToday).toBe(true));
    expect(status(() => admin.get("/debts", { filter: "due_soon" }))).toBe(200);
  });
  it("gives the administrator dashboard its branch work lists; the director reads all branches, the manager gets no money", () => {
    const a = as("admin.demo").get<AdminDashboard>("/dashboards/admin");
    expect(a.finance!.overdue.length).toBeGreaterThan(0);
    expect(a.finance!.overdue.every((r) => r.overdue > 0 && r.branchId === "b-chi")).toBe(true);
    expect(Array.isArray(a.newStudents) && Array.isArray(a.atRisk)).toBe(true);
    const d = as("director.demo").get<AdminDashboard>("/dashboards/admin");
    expect(new Set(d.finance!.overdue.map((r) => r.branchId)).size).toBeGreaterThan(1);
    expect(as("manager.demo").get<AdminDashboard>("/dashboards/admin").finance).toBeUndefined();
  });
  it("finds a student by phone digits typed without spaces or +998", () => {
    const admin = as("admin.demo");
    const s = admin.get<Paged<StudentRow>>("/students").items[0];
    const digits = s.phone.replace(/\D/g, "").slice(-9);
    expect(admin.get<Paged<StudentRow>>("/students", { q: digits }).items.map((x) => x.id)).toContain(s.id);
  });
  it("archives a student only after every course has ended", () => {
    const admin = as("admin.demo");
    const s = admin.get<Paged<StudentRow>>("/students").items.find((x) => x.activeCourses > 0)!;
    expect(status(() => admin.send("PATCH", `/students/${s.id}`, { status: "archived" }))).toBe(422);
    admin.get<Enrollment[]>("/enrollments", { studentId: s.id }).filter((e) => e.status === "active" || e.status === "frozen")
      .forEach((e) => admin.send("POST", `/enrollments/${e.id}/status`, { status: "terminated", reason: "Test" }));
    expect(admin.send<StudentRow>("PATCH", `/students/${s.id}`, { status: "archived" }).status).toBe("archived");
  });
});

describe("monthly accounting workbook", () => {
  it("prepares last month automatically (simulated month-end) and keeps an approved archive", () => {
    const d = as("director.demo");
    const list = d.get<MonthlyReportSummary[]>("/accounting/reports");
    expect(list.find((r) => r.month === monthsAgo(1))).toMatchObject({ status: "draft", automatic: true });
    expect(list.find((r) => r.month === monthsAgo(2))).toMatchObject({ status: "approved" });
  });
  it("builds the 6-sheet workbook from records, with passing reconciliation checks", () => {
    const d = as("director.demo");
    const r = d.send<MonthlyReport>("POST", "/accounting/reports", { month: monthsAgo(1) });
    expect(r.sheets.map((s) => s.code)).toEqual(["01", "02", "03", "04", "05", "06"]);
    r.checks.forEach((c) => expect(c, c.label).toMatchObject({ ok: true }));
    expect(r.sheets[0].columns.map((c) => c.key)).toEqual(["branch", "opening", "charges", "discounts", "adjustments", "received", "refunds", "expenses", "closing", "debt", "credit"]);
    expect(r.sheets[1].columns.map((c) => c.key)).toEqual(expect.arrayContaining(["studentCode", "studentName", "branch", "course", "group", "month", "dueDate", "price", "discount", "net"]));
    expect(r.sheets[2].columns.map((c) => c.key)).toEqual(expect.arrayContaining(["date", "receiptNo", "branch", "studentName", "allocation", "month", "amount", "method", "staff"]));
    expect(r.sheets[3].columns.map((c) => c.key)).toEqual(expect.arrayContaining(["opening", "charges", "applied", "closing", "overdueDays", "credit"]));
    expect(r.sheets[2].rows.length).toBeGreaterThan(0);
    // Expenses have no source: the sheet is empty and says so; nothing is invented.
    expect(r.sheets[5].rows).toEqual([]);
    expect(r.sheets[5].note).toBeTruthy();
    expect(r.totals.expenses).toBeNull();
  });
  it("balances when an advance is paid just before the student is registered", () => {
    // On this date the seed has a December advance from a student registered on January 1.
    const db = buildSeed(new Date(2027, 0, 2, 10));
    const late = db.students.find((s) => s.registeredAt.slice(0, 10) > "2026-12-31" && db.payments.some((p) => p.studentId === s.id && p.status === "active" && p.date <= "2026-12-31"));
    expect(late).toBeDefined();
    const r = buildMonthlyReport(db, "2026-12", null);
    r.checks.forEach((c) => expect(c, c.label).toMatchObject({ ok: true }));
  });
  it("shows a receipt split over two courses as allocations and counts it once", () => {
    const admin = as("admin.demo"), d = as("director.demo");
    const reg = admin.send<RegisterResult>("POST", "/students", { lastName: "TEST Kurs", firstName: "Ikki", phone: "+998 90 111 22 33",
      enrollments: [{ groupId: "g-a1b", startDate: today() }, { groupId: "g-speak", startDate: today() }] });
    const sid = reg.student.id;
    const acc = admin.get<StudentAccount>(`/students/${sid}/account`);
    const open = acc.obligations.filter((o) => o.periodStart <= today() && o.balance > 0);
    expect(new Set(open.map((o) => o.enrollmentId)).size).toBe(2);
    const total = open.reduce((t, o) => t + o.balance, 0);
    const pay = admin.send<{ payment: PaymentRow; account: BalanceSummary }>("POST", "/payments", { studentId: sid, amount: total - 10_000, methodId: "pm-cash", enrollmentId: null });
    expect(pay.account.debt).toBe(10_000);
    // Each course keeps its own balance.
    const after = admin.get<StudentAccount>(`/students/${sid}/account`);
    const perCourse = after.enrollments.map((e) => after.obligations.filter((o) => o.enrollmentId === e.id && o.periodStart <= today()).reduce((t, o) => t + o.balance, 0));
    expect(perCourse.reduce((t, x) => t + x, 0)).toBe(10_000);
    const month = today().slice(0, 7);
    const report = d.get<{ report: MonthlyReport }>("/accounting/monthly", { month, branchId: "b-chi" }).report;
    const rows = report.sheets[2].rows.filter((r) => r.receiptNo === pay.payment.receiptNo);
    expect(rows.length).toBe(2);
    expect(rows.reduce((t, r) => t + Number(r.amount), 0)).toBe(pay.payment.amount);
    expect(rows.filter((r) => r.receiptTotal !== null).length).toBe(1);
    report.checks.forEach((c) => expect(c, c.label).toMatchObject({ ok: true }));
  });
  it("scopes the monthly workbook: administrator = own branch, director sees every branch and prepares, manager has none", () => {
    const admin = as("admin.demo"), yun = as("admin2.demo"), m = as("manager.demo"), d = as("director.demo");
    const month = monthsAgo(1);
    const mine = admin.get<{ report: MonthlyReport }>("/accounting/monthly", { month, branchId: "b-yun" }).report; // asks for another branch: gets its own
    expect(mine.branchId).toBe("b-chi");
    expect(mine.sheets.every((s) => s.rows.every((r) => !("branch" in r) || r.branch === "Chilonzor"))).toBe(true);
    expect(yun.get<{ report: MonthlyReport }>("/accounting/monthly", { month }).report.sheets[2].rows.every((r) => r.branch === "Yunusobod")).toBe(true);
    expect(d.get<{ report: MonthlyReport }>("/accounting/monthly", { month }).report.branchId).toBeNull();
    expect(d.get<{ report: MonthlyReport }>("/accounting/monthly", { month, branchId: "b-sam" }).report.branchId).toBe("b-sam");
    expect(status(() => m.get("/accounting/monthly", { month }))).toBe(403);
    expect(status(() => admin.send("POST", "/accounting/reports", { month }))).toBe(403);
    expect(d.send<MonthlyReport>("POST", "/accounting/reports", { month, branchId: "b-yun" }).branchId).toBe("b-yun");
  });
  it("approves, locks the month, opens a correction version and supersedes the old one", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const month = monthsAgo(1);
    const draft = d.send<MonthlyReport>("POST", "/accounting/reports", { month });
    expect(status(() => admin.send("POST", `/accounting/reports/${draft.id}/approve`))).toBe(403);
    expect(status(() => as("manager.demo").send("POST", `/accounting/reports/${draft.id}/approve`))).toBe(403);
    d.send("POST", `/accounting/reports/${draft.id}/approve`);
    const s = admin.get<DebtsPage>("/debts", { pageSize: 1 }).items[0];
    const inLocked = `${month}-15`;
    expect(status(() => admin.send("POST", "/payments", { studentId: s.studentId, amount: 1000, methodId: "pm-cash", date: inLocked }))).toBe(409);
    expect(status(() => d.send("POST", "/accounting/reports", { month }))).toBe(409);
    const v2 = d.send<MonthlyReport>("POST", `/accounting/reports/${draft.id}/correct`, { reason: "Kechikkan kvitansiya" });
    expect(v2).toMatchObject({ version: 2, status: "draft", supersedes: draft.id });
    expect(status(() => admin.send("POST", "/payments", { studentId: s.studentId, amount: 1000, methodId: "pm-cash", date: inLocked }))).toBe(200);
    const refreshed = d.send<MonthlyReport>("POST", "/accounting/reports", { month });
    expect(refreshed.checksOk).toBe(true);
    d.send("POST", `/accounting/reports/${v2.id}/approve`);
    const list = d.get<MonthlyReportSummary[]>("/accounting/reports", { month });
    expect(list.map((r) => [r.version, r.status])).toEqual([[2, "approved"], [1, "superseded"]]);
    d.send("POST", `/accounting/reports/${v2.id}/archive`);
    expect(d.get<MonthlyReport>(`/accounting/reports/${v2.id}`).status).toBe("archived");
  });
  it("does not approve the current, unfinished month", () => {
    const d = as("director.demo");
    const r = d.send<MonthlyReport>("POST", "/accounting/reports", { month: today().slice(0, 7) });
    expect(status(() => d.send("POST", `/accounting/reports/${r.id}/approve`))).toBe(422);
  });
});

describe("courses, groups, timetable, holidays and working hours", () => {
  it("creates a course with a price and a group, generating lessons and detecting conflicts", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const course = d.send<{ id: string; monthlyFee: number }>("POST", "/courses", { name: "Nemis tili", totalLessons: 48, monthlyFee: 500_000 });
    expect(course.monthlyFee).toBe(500_000);
    const clash = { name: "Nemis A1", courseId: course.id, teacherId: "t-karimova", roomId: "r-101", days: [1, 3], startTime: "14:00", startDate: today() };
    expect(admin.send<unknown[]>("POST", "/groups/check", clash).length).toBeGreaterThan(0);
    expect(status(() => admin.send("POST", "/groups", clash))).toBe(409);
    expect(admin.send<{ lessonsCreated: number }>("POST", "/groups", { ...clash, roomId: "r-103", startTime: "09:00" }).lessonsCreated).toBeGreaterThan(10);
    expect(status(() => admin.send("POST", "/groups", { ...clash, roomId: "r-103", startTime: "21:30" }))).toBe(422); // outside working hours
  });
  it("records course price changes without touching existing enrollments", () => {
    const d = as("director.demo");
    const before = d.get<Enrollment[]>("/enrollments", { groupId: "g-a1", status: "active" })[0];
    d.send("PATCH", "/courses/c-eng", { monthlyFee: 520_000 });
    const course = d.get<{ id: string; priceHistory: unknown[] }[]>("/courses").find((c) => c.id === "c-eng")!;
    expect(course.priceHistory.length).toBe(2);
    expect(d.get<Enrollment[]>("/enrollments", { groupId: "g-a1", status: "active" }).find((e) => e.id === before.id)!.billing).toEqual(before.billing);
  });
  it("creates, reschedules and cancels a lesson; refuses times outside working hours", () => {
    const admin = as("admin.demo");
    const day = (() => { for (let i = 1; i < 10; i += 1) { const d = new Date(); d.setDate(d.getDate() + i); if (d.getDay() !== 0) return iso(d); } return today(); })();
    expect(status(() => admin.send("POST", "/lessons", { groupId: "g-a1", date: day, start: "06:00", end: "07:00" }))).toBe(422);
    const lesson = admin.send<Lesson>("POST", "/lessons", { groupId: "g-a1", date: day, start: "08:00", end: "09:00" });
    expect(status(() => admin.send("POST", `/lessons/${lesson.id}/cancel`, { reason: "" }))).toBe(422);
    expect(admin.send<Lesson>("POST", `/lessons/${lesson.id}/cancel`, { reason: "Bayram" }).status).toBe("cancelled");
    expect(admin.send<Lesson>("POST", `/lessons/${lesson.id}/restore`).status).toBe("scheduled");
  });
  it("cancels the day's lessons when a holiday is added and restores them when removed", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const target = admin.get<LessonRow[]>("/lessons", { from: today(), status: "scheduled" }).find((l) => l.date > today())!;
    const r = d.send<{ holiday: { id: string }; lessonsCancelled: number }>("POST", "/holidays", { date: target.date, name: "Sinov bayrami", branchId: null });
    expect(r.lessonsCancelled).toBeGreaterThan(0);
    expect(admin.get<LessonRow[]>("/lessons", { from: target.date, to: target.date }).find((l) => l.id === target.id)!.status).toBe("cancelled");
    expect(status(() => admin.send("POST", "/lessons", { groupId: target.groupId, date: target.date, start: "08:00", end: "09:00" }))).toBe(422);
    expect(d.send<{ lessonsRestored: number }>("DELETE", `/holidays/${r.holiday.id}`).lessonsRestored).toBe(r.lessonsCancelled);
    expect(status(() => admin.send("POST", "/holidays", { date: today(), name: "x" }))).toBe(403);
  });
  it("reports the seeded teacher conflict on the admin dashboard and money only for finance roles", () => {
    const admin = as("admin.demo").get<AdminDashboard>("/dashboards/admin");
    expect(admin.conflicts.length).toBeGreaterThan(0);
    expect(admin.finance).toBeDefined();
    expect(as("director.demo").get<AdminDashboard>("/dashboards/admin").finance).toBeDefined();
    expect(as("manager.demo").get<AdminDashboard>("/dashboards/admin").finance).toBeUndefined();
    expect(as("teacher.demo").s.permissions).not.toContain("finance.read");
  });
});

describe("attendance, grades and homework", () => {
  const recentDone = (token: ReturnType<typeof as>) => token.get<LessonRow[]>("/lessons", { from: daysAgo(6), to: today() })
    .filter((l) => l.teacherId === "t-karimova" && l.status !== "cancelled" && (l.date < today() || l.end <= new Date().toTimeString().slice(0, 5)))[0];
  it("lets the teacher save attendance for their own lesson; grades and homework are ignored in the pilot", () => {
    const t = as("teacher.demo");
    const lesson = recentDone(t);
    const sheet = t.get<LessonSheet>(`/lessons/${lesson.id}/sheet`);
    expect(sheet.editable).toBe(true);
    const before = sheet.records.map((r) => r.grade);
    const records = sheet.records.map((r, i) => ({ ...r, mark: i === 0 ? "absent" : "present", grade: 11 }));
    const saved = t.send<LessonSheet>("PUT", `/lessons/${lesson.id}/sheet`, { records, topic: sheet.lesson.topic, homework: "3-mashq" });
    expect(saved.records[0].mark).toBe("absent");
    expect(saved.records.slice(1).every((r) => r.mark === "present")).toBe(true);
    expect(saved.records.map((r) => r.grade)).toEqual(before.map((g, i) => (i === 0 ? null : g))); // existing grades are kept, none added
    expect(saved.lesson.homework).toBe(sheet.lesson.homework);
    // Reopening shows what was saved.
    expect(t.get<LessonSheet>(`/lessons/${lesson.id}/sheet`).records.map((r) => r.mark)).toEqual(saved.records.map((r) => r.mark));
  });
  it("shows a teacher only their own lessons", () => {
    const t = as("teacher.demo");
    const lessons = t.get<LessonRow[]>("/lessons", { from: daysAgo(7), to: today() });
    expect(lessons.length).toBeGreaterThan(0);
    expect(lessons.every((l) => l.teacherId === t.s.user.personId)).toBe(true);
    const other = as("director.demo").get<LessonRow[]>("/lessons", { from: daysAgo(7), to: today() }).find((l) => l.teacherId !== t.s.user.personId)!;
    expect(status(() => t.get(`/lessons/${other.id}/sheet`))).toBe(403);
  });
  it("keeps attendance out of the administrator's API; the manager and director read it", () => {
    const admin = as("admin.demo");
    const lesson = recentDone(as("director.demo"));
    expect(status(() => admin.get(`/lessons/${lesson.id}/sheet`))).toBe(403);
    expect(status(() => admin.send("PUT", `/lessons/${lesson.id}/sheet`, { records: [], topic: "", homework: "" }))).toBe(403);
    const dash = admin.get<AdminDashboard>("/dashboards/admin");
    expect(dash.missingAttendance).toEqual([]);
    expect(dash.atRisk).toEqual([]);
    expect(admin.get<Paged<StudentRow>>("/students").items.every((s) => s.attendanceRate === null)).toBe(true);
    expect(as("manager.demo").get<Paged<StudentRow>>("/students").items.some((s) => s.attendanceRate !== null)).toBe(true);
    expect(as("director.demo").get<LessonSheet>(`/lessons/${lesson.id}/sheet`).editable).toBe(true); // the director can correct
    const m = as("manager.demo");
    expect(m.get<LessonSheet>(`/lessons/${lesson.id}/sheet`).editable).toBe(false);
    expect(status(() => m.send("PUT", `/lessons/${lesson.id}/sheet`, { records: [], topic: "", homework: "" }))).toBe(403);
  });
  it("opens a new roster without creating records; saving needs every student marked", () => {
    const t = as("teacher.demo");
    const lesson = t.get<LessonRow[]>("/lessons", { from: daysAgo(6), to: today() }).find((l) => !l.attendanceTaken && l.status !== "cancelled" && (l.date < today() || l.end <= new Date().toTimeString().slice(0, 5)));
    if (!lesson) return;
    const sheet = t.get<LessonSheet>(`/lessons/${lesson.id}/sheet`);
    expect(sheet.saved).toBe(false);
    expect(sheet.records.every((r) => r.mark === null)).toBe(true);
    expect(t.get<LessonSheet>(`/lessons/${lesson.id}/sheet`).saved).toBe(false); // opening twice still creates nothing
    if (sheet.records.length > 1) expect(status(() => t.send("PUT", `/lessons/${lesson.id}/sheet`, { records: sheet.records.map((r, i) => ({ ...r, mark: i ? "present" : null })) }))).toBe(422);
    const saved = t.send<LessonSheet>("PUT", `/lessons/${lesson.id}/sheet`, { records: sheet.records.map((r) => ({ ...r, mark: "late" })) });
    expect(saved.saved).toBe(true);
  });
  it("locks saved attendance for the teacher after the editing window; the director still corrects it", () => {
    const t = as("teacher.demo"), d = as("director.demo");
    const old = t.get<LessonRow[]>("/lessons", { from: daysAgo(40), to: daysAgo(15) }).find((l) => l.attendanceTaken)!;
    expect(t.get<LessonSheet>(`/lessons/${old.id}/sheet`).editable).toBe(false);
    expect(status(() => t.send("PUT", `/lessons/${old.id}/sheet`, { records: [] }))).toBe(403);
    const sheet = d.get<LessonSheet>(`/lessons/${old.id}/sheet`);
    expect(sheet.editable).toBe(true);
    expect(d.send<LessonSheet>("PUT", `/lessons/${old.id}/sheet`, { records: sheet.records.map((r) => ({ ...r, mark: "excused" })) }).records.every((r) => r.mark === "excused")).toBe(true);
  });
  it("does not allow attendance for a future lesson", () => {
    const t = as("teacher.demo");
    const future = t.get<LessonRow[]>("/lessons", { from: daysAgo(-2) })[0];
    expect(t.get<LessonSheet>(`/lessons/${future.id}/sheet`).editable).toBe(false);
  });
  it("keeps existing attendance and homework data for the student", () => {
    const st = as("student.demo");
    const p = st.get<StudentProgress>(`/students/${st.s.user.personId}/progress`);
    expect(p.attendance.length).toBeGreaterThan(0);
    expect(p.homework.length).toBeGreaterThan(0);
    // Each history row has a stable, unique id: lessonId:studentId.
    const ids = p.attendance.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(p.attendance.every((a) => a.id === `${a.lessonId}:${st.s.user.personId}`)).toBe(true);
    expect(st.get<StudentProgress>(`/students/${st.s.user.personId}/progress`).attendance.map((a) => a.id)).toEqual(ids);
  });
});

describe("recurring weekly schedule", () => {
  it("replaces a group's future lessons from the weekly pattern and reports conflicts with the other lesson", () => {
    const admin = as("admin.demo");
    const g = admin.get<GroupRow[]>("/groups").find((x) => x.status === "active")!;
    const r = admin.send<{ lessonsCreated: number; group: GroupRow }>("PUT", `/groups/${g.id}/schedule`, { days: [2, 4], startTime: "08:00", endTime: "08:45", roomId: g.roomId });
    expect(r.lessonsCreated).toBeGreaterThan(0);
    expect(r.group.days).toEqual([2, 4]);
    const future = admin.get<LessonRow[]>("/lessons", { groupId: g.id, from: daysAgo(-1), to: daysAgo(-30) });
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((l) => l.start === "08:00" && l.end === "08:45")).toBe(true);
    // Another group in the same room at the same time collides — the error names the lesson.
    const other = admin.get<GroupRow[]>("/groups").find((x) => x.status === "active" && x.id !== g.id && x.branchId === g.branchId)!;
    let conflict: { status: number; details?: unknown } | null = null;
    try { admin.send("PUT", `/groups/${other.id}/schedule`, { days: [2], startTime: "08:00", endTime: "08:45", roomId: g.roomId }); } catch (e) { conflict = e as { status: number; details?: unknown }; }
    expect(conflict?.status).toBe(409);
    expect(status(() => admin.send("PUT", `/groups/${g.id}/schedule`, { days: [], startTime: "08:00", endTime: "08:45", roomId: g.roomId }))).toBe(422);
    expect(status(() => as("teacher.demo").send("PUT", `/groups/${g.id}/schedule`, { days: [1], startTime: "08:00", endTime: "08:45", roomId: g.roomId }))).toBe(403);
  });
});

describe("weekly series, one-time lessons and scoped edits", () => {
  const nextWeekday = (wd: number) => { const d = new Date(); d.setDate(d.getDate() + 1); while (((d.getDay() + 6) % 7) + 1 !== wd) d.setDate(d.getDate() + 1); return iso(d); };
  it("creates a weekly series per weekday and a one-time lesson with a required date", () => {
    const admin = as("admin.demo");
    const g = admin.get<GroupRow[]>("/groups").find((x) => x.status === "active")!;
    const r = admin.send<{ seriesIds: string[]; lessonsCreated: number }>("POST", "/lessons/series", { groupId: g.id, weekdays: [6], start: "08:00", end: "08:45", teacherId: g.teacherId, roomId: g.roomId });
    expect(r.seriesIds).toHaveLength(1);
    expect(r.lessonsCreated).toBeGreaterThanOrEqual(10);
    const created = admin.get<LessonRow[]>("/lessons", { groupId: g.id, from: today(), to: daysAgo(-90) }).filter((l) => l.seriesId === r.seriesIds[0]);
    expect(created.length).toBe(r.lessonsCreated);
    expect(status(() => admin.send("POST", "/lessons/series", { groupId: g.id, weekdays: [], start: "08:00", end: "08:45" }))).toBe(422);
    expect(status(() => admin.send("POST", "/lessons", { groupId: g.id, start: "08:00", end: "08:45" }))).toBe(422); // one-time needs a date
    const once = admin.send<Lesson>("POST", "/lessons", { groupId: g.id, date: nextWeekday(4), start: "08:00", end: "08:45", roomId: g.roomId });
    expect(once.seriesId).toBeNull();
  });
  it("edits only this lesson, or this and the following weeks, never earlier lessons or ones with attendance", () => {
    const admin = as("admin.demo");
    const g = admin.get<GroupRow[]>("/groups").find((x) => x.status === "active")!;
    const sid = admin.send<{ seriesIds: string[] }>("POST", "/lessons/series", { groupId: g.id, weekdays: [6], start: "08:00", end: "08:45", teacherId: g.teacherId, roomId: g.roomId }).seriesIds[0];
    const series = () => admin.get<LessonRow[]>("/lessons", { groupId: g.id, from: today(), to: daysAgo(-120) }).filter((l) => l.date.length && (l.seriesId === sid || l.start === "09:00"));
    const all = series();
    const [first, second, third] = all;
    const one = admin.send<{ changed: number }>("PATCH", `/lessons/${first.id}`, { start: "09:00", end: "09:45", scope: "one" });
    expect(one.changed).toBe(1);
    const following = admin.send<{ changed: number }>("PATCH", `/lessons/${second.id}`, { start: "09:00", end: "09:45", scope: "following" });
    expect(following.changed).toBe(all.length - 1);
    const after = admin.get<LessonRow[]>("/lessons", { groupId: g.id, from: today(), to: daysAgo(-120) });
    const byId = (id: string) => after.find((l) => l.id === id)!;
    expect(byId(first.id).start).toBe("09:00");
    expect(byId(first.id).seriesId).toBe(sid); // earlier lesson keeps its series
    expect(byId(third.id).start).toBe("09:00");
    expect(byId(second.id).seriesId).not.toBe(sid); // the changed part is a new series
    expect(byId(third.id).seriesId).toBe(byId(second.id).seriesId);
  });
  it("keeps past lessons and their attendance when the future of a seeded series moves", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const past = d.get<LessonRow[]>("/lessons", { from: daysAgo(14), to: daysAgo(1) }).find((l) => l.attendanceTaken && l.seriesId && l.branchId === admin.s.user.branchId)!;
    const future = admin.get<LessonRow[]>("/lessons", { groupId: past.groupId, from: daysAgo(-1), to: daysAgo(-60) }).find((l) => l.seriesId === past.seriesId)!;
    const before = d.get<LessonSheet>(`/lessons/${past.id}/sheet`).records;
    const shifted = String(Number(future.start.slice(0, 2)) + 1).padStart(2, "0") + future.start.slice(2);
    const end = String(Number(future.end.slice(0, 2)) + 1).padStart(2, "0") + future.end.slice(2);
    let res: { changed: number } | null = null;
    try { res = admin.send<{ changed: number }>("PATCH", `/lessons/${future.id}`, { start: shifted, end, scope: "following", ignoreConflicts: true }); } catch { /* outside working hours in some seeds */ }
    if (res) expect(res.changed).toBeGreaterThan(0);
    const again = d.get<LessonRow[]>("/lessons", { from: past.date, to: past.date }).find((l) => l.id === past.id)!;
    expect(again.start).toBe(past.start);
    expect(d.get<LessonSheet>(`/lessons/${past.id}/sheet`).records).toEqual(before);
  });
  it("names what is booked and offers free rooms and teachers", () => {
    const admin = as("admin.demo");
    const busy = admin.get<LessonRow[]>("/lessons", { from: daysAgo(-1), to: daysAgo(-7) }).find((l) => l.status === "scheduled")!;
    const other = admin.get<GroupRow[]>("/groups").find((x) => x.status === "active" && x.id !== busy.groupId && x.branchId === busy.branchId)!;
    const plan = admin.send<{ conflicts: { kind: string; label: string }[]; freeRooms: unknown[]; freeTeachers: unknown[] }>("POST", "/lessons/plan", { groupId: other.id, date: busy.date, start: busy.start, end: busy.end, roomId: busy.roomId, teacherId: busy.teacherId });
    expect(plan.conflicts.map((c) => c.kind)).toEqual(expect.arrayContaining(["room", "teacher"]));
    expect(plan.conflicts[0].label).toContain(busy.groupName);
    expect(plan.freeRooms.length).toBeGreaterThan(0);
    let err: { status: number; details?: unknown } | null = null;
    try { admin.send("POST", "/lessons", { groupId: other.id, date: busy.date, start: busy.start, end: busy.end, roomId: busy.roomId, teacherId: busy.teacherId }); } catch (e) { err = e as never; }
    expect(err?.status).toBe(409);
    expect(Array.isArray(err?.details)).toBe(true);
  });
});

describe("sectioned reports", () => {
  it("uses one period and branch filter, and respects role permissions", () => {
    const admin = as("admin.demo"), m = as("manager.demo"), d = as("director.demo");
    const q = { from: daysAgo(30), to: today() };
    const students = admin.get<{ branchId: string | null; rows: unknown[]; branches: unknown }>("/reports/section", { section: "students", ...q });
    expect(students.branchId).toBe(admin.s.user.branchId);
    expect(students.branches).toBeNull();
    expect(admin.get<{ cards: unknown[] }>("/reports/section", { section: "payments", ...q }).cards.length).toBeGreaterThan(0);
    expect(status(() => admin.get("/reports/section", { section: "attendance", ...q }))).toBe(403);
    expect(d.get<{ cards: unknown[] }>("/reports/section", { section: "payments", ...q }).cards.length).toBeGreaterThan(0);
    expect(status(() => m.get("/reports/section", { section: "payments", ...q }))).toBe(403);
    expect(status(() => as("teacher.demo").get("/reports/section", { section: "payments", ...q }))).toBe(403);
    const att = m.get<{ branches: { rows: { branchId: string }[] } | null }>("/reports/section", { section: "attendance", ...q });
    expect(att.branches?.rows.length).toBeGreaterThan(1);
    const one = m.get<{ branchId: string }>("/reports/section", { section: "attendance", ...q, branchId: "b-yun" });
    expect(one.branchId).toBe("b-yun");
    expect(d.get<{ missingSource?: string }>("/reports/section", { section: "expenses", ...q }).missingSource).toBeTruthy();
    expect(status(() => d.get("/reports/section", { section: "payments", from: today(), to: daysAgo(3) }))).toBe(422);
  });
});

describe("self-service administration", () => {
  it("lets the director manage users, roles, branches, billing rules and payment methods", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const created = d.send<{ temporaryPassword: string }>("POST", "/users", { username: "new.admin", fullName: "Yangi Admin", role: "admin", branchId: "b-sam" });
    expect(created.temporaryPassword).toBeTruthy();
    expect(status(() => d.send("POST", "/users", { username: "x.admin", fullName: "X", role: "admin" }))).toBe(422);
    const roles = d.get<Record<string, string[]>>("/roles");
    d.send("PUT", "/roles/admin", { permissions: roles.admin.filter((p) => p !== "reports.branch") });
    expect(status(() => admin.get("/dashboards/admin"))).toBe(403);
    d.send("PUT", "/billing-settings", { graceDays: 10 });
    expect(d.get<{ graceDays: number }>("/billing-settings").graceDays).toBe(10);
    expect(status(() => d.send("PUT", "/billing-settings", { calendarDueDay: 31 }))).toBe(422);
    expect(status(() => admin.send("PUT", "/billing-settings", { graceDays: 1 }))).toBe(403);
    expect(status(() => admin.send("POST", "/payment-methods", { name: "Uzum Bank" }))).toBe(403);
    const m = d.send<{ id: string }>("POST", "/payment-methods", { name: "Uzum Bank" });
    expect(admin.get<{ id: string }[]>("/payment-methods").some((x) => x.id === m.id)).toBe(true);
    d.send("POST", "/branches", { code: "NAM", name: "Namangan", workingHours: { start: "09:00", end: "19:00", days: [1, 2, 3, 4, 5] } });
    expect(status(() => d.send("POST", "/branches", { code: "nam", name: "Dup" }))).toBe(409);
    const audit = d.get<Paged<{ action: string }>>("/audit", { pageSize: 100 });
    expect(audit.items.map((a) => a.action)).toEqual(expect.arrayContaining(["user.create", "role.update", "billing.update", "payment-method.create", "branch.create"]));
  });
});

describe("roles v2.4: branch isolation, manager prices, holidays in moves", () => {
  it("never lets the Yunusobod administrator find, open or export a Chilonzor student", () => {
    const chi = as("admin.demo"), yun = as("admin2.demo");
    const s = chi.get<Paged<StudentRow>>("/students").items[0];
    expect(status(() => yun.get(`/students/${s.id}`))).toBe(403);
    expect(status(() => yun.get(`/students/${s.id}/account`))).toBe(403);
    expect(yun.get<{ id: string }[]>("/search", { q: s.lastName }).some((h) => h.id === s.id)).toBe(false);
    expect(yun.get<Paged<StudentRow>>("/students", { pageSize: 500, branchId: "b-chi" }).items.some((x) => x.id === s.id)).toBe(false);
    const rep = yun.get<{ rows: { id?: string; studentId?: string }[] }>("/reports/section", { section: "students", from: daysAgo(400), to: today(), branchId: "b-chi" });
    expect(JSON.stringify(rep.rows)).not.toContain(s.code);
    expect(status(() => yun.send("POST", "/payments", { studentId: s.id, amount: 1000, methodId: "pm-cash" }))).toBe(403);
  });
  it("lets the director change a course price; the manager and the administrator cannot (v2.7)", () => {
    const d = as("director.demo"), m = as("manager.demo"), admin = as("admin.demo");
    const c = d.get<{ id: string; monthlyFee: number }[]>("/courses")[0];
    d.send("PATCH", `/courses/${c.id}`, { monthlyFee: c.monthlyFee + 10_000, priceFrom: today() });
    expect(d.get<{ id: string; monthlyFee: number }[]>("/courses").find((x) => x.id === c.id)!.monthlyFee).toBe(c.monthlyFee + 10_000);
    expect(status(() => m.send("PATCH", `/courses/${c.id}`, { monthlyFee: 1 }))).toBe(403);
    expect(status(() => admin.send("PATCH", `/courses/${c.id}`, { monthlyFee: 1 }))).toBe(403);
    // The manager still edits the academic side of a course.
    m.send("PATCH", `/courses/${c.id}`, { totalLessons: 80 });
    expect(d.get<{ id: string; totalLessons: number }[]>("/courses").find((x) => x.id === c.id)!.totalLessons).toBe(80);
  });
  it("a course the manager creates has no price until the director sets one; enrolment waits for it", () => {
    const d = as("director.demo"), m = as("manager.demo");
    const c = m.send<{ id: string; monthlyFee?: number }>("POST", "/courses", { name: "Robototexnika", totalLessons: 48, durationMonths: 6, lessonMinutes: 90 });
    expect(c.monthlyFee).toBeUndefined();
    const g = m.send<{ group: { id: string } }>("POST", "/groups", { name: "Robot-1", courseId: c.id, branchId: "b-chi", teacherId: "t-sobirov", roomId: d.get<{ id: string; branchId: string }[]>("/rooms").find((r) => r.branchId === "b-chi")!.id, capacity: 10, startDate: today(), days: [1], startTime: "20:00", durationMinutes: 60, ignoreConflicts: true }).group;
    const sid = m.get<Paged<StudentRow>>("/students", { branchId: "b-chi" }).items[0].id;
    expect(status(() => m.send("POST", "/enrollments", { studentId: sid, groupId: g.id }))).toBe(422);
    d.send("PATCH", `/courses/${c.id}`, { monthlyFee: 400_000 });
    expect(status(() => m.send("POST", "/enrollments", { studentId: sid, groupId: g.id }))).toBe(200);
  });
  it("moves a weekly series across a holiday: the holiday date is closed, later weeks move", () => {
    const director = as("director.demo"), d = as("manager.demo");
    const future = d.get<LessonRow[]>("/lessons", { from: today(), to: iso(new Date(Date.now() + 70 * 86400000)) }).filter((l) => l.seriesId && l.status === "scheduled" && !l.attendanceTaken && l.date > today());
    const first = future[0];
    const series = future.filter((l) => l.seriesId === first.seriesId).sort((a, b) => a.date.localeCompare(b.date));
    expect(series.length).toBeGreaterThan(2);
    const shifted = (iso_: string) => { const x = new Date(`${iso_}T00:00:00`); x.setDate(x.getDate() + 1); return iso(x); };
    // A holiday on the day the second lesson moves to.
    director.send("POST", "/holidays", { date: shifted(series[1].date), name: "TEST bayram", branchId: null });
    const fresh = d.get<LessonRow[]>("/lessons", { from: today(), to: iso(new Date(Date.now() + 70 * 86400000)) }).filter((l) => l.seriesId === first.seriesId && l.status === "scheduled").sort((a, b) => a.date.localeCompare(b.date));
    const r = d.send<{ changed: number; holidays: number }>("PATCH", `/lessons/${fresh[0].id}`, { date: shifted(fresh[0].date), scope: "following", ignoreConflicts: true });
    expect(r.changed).toBe(fresh.length);
    expect(r.holidays).toBe(1);
    const moved = d.get<LessonRow[]>("/lessons", { from: today(), to: iso(new Date(Date.now() + 80 * 86400000)) }).filter((l) => fresh.some((f) => f.id === l.id));
    expect(moved.filter((l) => l.status === "cancelled").length).toBe(1);
    expect(moved.filter((l) => l.status === "scheduled").length).toBe(fresh.length - 1);
  });
  it("still names the affected date, time and resource for a real conflict", () => {
    const d = as("manager.demo");
    const ls = d.get<LessonRow[]>("/lessons", { from: today(), to: iso(new Date(Date.now() + 14 * 86400000)) }).filter((l) => l.status === "scheduled" && l.date > today());
    const a = ls[0], b = ls.find((l) => l.date === a.date && l.roomId !== a.roomId && l.groupId !== a.groupId && (l.start >= a.end || l.end <= a.start));
    if (!b) return;
    const plan = d.send<{ conflicts: { kind: string; date: string; start: string; label: string }[] }>("POST", "/lessons/plan", { lessonId: b.id, date: a.date, start: a.start, end: a.end, roomId: a.roomId, scope: "one" });
    const c = plan.conflicts.find((x) => x.kind === "room")!;
    expect(c).toMatchObject({ date: a.date, start: a.start });
    expect(c.label).toContain(a.roomName);
  });
});

describe("roles v2.5: the director watches money and the timetable", () => {
  it("lets the director read payments, debts and lessons of every branch", () => {
    const d = as("director.demo");
    expect(new Set(d.get<PaymentsPage>("/payments", { pageSize: 500 }).items.map((p) => p.branchId)).size).toBeGreaterThan(1);
    expect(d.get<DebtsPage>("/debts", { pageSize: 5 }).items.length).toBeGreaterThan(0);
    expect(new Set(d.get<LessonRow[]>("/lessons", { from: daysAgo(7), to: today() }).map((l) => l.branchId)).size).toBeGreaterThan(1);
  });
  it("refuses new payments and every timetable write from the director", () => {
    const d = as("director.demo"), admin = as("admin.demo");
    const s = admin.get<DebtsPage>("/debts", { pageSize: 1 }).items[0];
    for (const p of ["payments.write", "lessons.write", "groups.write"]) expect(d.s.permissions).not.toContain(p);
    expect(status(() => d.send("POST", "/payments", { studentId: s.studentId, amount: 1000, methodId: "pm-cash" }))).toBe(403);
    expect(status(() => d.send("POST", "/students", { lastName: "TEST", firstName: "Dir", phone: "+998 90 555 44 33", enrollments: [{ groupId: "g-a1b", startDate: today() }], firstPayment: { amount: 1000, methodId: "pm-cash" } }))).toBe(403);
    const l = d.get<LessonRow[]>("/lessons", { from: today(), to: iso(new Date(Date.now() + 7 * 86400000)) }).find((x) => x.status === "scheduled")!;
    expect(status(() => d.send("PATCH", `/lessons/${l.id}`, { start: "08:00" }))).toBe(403);
    expect(status(() => d.send("POST", `/lessons/${l.id}/cancel`, { reason: "x" }))).toBe(403);
    expect(status(() => d.send("POST", "/lessons", { groupId: l.groupId, date: l.date, start: "08:00", end: "09:00", roomId: l.roomId }))).toBe(403);
    expect(status(() => d.send("PUT", `/groups/${l.groupId}/schedule`, { days: [1], startTime: "10:00", endTime: "11:30", roomId: l.roomId }))).toBe(403);
    expect(status(() => d.send("PUT", "/roles/director", { permissions: [...d.s.permissions, "payments.write"] }))).toBe(422);
  });
  it("lets the administrator take payments in their branch and the manager create lessons", () => {
    const admin = as("admin.demo"), m = as("manager.demo");
    const s = admin.get<DebtsPage>("/debts", { pageSize: 1 }).items[0];
    expect(admin.send<{ payment: PaymentRow }>("POST", "/payments", { studentId: s.studentId, amount: 1000, methodId: "pm-cash" }).payment.branchId).toBe("b-chi");
    const g = m.get<{ id: string; roomId: string; branchId: string }[]>("/groups").find((x) => x.branchId === "b-yun")!;
    const date = iso(new Date(Date.now() + 9 * 86400000));
    const r = m.send<{ id: string }>("POST", "/lessons", { groupId: g.id, date, start: "08:00", end: "09:00", roomId: g.roomId, ignoreConflicts: true });
    expect(r.id).toBeTruthy();
  });
});

describe("monthly report loads in steps", () => {
  it("returns totals without rows first, then one sheet on demand, matching the full report", () => {
    const m = as("director.demo");
    const month = monthsAgo(1);
    const full = m.get<{ report: MonthlyReport }>("/accounting/monthly", { month, branchId: "b-chi" }).report;
    const sum = m.get<{ report: MonthlyReport }>("/accounting/monthly", { month, branchId: "b-chi", summary: "1" }).report;
    expect(sum.totals).toEqual(full.totals);
    expect(sum.sheets.every((s) => s.rows.length === 0)).toBe(true);
    expect(sum.sheets.map((s) => s.rowCount)).toEqual(full.sheets.map((s) => s.rows.length));
    const debts = m.get<MonthlyReport["sheets"][number]>("/accounting/monthly/04", { month, branchId: "b-chi" });
    expect(debts.rows.reduce((t, r) => t + Number(r.closing), 0)).toBe(full.totals.debt);
    expect(debts.rows.every((r) => typeof r.studentId === "string")).toBe(true);
    const pays = m.get<MonthlyReport["sheets"][number]>("/accounting/monthly/03", { month, branchId: "b-chi" });
    expect(pays.rows.reduce((t, r) => t + Number(r.amount), 0)).toBe(full.totals.net);
    expect(status(() => as("teacher.demo").get("/accounting/monthly/04", { month }))).toBe(403);
  });
});

describe("learning materials removed (v2.6)", () => {
  it("no longer serves materials, keeps the stored records and gives Kurslarim the group schedule", () => {
    const st = as("student.demo");
    const p = st.get<StudentProgress>(`/students/${st.s.user.personId}/progress`);
    expect(p.courses.length).toBeGreaterThan(0);
    expect(p.courses[0].schedule?.days.length).toBeGreaterThan(0);
    expect(status(() => st.get(`/courses/${p.courses[0].enrollment.courseId}/materials`))).toBe(404);
    expect(status(() => as("director.demo").send("POST", `/courses/${p.courses[0].enrollment.courseId}/materials`, { title: "x", url: "https://x.uz" }))).toBe(404);
  });
});

describe("attendance journal (v2.7): manager reads every branch, nobody else gets a second marking path", () => {
  it("lists one row per lesson across branches with taken / missing / not started and absences", () => {
    const m = as("manager.demo");
    const j = m.get<AttendanceJournal>("/attendance/journal", { from: daysAgo(14), to: today() });
    expect(new Set(j.rows.map((r) => r.branchId)).size).toBeGreaterThan(1);
    expect(j.rows.every((r) => ["taken", "missing", "not_started"].includes(r.status))).toBe(true);
    const taken = j.rows.filter((r) => r.status === "taken");
    expect(taken.length).toBeGreaterThan(0);
    expect(taken.every((r) => typeof r.absent === "number")).toBe(true);
    expect(j.rows.filter((r) => r.status !== "taken").every((r) => r.absent === null)).toBe(true);
    expect(j.rows.some((r) => r.date < today() && r.status === "not_started")).toBe(false);
    expect(j.totals.lessons).toBe(j.rows.length);
    expect(JSON.stringify(j)).not.toMatch(MONEY);
  });
  it("defaults to today and filters by branch and group", () => {
    const m = as("manager.demo");
    const j = m.get<AttendanceJournal>("/attendance/journal");
    expect(j.from).toBe(j.to);
    expect(j.rows.every((r) => r.date === j.from)).toBe(true);
    const yun = m.get<AttendanceJournal>("/attendance/journal", { from: daysAgo(14), to: today(), branchId: "b-yun" });
    expect(yun.rows.length).toBeGreaterThan(0);
    expect(yun.rows.every((r) => r.branchId === "b-yun")).toBe(true);
    const one = m.get<AttendanceJournal>("/attendance/journal", { from: daysAgo(14), to: today(), groupId: "g-a1" });
    expect(one.rows.every((r) => r.groupId === "g-a1")).toBe(true);
    expect(status(() => m.get("/attendance/journal", { from: daysAgo(90), to: today() }))).toBe(422);
  });
  it("opens the lesson roster read-only for the manager and refuses saving", () => {
    const m = as("manager.demo");
    const row = m.get<AttendanceJournal>("/attendance/journal", { from: daysAgo(14), to: today() }).rows.find((r) => r.status === "taken")!;
    const sheet = m.get<LessonSheet>(`/lessons/${row.lessonId}/sheet`);
    expect(sheet.editable).toBe(false);
    expect(status(() => m.send("PUT", `/lessons/${row.lessonId}/sheet`, { records: sheet.records, topic: "", homework: "" }))).toBe(403);
  });
  it("refuses the journal to administrators and teachers", () => {
    expect(status(() => as("admin.demo").get("/attendance/journal"))).toBe(403);
    expect(status(() => as("teacher.demo").get("/attendance/journal"))).toBe(403);
    expect(as("director.demo").get<AttendanceJournal>("/attendance/journal").rows).toBeDefined();
  });
});

describe("default names follow the interface language; typed names stay as typed (v2.7)", () => {
  afterEach(() => setLang("uz"));
  it("shows default payment methods and NNN-xona rooms in Russian, and stores the Uzbek default", () => {
    const d = as("director.demo");
    setLang("ru");
    const methods = d.get<{ id: string; name: string }[]>("/payment-methods");
    expect(methods.find((m) => m.id === "pm-cash")!.name).toBe("Наличные");
    expect(methods.find((m) => m.id === "pm-bank")!.name).toBe("Банковский перевод");
    expect(methods.find((m) => m.id === "pm-click")!.name).toBe("Click");
    const room = d.get<{ id: string; name: string }[]>("/rooms").find((r) => r.id === "r-101")!;
    expect(room.name).toBe("Кабинет 101");
    expect(JSON.stringify(d.get("/lessons", { from: daysAgo(7), to: today() }))).not.toMatch(/\d-xona/);
    // saving the form unchanged keeps the stored default, not its translation
    d.send("PATCH", "/rooms/r-101", { name: "Кабинет 101", capacity: 15 });
    setLang("uz");
    expect(d.get<{ id: string; name: string }[]>("/rooms").find((r) => r.id === "r-101")!.name).toBe("101-xona");
    expect(d.get<{ id: string; name: string }[]>("/payment-methods").find((m) => m.id === "pm-cash")!.name).toBe("Naqd pul");
  });
  it("never translates a name someone typed", () => {
    const d = as("director.demo");
    d.send("PATCH", "/rooms/r-102", { name: "Katta zal" });
    setLang("ru");
    expect(d.get<{ id: string; name: string }[]>("/rooms").find((r) => r.id === "r-102")!.name).toBe("Katta zal");
  });
});
