/**
 * In-browser mock of the centralized Kingdom Education backend (LMS part).
 *
 * Implements every endpoint in `src/api/endpoints.ts`, persists to localStorage
 * (the ONLY module allowed to), and applies the role matrix + data scoping so
 * the demo behaves like the real system. This is a UI simulation, not security.
 * Business rules: docs/BUSINESS_RULES.md. Contract: docs/API_CONTRACTS.md.
 */
import { BRANCH_PINNED, DEFAULT_ROLE_PERMISSIONS, LOCKED_GRANTS, PERMISSIONS, ROLES, effectivePermissions, isLocked as roleLocked, type Permission, type Role } from "@/app/permissions";
import type { AttendanceJournal, AttendanceJournalRow, LessonSheet,
  PlanCheck,
  AdminDashboard, AdminReport, AttendanceRecord, BillingSettings, BranchReport, Conflict, ConflictKind, DebtRow, Discount, Enrollment, FinanceSummary, Group, GroupRow,
  Lesson, LessonRow, MonthlyReport, MonthlyReportSummary, NetworkReport, Paged, Payment, PaymentRow, Person, ReportCard, ReportSectionKey, SectionReport, Session, SheetColumn, SheetRow,
  Student, StudentAccount, StudentProgress, StudentRow,
  TeacherReport, TeacherRow, User,
  AccountingMonthly,
} from "@/api/contracts";
import { ApiError } from "@/api/client";
import { addDaysIso, currentVersion, monthOf, prevMonth, tashkentNowHm, tashkentTodayIso } from "@/domain/billing";
import { buildMonthlyReport } from "./accounting";
import { accountOf, invalidateLedger, signed, summaryOf } from "./ledger";
import { addDays, addMinutes, buildSeed, isoDate, isoWeekday, MOCK_DB_VERSION, type MockDb } from "./seed";

import { getLang, tl, tmap } from "@/lib/i18n";
const STORAGE_KEY = "kingdom-lms-mock-db";
let db: MockDb | null = null;

function store(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
function getDb(): MockDb {
  if (db) return db;
  try {
    const raw = store()?.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as MockDb) : null;
    if (parsed && migrate(parsed)) return (db = parsed);
  } catch { /* corrupted storage: reseed */ }
  return (db = buildSeed());
}
/** Upgrades a stored demo database in place so existing records (attendance, grades, payments…) survive. */
function migrate(data: MockDb): boolean {
  if (data.version === MOCK_DB_VERSION) return true;
  if (![3, 4, 5, 6, 7].includes(data.version)) return false;
  if (data.version === 3) {
    // v4 (pilot 2026-12-02): attendance reporting is its own permission; payment methods no longer require a transaction number.
    (["director", "manager"] as const).forEach((r) => { const p = data.rolePermissions[r]; if (p && !p.includes("attendance.read")) p.push("attendance.read"); });
    data.paymentMethods = data.paymentMethods.map(({ id, name, active }) => ({ id, name, active }));
  }
  // v5: weekly series. Lessons that follow their group's pattern join the series of that weekday; others are one-time.
  data.lessons.forEach((l) => {
    if (l.seriesId !== undefined) return;
    const g = data.groups.find((x) => x.id === l.groupId);
    const wd = isoWeekday(new Date(`${l.date}T00:00:00`));
    l.seriesId = g && g.days.includes(wd) && l.start === g.startTime ? `s-${g.id}-${wd}` : null;
  });
  // v6 (2026-12-02, roles v2.4): managers read payments/debts and manage courses; administrators lose corrections and
  // organization settings; teachers only take attendance; directors may correct attendance. Records are untouched.
  if (data.version < 6) {
    (["manager", "admin", "teacher", "student"] as const).forEach((r) => { data.rolePermissions[r] = [...DEFAULT_ROLE_PERMISSIONS[r]]; });
    const d = data.rolePermissions.director; if (d && !d.includes("attendance.write")) d.push("attendance.write");
    // Accounting workbook v2 (6 sheets): rebuild stored reports so every version exports the same structure.
    data.reports.forEach((r) => Object.assign(r, buildMonthlyReport(data, r.month, r.branchId)));
  }
  // v7 (2026-12-02, roles v2.5): the director no longer takes payments or edits the timetable/groups.
  if (data.version < 7) { const d = data.rolePermissions.director; if (d) data.rolePermissions.director = d.filter((p) => !roleLocked("director", p)); }
  // v8 (2026-12-03, roles v2.7): the manager has no finance (payments, debts, prices, financial reports).
  if (data.version < 8) { const m = data.rolePermissions.manager; if (m) data.rolePermissions.manager = m.filter((p) => !roleLocked("manager", p)); }
  data.version = MOCK_DB_VERSION;
  try { store()?.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* keep in memory */ }
  return true;
}
function persist() { invalidateLedger(); try { store()?.setItem(STORAGE_KEY, JSON.stringify(getDb())); } catch { /* quota: keep in memory */ } }

/** Restores the seed. Exposed for the login page's "reset demo" link and for tests. */
export function resetMockDb(now?: Date) { db = buildSeed(now); invalidateLedger(); try { store()?.removeItem(STORAGE_KEY); } catch { /* ignore */ } }

const fail = (status: number, message: string, details?: unknown): never => { throw new ApiError(status, message, details); };
const clone = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const nextId = (prefix: string) => `${prefix}-${(getDb().seq += 1)}`;
const todayIso = () => tashkentTodayIso();
const nowHm = () => tashkentNowHm();
const fullName = (p: Person) => `${p.lastName} ${p.firstName}`.trim();
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
const MONTHS = tmap(["Yan", "Fev", "Mar", "Apr", "May", "Iyun", "Iyul", "Avg", "Sen", "Okt", "Noy", "Dek"]);
const MONTHS_FULL = tmap(["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"]);
const MONTHS_GEN = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const monthLabel = (ym: string) => `${MONTHS_FULL[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const money = (v: number) => tl("{0} so'm", String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " "));

// ---- context & permissions ------------------------------------------------------
type Ctx = { user: User; perms: Set<Permission> };
function context(token?: string): Ctx {
  const user = token?.startsWith("mock-") ? getDb().users.find((u) => u.id === token.slice(5) && u.active) : undefined;
  if (!user) return fail(401, tl("Sessiya tugagan. Qaytadan kiring."));
  return { user, perms: new Set(effectivePermissions(user.role, getDb().rolePermissions[user.role] ?? [])) };
}
const can = (ctx: Ctx, ...perms: Permission[]) => perms.some((p) => ctx.perms.has(p));
const need = (ctx: Ctx, ...perms: Permission[]) => { if (!can(ctx, ...perms)) fail(403, tl("Bu amal uchun huquqingiz yo'q.")); };
const isRole = (ctx: Ctx, ...roles: Role[]) => roles.includes(ctx.user.role);

/** Branch the caller may see: administrators are pinned to their branch; directors and managers see all (or the one they ask for). */
function branchScope(ctx: Ctx, requested?: unknown): string | null {
  if (BRANCH_PINNED.includes(ctx.user.role) || isRole(ctx, "teacher", "student")) return ctx.user.branchId;
  return typeof requested === "string" && requested ? requested : null;
}
const inBranch = (scope: string | null, branchId: string) => !scope || scope === branchId;

function teacherGroupIds(ctx: Ctx) { return new Set(getDb().groups.filter((g) => g.teacherId === ctx.user.personId).map((g) => g.id)); }
function studentGroupIds(studentId: string) { return new Set(getDb().enrollments.filter((e) => e.studentId === studentId && e.status !== "terminated").map((e) => e.groupId)); }

/** Groups the caller may read. */
function visibleGroups(ctx: Ctx, branch?: unknown): Group[] {
  const data = getDb();
  if (isRole(ctx, "teacher")) { const own = teacherGroupIds(ctx); return data.groups.filter((g) => own.has(g.id)); }
  if (isRole(ctx, "student")) { const own = studentGroupIds(ctx.user.personId ?? ""); return data.groups.filter((g) => own.has(g.id)); }
  need(ctx, "academic.read", "students.read");
  const scope = branchScope(ctx, branch);
  return data.groups.filter((g) => inBranch(scope, g.branchId));
}
function canSeeStudent(ctx: Ctx, studentId: string) {
  const data = getDb();
  if (isRole(ctx, "student")) return ctx.user.personId === studentId;
  if (isRole(ctx, "teacher")) { const own = teacherGroupIds(ctx); return data.enrollments.some((e) => e.studentId === studentId && own.has(e.groupId)); }
  if (!can(ctx, "students.read")) return false;
  const s = data.students.find((x) => x.id === studentId);
  return !!s && inBranch(branchScope(ctx), s.branchId);
}

function audit(ctx: Ctx, action: string, entity: string, entityId: string, details: string) {
  getDb().audit.unshift({ id: nextId("au"), at: new Date().toISOString(), userId: ctx.user.id, userName: ctx.user.fullName, action, entity, entityId, details });
  if (getDb().audit.length > 2000) getDb().audit.length = 2000;
}

// ---- finance redaction -------------------------------------------------------------
/** Keys that carry money. Removed from every response for callers without finance access. */
const FINANCE_KEYS = new Set(["monthlyFee", "priceHistory", "billing", "account", "finance"]);
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([k]) => !FINANCE_KEYS.has(k)).map(([k, v]) => [k, redact(v)]));
  return value;
}

// ---- default names in the reader's language (v2.7) -----------------------------------------
/**
 * Names the system set up itself — the five payment methods and rooms named "101-xona" — are shown in the
 * current language ("Наличные", "Кабинет 101"). A name someone typed is stored data and stays as typed.
 * Writes map a shown default back (storedName), so saving a form unchanged never stores the translation.
 */
const DEFAULT_NAMES = ["Naqd pul", "Plastik karta (Uzcard/Humo)", "Bank o'tkazmasi"];
const ROOM_DEFAULT = /^(\d+)-xona$/;
const NAME_KEYS = new Set(["name", "roomName", "methodName", "method"]);
export function localName(name: string): string {
  if (DEFAULT_NAMES.includes(name)) return tl(name);
  const m = ROOM_DEFAULT.exec(name);
  return m ? tl("{0}-xona", m[1]) : name;
}
function storedName(name: unknown): unknown {
  if (typeof name !== "string") return name;
  const t = name.trim();
  const known = DEFAULT_NAMES.find((d) => tl(d) === t);
  if (known) return known;
  const [pre, post] = tl("{0}-xona", "#").split("#");
  if (t.startsWith(pre) && t.endsWith(post) && /^\d+$/.test(t.slice(pre.length, t.length - post.length))) return `${t.slice(pre.length, t.length - post.length)}-xona`;
  return name;
}
function localizeNames(value: unknown): unknown {
  if (getLang() === "uz") return value;
  if (Array.isArray(value)) return value.map(localizeNames);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === "string" && NAME_KEYS.has(k) ? localName(v) : localizeNames(v)]));
  return value;
}

// ---- attendance hiding (pilot: administrators do not see attendance) ----------------------
const ATTENDANCE_NULL = new Set(["attendanceRate", "attendanceRate7d", "attendanceOnTime"]);
const ATTENDANCE_EMPTY = new Set(["missingAttendance", "atRisk"]);
/** Staff without `attendance.read` get attendance figures as null/empty (shapes stay valid). Teachers and students read their own. */
function hideAttendance(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(hideAttendance);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ATTENDANCE_NULL.has(k) ? null : ATTENDANCE_EMPTY.has(k) ? [] : hideAttendance(v)]));
  return value;
}

// ---- month locking -------------------------------------------------------------------
function latestReport(month: string, branchId: string | null = null) {
  return getDb().reports.filter((r) => r.month === month && r.branchId === branchId).sort((a, b) => b.version - a.version)[0];
}
const isLocked = (date: string) => { const r = latestReport(monthOf(date)); return !!r && (r.status === "approved" || r.status === "archived"); };
function assertOpen(date: string) {
  if (isLocked(date)) fail(409, tl("{0} hisoboti tasdiqlangan — bu oyga o'zgartirish kiritib bo'lmaydi. Direktor \"Tuzatish versiyasi\"ni ochishi kerak.", monthLabel(monthOf(date))));
}

// ---- derived data -------------------------------------------------------------------
const byId = <T extends { id: string }>(xs: T[], id: string) => xs.find((x) => x.id === id);
function lessonRow(l: Lesson): LessonRow {
  const data = getDb();
  const g = byId(data.groups, l.groupId);
  const t = byId(data.teachers, l.teacherId);
  return { ...l, groupName: g?.name ?? "—", courseName: byId(data.courses, l.courseId)?.name ?? "—", teacherName: t ? fullName(t) : "—", roomName: byId(data.rooms, l.roomId)?.name ?? "—",
    studentCount: data.enrollments.filter((e) => e.groupId === l.groupId && e.status === "active").length };
}
const attended = (r: AttendanceRecord) => r.mark === "present" || r.mark === "late";
function recordsWhere(filter: (l: Lesson, r: AttendanceRecord) => boolean) {
  const data = getDb(); const out: AttendanceRecord[] = [];
  data.lessons.forEach((l) => (data.attendance[l.id] ?? []).forEach((r) => { if (filter(l, r)) out.push(r); }));
  return out;
}
function rate(records: AttendanceRecord[]) { const counted = records.filter((r) => r.mark !== "excused"); return pct(counted.filter(attended).length, counted.length); }
function gradesOf(records: AttendanceRecord[]) { return avg(records.map((r) => r.grade).filter((g): g is number => g !== null)); }

function studentRow(s: Student, withAccount = false): StudentRow {
  const data = getDb();
  const active = data.enrollments.filter((e) => e.studentId === s.id && (e.status === "active" || e.status === "frozen"));
  const recs = recordsWhere((_, r) => r.studentId === s.id);
  const row: StudentRow = { ...s, activeCourses: active.filter((e) => e.status === "active").length, groupNames: active.map((e) => byId(data.groups, e.groupId)?.name ?? "—"), attendanceRate: rate(recs), averageGrade: gradesOf(recs) };
  if (withAccount) row.account = summaryOf(accountOf(data, s.id, todayIso()));
  return row;
}
function groupRow(g: Group): GroupRow {
  const data = getDb(); const t = byId(data.teachers, g.teacherId);
  return { ...g, courseName: byId(data.courses, g.courseId)?.name ?? "—", teacherName: t ? fullName(t) : "—", roomName: byId(data.rooms, g.roomId)?.name ?? "—",
    enrolled: data.enrollments.filter((e) => e.groupId === g.id && e.status === "active").length,
    attendanceRate: rate(recordsWhere((l) => l.groupId === g.id)) };
}
function weeklyHours(teacherId: string) {
  return getDb().groups.filter((g) => g.teacherId === teacherId && g.status === "active").reduce((s, g) => s + (g.days.length * g.durationMinutes) / 60, 0);
}
function teacherRow(t: MockDb["teachers"][number]): TeacherRow {
  const data = getDb();
  const lessons = data.lessons.filter((l) => l.teacherId === t.id && l.status === "done");
  return { ...t, groups: data.groups.filter((g) => g.teacherId === t.id && g.status === "active").length, weeklyHours: weeklyHours(t.id), attendanceOnTime: pct(lessons.filter((l) => l.attendanceTaken).length, lessons.length) };
}

// ---- schedule rules ----------------------------------------------------------------------
const holidayOn = (date: string, branchId: string) => getDb().holidays.find((h) => h.date === date && (h.branchId === null || h.branchId === branchId));
function assertWorkingTime(branchId: string, date: string | null, start: string, end: string, opts: { holidays?: boolean } = {}) {
  const b = byId(getDb().branches, branchId);
  if (!b) return;
  const wh = b.workingHours;
  if (start < wh.start || end > wh.end) fail(422, tl("{0} filiali ish vaqtidan tashqarida ({1}–{2}).", b.name, wh.start, wh.end));
  if (date) {
    if (!wh.days.includes(isoWeekday(new Date(`${date}T00:00:00`)))) fail(422, tl("{0} filiali bu kuni ishlamaydi.", b.name));
    const h = opts.holidays === false ? undefined : holidayOn(date, branchId);
    if (h) fail(422, tl("Bu kun bayram: {0}.", h.name));
  }
}
const overlaps = (a: { date: string; start: string; end: string }, b: { date: string; start: string; end: string }) => a.date === b.date && a.start < b.end && b.start < a.end;
function conflictsFor(candidate: Pick<Lesson, "date" | "start" | "end" | "teacherId" | "roomId" | "groupId"> & { id?: string }): Conflict[] {
  const data = getDb(); const out: Conflict[] = [];
  const room = byId(data.rooms, candidate.roomId);
  data.lessons.forEach((l) => {
    if (l.id === candidate.id || l.status === "cancelled" || !overlaps(l, candidate)) return;
    const kinds: ConflictKind[] = [];
    if (l.teacherId === candidate.teacherId) kinds.push("teacher");
    if (l.roomId === candidate.roomId && !room?.online) kinds.push("room");
    if (l.groupId === candidate.groupId) kinds.push("group");
    const r = lessonRow(l);
    kinds.forEach((kind) => out.push({ kind, lessonId: l.id, label: `${r.groupName} · ${r.teacherName} · ${r.roomName} · ${l.start}–${l.end}`, date: l.date, start: l.start, end: l.end }));
  });
  return out;
}
/** Lessons for a group's weekly pattern; days off and holidays are skipped. One series per weekday. */
function generateLessons(group: Group, from: string, weeks = 12) {
  const out: Lesson[] = [];
  const series = new Map<number, string>();
  const seriesOf = (wd: number) => { if (!series.has(wd)) series.set(wd, nextId("s")); return series.get(wd)!; };
  const end = addDays(new Date(`${from}T00:00:00`), weeks * 7);
  const branch = byId(getDb().branches, group.branchId);
  for (let d = new Date(`${from}T00:00:00`); d < end; d = addDays(d, 1)) {
    if (!group.days.includes(isoWeekday(d))) continue;
    if (branch && !branch.workingHours.days.includes(isoWeekday(d))) continue;
    if (holidayOn(isoDate(d), group.branchId)) continue;
    out.push({ id: nextId("l"), groupId: group.id, courseId: group.courseId, branchId: group.branchId, teacherId: group.teacherId, roomId: group.roomId, date: isoDate(d),
      start: group.startTime, end: addMinutes(group.startTime, group.durationMinutes), topic: "", homework: "", status: "scheduled", cancelReason: "", attendanceTaken: false, seriesId: seriesOf(isoWeekday(d)) });
  }
  return out;
}

// ---- validation -------------------------------------------------------------------------
function required(body: Record<string, unknown>, fields: Record<string, string>) {
  const missing = Object.entries(fields).filter(([k]) => body?.[k] === undefined || body?.[k] === null || String(body[k]).trim() === "").map(([, label]) => label);
  if (missing.length) fail(422, tl("To'ldirilmagan: {0}", missing.join(", ")));
}
const TIME = /^\d{2}:\d{2}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const pick = (src: any, keys: string[]) => Object.fromEntries(keys.filter((k) => src?.[k] !== undefined).map((k) => [k, src[k]]));
function amountOf(v: unknown, label = tl("Summa"), max = 100_000_000) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(422, tl("{0} musbat butun son bo'lishi kerak.", label));
  if (n > max) fail(422, tl("{0} juda katta.", label));
  return n;
}
function discountOf(d: any, fee: number): Discount {
  if (!d || d.kind === "none" || !Number(d.value)) return { kind: "none", value: 0, reason: "" };
  const value = Number(d.value);
  if (d.kind === "percent" && (value <= 0 || value > 100)) fail(422, tl("Chegirma foizi 1 dan 100 gacha bo'lsin."));
  if (d.kind === "amount" && (!Number.isInteger(value) || value <= 0 || value > fee)) fail(422, tl("Chegirma summasi oylik to'lovdan oshmasin."));
  if (!String(d.reason ?? "").trim()) fail(422, tl("Chegirma sababini yozing."));
  return { kind: d.kind, value, reason: String(d.reason).trim() };
}

// ---- simulated month-end scheduler ------------------------------------------------------------
/**
 * Stands in for the backend job that runs at 00:05 on the 1st of every month
 * (docs/API_CONTRACTS.md §Scheduler): it generates a draft accounting report for
 * the month that just ended. On a fresh demo database it also creates an
 * approved report for the month before, so the archive is not empty.
 */
function monthEndTick() {
  const data = getDb();
  const prev = prevMonth(monthOf(todayIso()));
  if (data.monthEndRuns.includes(prev)) return;
  const fresh = data.monthEndRuns.length === 0 && data.reports.length === 0;
  if (fresh) {
    const older = prevMonth(prev);
    const r = createReport(older, null, tl("Avtomatik (oy yakuni)"), true);
    Object.assign(r, { status: "approved", approvedAt: `${monthOf(todayIso())}-01T09:30:00.000Z`, approvedByName: "Yo'ldoshev Anvar" });
    data.monthEndRuns.push(older);
  }
  if (!latestReport(prev)) createReport(prev, null, tl("Avtomatik (oy yakuni)"), true);
  data.monthEndRuns.push(prev);
  persist();
}
function createReport(month: string, branchId: string | null, byName: string, automatic: boolean, supersedes: MonthlyReport | null = null, reason = ""): MonthlyReport {
  const data = getDb();
  const built = buildMonthlyReport(data, month, branchId);
  const report: MonthlyReport = {
    id: `RPT-${month}-${branchId ?? "ALL"}-v${(supersedes?.version ?? 0) + 1}`, month, version: (supersedes?.version ?? 0) + 1, status: "draft", branchId,
    generatedAt: new Date().toISOString(), generatedByName: byName, automatic, approvedAt: null, approvedByName: "", archivedAt: null,
    correctionReason: reason, supersedes: supersedes?.id ?? null, ...built,
  };
  data.reports.push(report);
  return report;
}

// ---- request handling --------------------------------------------------------------------
export type MockRequest = { method: string; path: string; query: Record<string, unknown>; body: any; token?: string };

export function handleMockRequest<T>(req: MockRequest): T {
  const result = route(req);
  let ctx: Ctx | null = null;
  try { ctx = req.token ? context(req.token) : null; } catch { ctx = null; }
  let safe = ctx && !can(ctx, "finance.read") && !isRole(ctx, "student") ? redact(result) : result;
  if (ctx && !can(ctx, "attendance.read") && !isRole(ctx, "teacher", "student")) safe = hideAttendance(safe);
  return clone(localizeNames(safe)) as T;
}

function route({ method, path, query, body, token }: MockRequest): unknown {
  const seg = path.split("?")[0].split("/").filter(Boolean);
  const [res, id, sub] = seg;
  const data = getDb();

  // -- auth (no session needed for login)
  if (res === "auth" && id === "login" && method === "POST") {
    const user = data.users.find((u) => u.username === String(body?.username ?? "").trim());
    if (!user || data.passwords[user.id] !== body?.password) fail(401, tl("Login yoki parol noto'g'ri."));
    if (!user!.active) fail(403, tl("Hisob bloklangan. Direktorga murojaat qiling."));
    user!.lastLoginAt = new Date().toISOString(); persist();
    return session(user!);
  }
  const ctx = context(token);
  monthEndTick();
  if (res === "auth" && id === "me") return session(ctx.user);
  if (res === "auth" && id === "password" && method === "POST") {
    if (data.passwords[ctx.user.id] !== body?.currentPassword) fail(422, tl("Joriy parol noto'g'ri."));
    if (String(body?.newPassword ?? "").length < 8) fail(422, tl("Yangi parol kamida 8 belgidan iborat bo'lsin."));
    data.passwords[ctx.user.id] = body.newPassword; audit(ctx, "password.change", "user", ctx.user.id, ""); persist();
    return { ok: true };
  }

  switch (res) {
    case "search": return search(ctx, String(query.q ?? ""));
    case "branches": return branches(ctx, method, id, body);
    case "holidays": return holidays(ctx, method, id, body);
    case "rooms": return rooms(ctx, method, id, query, body);
    case "courses": return courses(ctx, method, id, sub, query, body);
    case "teachers": return teachers(ctx, method, id, query, body);
    case "students": return students(ctx, method, id, sub, query, body);
    case "enrollments": return enrollmentsRoute(ctx, method, id, sub, query, body);
    case "applications": return applications(ctx, method, id, sub, query, body);
    case "groups": return groupsRoute(ctx, method, id, sub, query, body);
    case "lessons":
      if (method === "POST" && !id) { need(ctx, "lessons.write"); return createLesson(ctx, body); }
      return lessonsRoute(ctx, method, id, sub, query, body);
    case "attendance":
      if (method !== "GET" || id !== "journal") fail(404, tl("Topilmadi"));
      return attendanceJournal(ctx, query);
    case "payments": return paymentsRoute(ctx, method, id, sub, query, body);
    case "adjustments": if (method !== "POST") fail(405, tl("Tuzatishni faqat yangi yozuv sifatida qo'shish mumkin.")); return createAdjustment(ctx, body);
    case "debts": if (method !== "GET") fail(405, tl("Qarz avtomatik hisoblanadi — uni qo'lda o'zgartirib bo'lmaydi.")); return debts(ctx, query);
    case "finance": if (method !== "GET") fail(405, tl("Faqat o'qish uchun.")); return financeSummary(ctx, query);
    case "me":
      if (method !== "GET") fail(405, tl("Faqat o'qish uchun."));
      if (id === "account") { if (!isRole(ctx, "student") || !ctx.user.personId) fail(403, tl("Faqat o'quvchi uchun")); return studentAccountView(ctx.user.personId!); }
      break;
    case "payment-methods": return paymentMethods(ctx, method, id, body);
    case "billing-settings":
      if (method === "GET") { need(ctx, "finance.read", "billing.manage"); return data.billing; }
      need(ctx, "billing.manage");
      return saveBilling(ctx, body);
    case "accounting": return accounting(ctx, method, id, sub, seg[3], query, body);
    case "dashboards": return adminDashboard(ctx, query);
    case "reports": return reports(ctx, id, query);
    case "users": return usersRoute(ctx, method, id, sub, query, body);
    case "roles": {
      if (method === "GET") { need(ctx, "roles.manage", "users.manage"); return data.rolePermissions; }
      need(ctx, "roles.manage");
      if (!(ROLES as readonly string[]).includes(id)) fail(404, tl("Rol topilmadi"));
      const role = id as Role;
      const perms: Permission[] = (body?.permissions ?? []).filter((p: string) => p in PERMISSIONS);
      if (perms.some((p) => roleLocked(role, p))) fail(422, tl("Bu huquqni ushbu rolga berib bo'lmaydi (biznes qoidasi)."));
      const missing = (LOCKED_GRANTS[role] ?? []).filter((p) => !perms.includes(p));
      if (missing.length) fail(422, tl("Direktordan xodimlar va rollarni boshqarish huquqini olib bo'lmaydi."));
      data.rolePermissions[role] = perms; audit(ctx, "role.update", "role", role, perms.join(", ")); persist();
      return data.rolePermissions;
    }
    case "settings":
      if (method === "GET") return data.settings;
      need(ctx, "settings.manage");
      data.settings = { ...data.settings, ...pick(body, ["organizationName", "academicYear", "gradeScale", "attendanceEditDays", "defaultLessonMinutes", "sessionTimeoutMinutes"]) };
      audit(ctx, "settings.update", "settings", "-", ""); persist();
      return data.settings;
    case "audit": {
      need(ctx, "audit.read");
      const q = String(query.q ?? "").toLowerCase();
      const items = data.audit.filter((a) => (!q || `${a.userName} ${a.action} ${a.entity} ${a.details}`.toLowerCase().includes(q)) && (!query.entity || a.entity === query.entity));
      return paged(items, query);
    }
  }
  return fail(404, tl("Mock API bu so'rovni bilmaydi: {0} {1}", method, path));
}

function session(user: User): Session {
  const perms = effectivePermissions(user.role, getDb().rolePermissions[user.role] ?? []);
  return { token: `mock-${user.id}`, user: clone(user), permissions: clone(perms) };
}
function paged<T>(items: T[], query: Record<string, unknown>): Paged<T> {
  const pageSize = Math.min(500, Math.max(1, Number(query.pageSize) || 25));
  const page = Math.max(1, Number(query.page) || 1);
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}

function search(ctx: Ctx, q: string) {
  const term = q.trim().toLowerCase();
  if (term.length < 2 || isRole(ctx, "student")) return [];
  const data = getDb();
  const groups = visibleGroups(ctx);
  const gIds = new Set(groups.map((g) => g.id));
  const studentIds = new Set(data.enrollments.filter((e) => gIds.has(e.groupId)).map((e) => e.studentId));
  const hits = [
    ...data.students.filter((s) => (can(ctx, "students.read") ? canSeeStudent(ctx, s.id) : studentIds.has(s.id))
      && (`${fullName(s)} ${s.phone} ${s.code}`.toLowerCase().includes(term) || (/^[\d\s+()-]{7,}$/.test(term) && s.phone.replace(/\D/g, "").includes(term.replace(/\D/g, "").slice(-9)))))
      .slice(0, 6).map((s) => ({ kind: "student" as const, id: s.id, title: fullName(s), subtitle: `${s.code} · ${s.phone}` })),
    ...groups.filter((g) => g.name.toLowerCase().includes(term)).slice(0, 4).map((g) => { const r = groupRow(g); return { kind: "group" as const, id: g.id, title: g.name, subtitle: `${r.courseName} · ${r.teacherName}` }; }),
  ];
  if (can(ctx, "academic.read")) {
    const scope = branchScope(ctx);
    hits.push(...data.teachers.filter((t) => inBranch(scope, t.branchId) && fullName(t).toLowerCase().includes(term)).slice(0, 3).map((t) => ({ kind: "teacher" as const, id: t.id, title: fullName(t), subtitle: t.subjects.join(", ") })) as never[]);
  }
  return hits;
}

function branches(ctx: Ctx, method: string, id: string | undefined, body: any) {
  const data = getDb();
  if (method === "GET") return data.branches;
  need(ctx, "branches.manage");
  const hours = (wh: any) => {
    if (!wh) return undefined;
    if (!TIME.test(wh.start) || !TIME.test(wh.end) || wh.start >= wh.end) fail(422, tl("Ish vaqti noto'g'ri: boshlanishi tugashidan oldin bo'lsin."));
    if (!Array.isArray(wh.days) || !wh.days.length) fail(422, tl("Kamida bitta ish kunini tanlang."));
    return { start: wh.start, end: wh.end, days: [...wh.days].sort() };
  };
  if (method === "POST") {
    required(body, { name: tl("Nomi"), code: tl("Kod") });
    if (data.branches.some((b) => b.code.toUpperCase() === String(body.code).toUpperCase())) fail(409, tl("Bu filial kodi band."));
    const b = { id: nextId("b"), code: String(body.code).toUpperCase(), name: body.name, address: body.address ?? "", active: true, workingHours: hours(body.workingHours) ?? { start: "08:00", end: "21:00", days: [1, 2, 3, 4, 5, 6] } };
    data.branches.push(b); audit(ctx, "branch.create", "branch", b.id, b.name); persist(); return b;
  }
  const b = byId(data.branches, id ?? "") ?? fail(404, tl("Filial topilmadi"));
  const wh = hours(body?.workingHours);
  Object.assign(b, pick(body, ["name", "address", "active"]), wh ? { workingHours: wh } : {});
  audit(ctx, "branch.update", "branch", b!.id, `${b!.name}${wh ? ` · ${wh.start}–${wh.end}` : ""}`); persist(); return b;
}

/** Holidays: adding one cancels that day's lessons; removing it restores them. */
function holidays(ctx: Ctx, method: string, id: string | undefined, body: any) {
  const data = getDb();
  if (method === "GET") return [...data.holidays].sort((a, b) => a.date.localeCompare(b.date));
  need(ctx, "branches.manage");
  if (method === "POST") {
    required(body, { date: tl("Sana"), name: tl("Nomi") });
    if (!DATE.test(body.date)) fail(422, tl("Sana formati noto'g'ri"));
    const branchId = body.branchId || null;
    if (data.holidays.some((h) => h.date === body.date && (h.branchId === branchId || h.branchId === null))) fail(409, tl("Bu sana allaqachon bayram/dam olish kuni."));
    const h = { id: nextId("h"), date: body.date, name: String(body.name).trim(), branchId };
    data.holidays.push(h);
    const reason = tl("Bayram: {0}", h.name);
    const hit = data.lessons.filter((l) => l.date === h.date && l.status === "scheduled" && (!branchId || l.branchId === branchId));
    hit.forEach((l) => { l.status = "cancelled"; l.cancelReason = reason; });
    audit(ctx, "holiday.create", "holiday", h.id, tl("{0} {1}; {2} dars bekor qilindi", h.date, h.name, hit.length)); persist();
    return { holiday: h, lessonsCancelled: hit.length };
  }
  if (method === "DELETE") {
    const h = byId(data.holidays, id ?? "") ?? fail(404, tl("Topilmadi"));
    data.holidays = data.holidays.filter((x) => x.id !== h!.id);
    const restored = data.lessons.filter((l) => l.date === h!.date && l.status === "cancelled" && l.cancelReason === `Bayram: ${h!.name}` && !conflictsFor(l).length);
    restored.forEach((l) => { l.status = "scheduled"; l.cancelReason = ""; });
    audit(ctx, "holiday.delete", "holiday", h!.id, tl("{0} {1}; {2} dars tiklandi", h!.date, h!.name, restored.length)); persist();
    return { lessonsRestored: restored.length };
  }
  return fail(404, tl("Noma'lum amal"));
}

function rooms(ctx: Ctx, method: string, id: string | undefined, query: any, body: any) {
  const data = getDb();
  if (method === "GET") { const scope = isRole(ctx, "teacher", "student") ? null : branchScope(ctx, query.branchId); return data.rooms.filter((r) => inBranch(scope, r.branchId) && (query.branchId ? r.branchId === query.branchId : true)); }
  need(ctx, "rooms.write");
  if (method === "POST") {
    required(body, { name: tl("Nomi"), capacity: tl("Sig'im") });
    const branchId = ctx.user.branchId ?? body.branchId ?? fail(422, tl("Filialni tanlang"));
    const r = { id: nextId("r"), name: storedName(body.name) as string, capacity: Number(body.capacity), equipment: body.equipment ?? "", online: !!body.online, active: true, branchId: branchId as string };
    data.rooms.push(r); audit(ctx, "room.create", "room", r.id, r.name); persist(); return r;
  }
  const r = byId(data.rooms, id ?? "") ?? fail(404, tl("Xona topilmadi"));
  if (!inBranch(branchScope(ctx), r!.branchId)) fail(403, tl("Boshqa filial xonasi"));
  Object.assign(r, pick({ ...body, name: body?.name === undefined ? undefined : storedName(body.name) }, ["name", "capacity", "equipment", "online", "active"])); audit(ctx, "room.update", "room", r!.id, r!.name); persist(); return r;
}

function courses(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  if (sub === "materials") {
    fail(404, tl("Noma'lum amal")); // v2.6: section removed; data.materials is kept as stored
  }
  if (method === "GET") {
    const scope = isRole(ctx, "teacher", "student") ? null : branchScope(ctx, query.branchId);
    return data.courses.map((c) => {
      const groups = data.groups.filter((g) => g.courseId === c.id && g.status === "active" && inBranch(scope, g.branchId));
      const ids = new Set(groups.map((g) => g.id));
      return { ...c, activeGroups: groups.length, activeStudents: new Set(data.enrollments.filter((e) => ids.has(e.groupId) && e.status === "active").map((e) => e.studentId)).size };
    });
  }
  need(ctx, "courses.write");
  const feeOf = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 100_000_000) fail(422, tl("Oylik narx butun son bo'lishi kerak (so'm).")); return n; };
  // Prices are money (v2.7): only roles with finance.read set them. A course created without a price
  // cannot take enrolments until the director sets one (buildEnrollment).
  const pricing = can(ctx, "finance.read");
  if (body?.monthlyFee !== undefined && body?.monthlyFee !== null && !pricing) fail(403, tl("Kurs narxini faqat direktor belgilaydi."));
  if (method === "POST") {
    required(body, { name: tl("Nomi"), totalLessons: tl("Darslar soni"), ...(pricing ? { monthlyFee: tl("Oylik narx") } : {}) });
    const fee = pricing ? feeOf(body.monthlyFee) : undefined;
    const c = { id: nextId("c"), name: body.name, level: body.level ?? "", description: body.description ?? "", durationMonths: Number(body.durationMonths) || 1, totalLessons: Number(body.totalLessons), lessonMinutes: Number(body.lessonMinutes) || 90, active: true,
      monthlyFee: fee, priceHistory: fee === undefined ? [] : [{ from: todayIso(), fee, by: ctx.user.fullName }] };
    data.courses.push(c); audit(ctx, "course.create", "course", c.id, fee === undefined ? tl("{0}; narx belgilanmagan", c.name) : `${c.name}; ${money(fee)}`); persist(); return c;
  }
  const c = byId(data.courses, id ?? "") ?? fail(404, tl("Kurs topilmadi"));
  Object.assign(c, pick(body, ["name", "level", "description", "durationMonths", "totalLessons", "lessonMinutes", "active"]));
  if (body?.monthlyFee !== undefined && body?.monthlyFee !== null && feeOf(body.monthlyFee) !== c!.monthlyFee) {
    const fee = feeOf(body.monthlyFee);
    c!.priceHistory = [...(c!.priceHistory ?? []), { from: todayIso(), fee, by: ctx.user.fullName }];
    audit(ctx, "course.price", "course", c!.id, tl("{0}: {1} → {2} (faqat yangi yozilishlar uchun)", c!.name, money(c!.monthlyFee ?? 0), money(fee)));
    c!.monthlyFee = fee;
  }
  audit(ctx, "course.update", "course", c!.id, c!.name); persist(); return c;
}

function teachers(ctx: Ctx, method: string, id: string | undefined, query: any, body: any) {
  const data = getDb();
  if (method === "GET") {
    need(ctx, "academic.read");
    const scope = branchScope(ctx, query.branchId);
    if (id) { const t = byId(data.teachers, id) ?? fail(404, tl("Ustoz topilmadi")); if (!inBranch(scope, t!.branchId)) fail(403, tl("Boshqa filial")); return teacherRow(t!); }
    const q = String(query.q ?? "").toLowerCase();
    return data.teachers.filter((t) => inBranch(scope, t.branchId) && (!q || `${fullName(t)} ${t.subjects.join(" ")}`.toLowerCase().includes(q))).map(teacherRow);
  }
  need(ctx, "teachers.write");
  if (method === "POST") {
    required(body, { lastName: tl("Familiya"), firstName: tl("Ism"), phone: tl("Telefon") });
    const branchId = ctx.user.branchId ?? body.branchId ?? fail(422, tl("Filialni tanlang"));
    const t = { id: nextId("t"), firstName: body.firstName, lastName: body.lastName, middleName: body.middleName ?? "", phone: body.phone, email: body.email ?? "", branchId: branchId as string, subjects: body.subjects ?? [], maxWeeklyHours: Number(body.maxWeeklyHours) || 20, active: true };
    data.teachers.push(t); audit(ctx, "teacher.create", "teacher", t.id, fullName(t)); persist(); return t;
  }
  const t = byId(data.teachers, id ?? "") ?? fail(404, tl("Ustoz topilmadi"));
  if (!inBranch(branchScope(ctx), t!.branchId)) fail(403, tl("Boshqa filial"));
  Object.assign(t, pick(body, ["firstName", "lastName", "middleName", "phone", "email", "subjects", "maxWeeklyHours", "active"])); audit(ctx, "teacher.update", "teacher", t!.id, fullName(t!)); persist(); return t;
}

// ---- students & registration ---------------------------------------------------------------
type EnrollmentInput = { groupId: string; startDate?: string; monthlyFee?: number; discount?: Discount; mode?: "enrollment" | "calendar" };

function students(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  const money = can(ctx, "finance.read");
  if (sub === "progress") { if (!canSeeStudent(ctx, id ?? "")) fail(403, tl("Bu o'quvchi ma'lumotiga ruxsat yo'q")); return progress(ctx, id!); }
  if (sub === "account") {
    if (!(money || (isRole(ctx, "student") && ctx.user.personId === id)) || !canSeeStudent(ctx, id ?? "")) fail(403, tl("Bu ma'lumotga ruxsat yo'q"));
    return studentAccountView(id!);
  }
  if (method === "GET" && id) { if (!canSeeStudent(ctx, id)) fail(403, tl("Bu o'quvchi ma'lumotiga ruxsat yo'q")); return studentRow(byId(data.students, id) ?? fail(404, tl("O'quvchi topilmadi")), money); }
  if (method === "GET") {
    need(ctx, "students.read");
    const scope = branchScope(ctx, query.branchId);
    const q = String(query.q ?? "").toLowerCase().trim();
    const qd = q.replace(/\D/g, "");
    const phoneHit = (s: Student) => qd.length >= 7 && q.replace(/[\d\s+()-]/g, "") === "" && [s.phone, s.guardianPhone].some((p) => p.replace(/\D/g, "").includes(qd.length > 9 ? qd.slice(-9) : qd));
    const inGroup = query.groupId ? new Set(data.enrollments.filter((e) => e.groupId === query.groupId && e.status !== "terminated").map((e) => e.studentId)) : null;
    const inCourse = query.courseId ? new Set(data.enrollments.filter((e) => e.courseId === query.courseId && (e.status === "active" || e.status === "frozen")).map((e) => e.studentId)) : null;
    let rows = data.students.filter((s) => inBranch(scope, s.branchId) && (query.status ? s.status === query.status : s.status === "active") && (!inGroup || inGroup.has(s.id)) && (!inCourse || inCourse.has(s.id))
      && (!q || phoneHit(s) || `${fullName(s)} ${s.middleName} ${s.phone} ${s.code} ${s.guardianPhone}`.toLowerCase().includes(q))).map((s) => studentRow(s, money));
    if (query.filter === "risk") rows = rows.filter((r) => (r.attendanceRate ?? 100) < 80 || (r.averageGrade ?? 12) < 7);
    if (query.filter === "frozen") rows = rows.filter((r) => data.enrollments.some((e) => e.studentId === r.id && e.status === "frozen"));
    if (query.filter === "new") { const since = addDays(new Date(), -7).toISOString(); rows = rows.filter((r) => r.registeredAt >= since); }
    if (query.filter === "debtors" && money) rows = rows.filter((r) => (r.account?.debt ?? 0) > 0);
    const sort = String(query.sort ?? "name");
    rows.sort((a, b) => sort === "registered" ? b.registeredAt.localeCompare(a.registeredAt) : sort === "attendance" ? (a.attendanceRate ?? 101) - (b.attendanceRate ?? 101)
      : sort === "debt" && money ? (b.account?.debt ?? 0) - (a.account?.debt ?? 0) : fullName(a).localeCompare(fullName(b)));
    return paged(rows, query);
  }
  need(ctx, "students.write");
  if (method === "POST") return register(ctx, body);
  const s = byId(data.students, id ?? "") ?? fail(404, tl("O'quvchi topilmadi"));
  if (!inBranch(branchScope(ctx), s!.branchId)) fail(403, tl("Boshqa filial o'quvchisi"));
  if (body?.status === "archived" && data.enrollments.some((e) => e.studentId === s!.id && (e.status === "active" || e.status === "frozen"))) fail(422, tl("Avval o'quvchining barcha kurslarini yakunlang, keyin arxivlang."));
  if (body?.status !== undefined && body.status !== "active" && body.status !== "archived") fail(422, tl("Holat noto'g'ri"));
  Object.assign(s, pick(body, ["firstName", "lastName", "middleName", "birthDate", "phone", "guardianName", "guardianPhone", "notes", "status"]));
  audit(ctx, "student.update", "student", s!.id, fullName(s!)); persist(); return s;
}

/**
 * One-step registration: student + any number of course enrollments (each with
 * its own start date and billing) + optional first payment + a login.
 * All-or-nothing: everything is validated before anything is saved.
 */
function register(ctx: Ctx, body: any) {
  const data = getDb();
  if (body.firstPayment && Number(body.firstPayment.amount) > 0 && !can(ctx, "payments.write")) fail(403, tl("To'lov qabul qilish huquqi yo'q"));
  required(body, { lastName: tl("Familiya"), firstName: tl("Ism"), phone: tl("Telefon") });
  const digits = String(body.phone).replace(/\D/g, "");
  if (digits.length < 9) fail(422, tl("Telefon raqamini to'liq kiriting."));
  const dupe = data.students.find((s) => s.phone.replace(/\D/g, "") === digits && s.status === "active");
  if (dupe && !body.allowDuplicate) fail(409, tl("Bu telefon raqami bilan o'quvchi bor: {0} ({1})", fullName(dupe), dupe.code));
  const branchId = (BRANCH_PINNED.includes(ctx.user.role) ? ctx.user.branchId : body.branchId) ?? fail(422, tl("Filialni tanlang"));
  if (!byId(data.branches, branchId as string)) fail(422, tl("Filial topilmadi"));
  const items: EnrollmentInput[] = Array.isArray(body.enrollments) ? body.enrollments : (body.groupIds ?? []).map((groupId: string) => ({ groupId }));
  if (new Set(items.map((i) => i.groupId)).size !== items.length) fail(422, tl("Bir guruh ikki marta tanlangan."));
  const s: Student = { id: nextId("s"), code: `KE-${10000 + data.students.length + 1}`, firstName: String(body.firstName).trim(), lastName: String(body.lastName).trim(), middleName: body.middleName ?? "", birthDate: body.birthDate || null,
    phone: body.phone, guardianName: body.guardianName ?? "", guardianPhone: body.guardianPhone ?? "", branchId: branchId as string, status: "active", registeredAt: new Date().toISOString(), registeredByName: ctx.user.fullName, notes: body.notes ?? "" };
  const created = items.map((item) => buildEnrollment(ctx, s, item));
  let firstPayment: Payment | null = null;
  const fp = body.firstPayment;
  if (fp && Number(fp.amount) > 0) {
    if (!can(ctx, "payments.write")) fail(403, tl("To'lov qabul qilish huquqi yo'q"));
    const idx = fp.enrollmentIndex === null || fp.enrollmentIndex === undefined ? null : Number(fp.enrollmentIndex);
    firstPayment = buildPayment(ctx, s, { kind: "payment", amount: fp.amount, methodId: fp.methodId, date: fp.date || todayIso(), reference: fp.reference, note: tl("Ro'yxatga olishda"), enrollmentId: idx !== null ? created[idx]?.id ?? null : null }, created);
  }
  data.students.push(s);
  created.forEach((e) => data.enrollments.push(e));
  if (firstPayment) data.payments.push(firstPayment);
  if (body.applicationId) { const a = byId(data.applications, body.applicationId); if (a) a.status = "placed"; }
  const username = `${s.firstName[0] ?? "x"}.${s.lastName}`.toLowerCase().replace(/[^a-z.]/g, "") + (data.users.length + 1);
  const temporaryPassword = `K${Math.random().toString(36).slice(2, 8)}!`;
  const user: User = { id: nextId("u"), username, fullName: fullName(s), role: "student", branchId: s.branchId, personId: s.id, active: true, email: "", lastLoginAt: null };
  data.users.push(user); data.passwords[user.id] = temporaryPassword;
  audit(ctx, "student.register", "student", s.id, tl("{0} ({1}); kurslar: {2}{3}", fullName(s), s.code, created.length, firstPayment ? tl("; to'lov {0}", money(firstPayment.amount)) : ""));
  if (firstPayment) audit(ctx, "payment.create", "payment", firstPayment.id, `${s.code} ${money(firstPayment.amount)}`);
  persist();
  return { student: s, enrollments: created, payment: firstPayment, account: summaryOf(accountOf(data, s.id, todayIso())), login: { username, temporaryPassword } };
}

/** Validates and builds (does not save) one enrollment with its billing configuration. */
function buildEnrollment(ctx: Ctx, student: Student, item: EnrollmentInput, transferredFrom: string | null = null): Enrollment {
  const data = getDb();
  const group = byId(data.groups, item.groupId) ?? fail(404, tl("Guruh topilmadi"));
  if (group!.status !== "active") fail(422, tl("Guruh yopilgan"));
  if (!inBranch(branchScope(ctx), group!.branchId)) fail(403, tl("Boshqa filial guruhi"));
  if (data.enrollments.some((e) => e.studentId === student.id && e.groupId === item.groupId && (e.status === "active" || e.status === "frozen"))) fail(409, tl("O'quvchi bu guruhda allaqachon bor"));
  if (data.enrollments.filter((e) => e.groupId === item.groupId && e.status === "active").length >= group!.capacity) fail(409, tl("{0}: bo'sh o'rin yo'q", group!.name));
  const startDate = item.startDate || todayIso();
  if (!DATE.test(startDate)) fail(422, tl("Boshlanish sanasi noto'g'ri"));
  assertOpen(startDate);
  const course = byId(data.courses, group!.courseId)!;
  if ((item.monthlyFee === undefined || item.monthlyFee === null) && (course.monthlyFee === undefined || course.monthlyFee === null)) fail(422, tl("{0} kursiga narx belgilanmagan — direktor narxni qo'ygandan keyin yozish mumkin.", course.name));
  const fee = item.monthlyFee === undefined || item.monthlyFee === null ? course.monthlyFee ?? 0 : Number(item.monthlyFee);
  if (!Number.isInteger(fee) || fee < 0) fail(422, tl("Oylik to'lov butun son bo'lishi kerak."));
  const mode = item.mode ?? data.billing.defaultMode;
  if (mode !== "enrollment" && mode !== "calendar") fail(422, tl("To'lov tartibi noto'g'ri"));
  const discount = discountOf(item.discount, fee);
  return {
    id: nextId("e"), studentId: student.id, groupId: group!.id, courseId: group!.courseId, branchId: group!.branchId, status: "active", startDate, endDate: null,
    history: [{ at: new Date().toISOString(), action: "enrolled", by: ctx.user.fullName, note: group!.name }], freezes: [], transferredFrom,
    billing: { mode, versions: [{ from: startDate, monthlyFee: fee, discount, setBy: ctx.user.fullName, reason: fee !== course.monthlyFee ? tl("Maxsus narx") : tl("Kurs narxi") }] },
  };
}

function enrollmentsRoute(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  if (method === "GET") {
    need(ctx, "students.read", "academic.read");
    const scope = branchScope(ctx, query.branchId);
    return data.enrollments.filter((e) => (!query.studentId || e.studentId === query.studentId) && (!query.groupId || e.groupId === query.groupId) && (!query.status || e.status === query.status) && inBranch(scope, e.branchId))
      .map((e) => { const s = byId(data.students, e.studentId); return { ...e, studentName: s ? fullName(s) : "—", groupName: byId(data.groups, e.groupId)?.name ?? "—", courseName: byId(data.courses, e.courseId)?.name ?? "—" }; })
      .sort((a, b) => (b.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? ""));
  }
  if (sub === "billing") return changeBilling(ctx, id!, body);
  need(ctx, "enrollments.write");
  if (!id) {
    required(body, { studentId: tl("O'quvchi"), groupId: tl("Guruh") });
    const s = byId(data.students, body.studentId) ?? fail(404, tl("O'quvchi topilmadi"));
    const e = buildEnrollment(ctx, s!, { groupId: body.groupId, startDate: body.startDate, monthlyFee: body.monthlyFee, discount: body.discount, mode: body.mode });
    data.enrollments.push(e);
    audit(ctx, "enrollment.create", "enrollment", e.id, `${fullName(s!)} → ${byId(data.groups, body.groupId)?.name}`); persist(); return e;
  }
  const e = byId(data.enrollments, id) ?? fail(404, tl("Yozilish topilmadi"));
  if (!inBranch(branchScope(ctx), e!.branchId)) fail(403, tl("Boshqa filial"));
  if (sub === "transfer") {
    if (e!.status === "terminated" || e!.status === "completed") fail(422, tl("Tugagan yozilishni ko'chirib bo'lmaydi"));
    const target = byId(data.groups, body?.groupId) ?? fail(404, tl("Guruh topilmadi"));
    if (target!.id === e!.groupId) fail(422, tl("O'quvchi allaqachon shu guruhda"));
    if (data.enrollments.filter((x) => x.groupId === target!.id && x.status === "active").length >= target!.capacity) fail(409, tl("{0}: bo'sh o'rin yo'q", target!.name));
    const date = body?.date || todayIso();
    const from = byId(data.groups, e!.groupId)?.name;
    if (target!.courseId === e!.courseId) {
      e!.groupId = target!.id; e!.branchId = target!.branchId;
      e!.history.push({ at: new Date().toISOString(), action: "transferred", by: ctx.user.fullName, note: `${from} → ${target!.name} (${date})` });
      audit(ctx, "enrollment.transfer", "enrollment", e!.id, `${from} → ${target!.name}`); persist(); return e;
    }
    // Another course: the old enrollment ends the day before, a new one (with the new course's price) starts on `date`.
    if (!DATE.test(date) || date <= e!.startDate) fail(422, tl("Ko'chirish sanasi yozilish boshlanganidan keyin bo'lsin."));
    assertOpen(date);
    const s = byId(data.students, e!.studentId)!;
    const old = e!.billing ? currentVersion(e!.billing, date) : undefined;
    const next = buildEnrollment(ctx, s, { groupId: target!.id, startDate: date, monthlyFee: body?.monthlyFee, discount: body?.discount ?? old?.discount, mode: e!.billing?.mode }, e!.id);
    e!.status = "terminated"; e!.endDate = addDaysIso(date, -1);
    e!.history.push({ at: new Date().toISOString(), action: "transferred", by: ctx.user.fullName, note: tl("Boshqa kursga: {0} ({1})", target!.name, date) });
    data.enrollments.push(next);
    audit(ctx, "enrollment.course-transfer", "enrollment", e!.id, tl("{0} → {1}; yangi yozilish {2}", from, target!.name, next.id)); persist(); return next;
  }
  if (sub === "status") {
    const status = body?.status as Enrollment["status"];
    const allowed: Record<string, Enrollment["status"][]> = { active: ["frozen", "terminated"], frozen: ["active", "terminated"], terminated: [], completed: [] };
    if (!allowed[e!.status].includes(status)) fail(422, tl("Bu holatga o'tkazib bo'lmaydi"));
    if (status !== "active" && !String(body?.reason ?? "").trim()) fail(422, tl("Sababini yozing"));
    if (status === "active" && data.enrollments.filter((x) => x.groupId === e!.groupId && x.status === "active").length >= (byId(data.groups, e!.groupId)?.capacity ?? 0)) fail(409, tl("Guruhda bo'sh o'rin yo'q"));
    const today = todayIso();
    if (status === "frozen") e!.freezes = [...(e!.freezes ?? []), { from: today, to: null, reason: body.reason }];
    if (e!.status === "frozen") { const open = (e!.freezes ?? []).find((f) => f.to === null); if (open) open.to = today; }
    e!.status = status;
    if (status === "terminated") e!.endDate = today;
    e!.history.push({ at: new Date().toISOString(), action: status === "active" ? "resumed" : status === "frozen" ? "frozen" : "terminated", by: ctx.user.fullName, note: body?.reason ?? "" });
    audit(ctx, tl("enrollment.{0}", status), "enrollment", e!.id, body?.reason ?? ""); persist(); return e;
  }
  return fail(404, tl("Noma'lum amal"));
}

/** New fee/discount version for an enrollment from a given date. Earlier months keep their price. */
function changeBilling(ctx: Ctx, id: string, body: any) {
  need(ctx, "payments.correct");
  const data = getDb();
  const e = byId(data.enrollments, id) ?? fail(404, tl("Yozilish topilmadi"));
  if (!inBranch(branchScope(ctx), e!.branchId)) fail(403, tl("Boshqa filial"));
  if (!e!.billing) fail(422, tl("Bu yozilishda to'lov sozlamasi yo'q"));
  const from = body?.from || todayIso();
  if (!DATE.test(from) || from < e!.startDate) fail(422, tl("Sana yozilish boshlanganidan oldin bo'lmasin."));
  assertOpen(from);
  if (!String(body?.reason ?? "").trim()) fail(422, tl("O'zgartirish sababini yozing."));
  const fee = body?.monthlyFee === undefined ? currentVersion(e!.billing!, from).monthlyFee : Number(body.monthlyFee);
  if (!Number.isInteger(fee) || fee < 0) fail(422, tl("Oylik to'lov butun son bo'lishi kerak."));
  const discount = discountOf(body?.discount, fee);
  e!.billing!.versions = [...e!.billing!.versions.filter((v) => v.from !== from), { from, monthlyFee: fee, discount, setBy: ctx.user.fullName, reason: String(body.reason).trim() }].sort((a, b) => a.from.localeCompare(b.from));
  e!.history.push({ at: new Date().toISOString(), action: "billing", by: ctx.user.fullName, note: tl("{0} dan: {1}{2} — {3}", from, money(fee), discount.kind !== "none" ? tl(", chegirma {0}", discount.kind === "percent" ? `${discount.value}%` : money(discount.value)) : "", body.reason) });
  audit(ctx, "enrollment.billing", "enrollment", e!.id, `${from}: ${money(fee)}; ${discount.kind} ${discount.value}; ${body.reason}`); persist();
  return e;
}

function applications(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  const scope = branchScope(ctx, query?.branchId);
  if (method === "GET") { need(ctx, "students.read"); return data.applications.filter((a) => inBranch(scope, a.branchId) && (query.status ? a.status === query.status : a.status === "new")).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); }
  need(ctx, "enrollments.write");
  if (!id) { required(body, { fullName: tl("F.I.Sh."), phone: tl("Telefon"), courseId: tl("Kurs") }); const a = { id: nextId("a"), fullName: body.fullName, phone: body.phone, courseId: body.courseId, branchId: ctx.user.branchId ?? body.branchId, preferredTime: body.preferredTime ?? "", source: body.source ?? "", createdAt: new Date().toISOString(), status: "new" as const }; data.applications.push(a); audit(ctx, "application.create", "application", a.id, a.fullName); persist(); return a; }
  const a = byId(data.applications, id) ?? fail(404, tl("Ariza topilmadi"));
  if (sub === "reject") { a!.status = "rejected"; audit(ctx, "application.reject", "application", a!.id, a!.fullName); persist(); return a; }
  return fail(404, tl("Noma'lum amal"));
}

function groupsRoute(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  if (method === "POST" && id === "check") { need(ctx, "groups.write"); return checkGroup(body); }
  if (method === "GET" && !id) {
    const q = String(query.q ?? "").toLowerCase();
    return visibleGroups(ctx, query.branchId).filter((g) => (query.status ? g.status === query.status : g.status === "active") && (!query.courseId || g.courseId === query.courseId) && (!query.teacherId || g.teacherId === query.teacherId) && (!q || g.name.toLowerCase().includes(q)))
      .map(groupRow).sort((a, b) => a.name.localeCompare(b.name));
  }
  if (method === "GET") {
    const g = visibleGroups(ctx).find((x) => x.id === id) ?? fail(403, tl("Bu guruhga ruxsat yo'q"));
    if (isRole(ctx, "student")) fail(403, tl("Bu guruhga ruxsat yo'q"));
    if (sub === "journal") {
      const lessons = data.lessons.filter((l) => l.groupId === g!.id && l.status !== "cancelled" && l.date <= todayIso()).sort((a, b) => a.date.localeCompare(b.date));
      const sIds = [...new Set(data.enrollments.filter((e) => e.groupId === g!.id).map((e) => e.studentId))];
      const cells: Record<string, AttendanceRecord> = {};
      lessons.forEach((l) => (data.attendance[l.id] ?? []).forEach((r) => { cells[`${l.id}:${r.studentId}`] = r; }));
      return { lessons, students: sIds.map((sid) => ({ id: sid, name: fullName(byId(data.students, sid)!) })).sort((a, b) => a.name.localeCompare(b.name)), cells };
    }
    const money = can(ctx, "finance.read");
    const roster = data.enrollments.filter((e) => e.groupId === g!.id && e.status !== "terminated" && e.status !== "completed").map((e) => ({ ...studentRow(byId(data.students, e.studentId)!, money), enrollmentId: e.id, enrollmentStatus: e.status }));
    return { ...groupRow(g!), roster: roster.sort((a, b) => fullName(a).localeCompare(fullName(b))) };
  }
  if (method === "PUT" && sub === "schedule") need(ctx, "groups.write", "lessons.write"); else need(ctx, "groups.write");
  if (method === "POST" && !id) {
    required(body, { name: tl("Nomi"), courseId: tl("Kurs"), teacherId: tl("Ustoz"), roomId: tl("Xona"), startTime: tl("Boshlanish vaqti"), startDate: tl("Boshlanish sanasi") });
    if (!Array.isArray(body.days) || !body.days.length) fail(422, tl("Dars kunlarini tanlang"));
    if (!TIME.test(body.startTime) || !DATE.test(body.startDate)) fail(422, tl("Vaqt yoki sana formati noto'g'ri"));
    const branchId = (BRANCH_PINNED.includes(ctx.user.role) ? ctx.user.branchId : body.branchId ?? byId(data.rooms, body.roomId)?.branchId) ?? fail(422, tl("Filialni tanlang"));
    const duration = Number(body.durationMinutes) || data.settings.defaultLessonMinutes;
    assertWorkingTime(branchId as string, null, body.startTime, addMinutes(body.startTime, duration));
    const closed = (body.days as number[]).filter((d) => !byId(data.branches, branchId as string)!.workingHours.days.includes(d));
    if (closed.length) fail(422, tl("Tanlangan kunlarning ba'zisida filial ishlamaydi."));
    const conflicts = checkGroup(body);
    if (conflicts.length && !body.ignoreConflicts) fail(409, tl("Jadval to'qnashuvi: {0}", conflicts[0].label));
    const g: Group = { id: nextId("g"), name: body.name, courseId: body.courseId, branchId: branchId as string, teacherId: body.teacherId, roomId: body.roomId, capacity: Number(body.capacity) || 12,
      days: body.days, startTime: body.startTime, durationMinutes: duration, startDate: body.startDate, endDate: null, status: "active" };
    data.groups.push(g);
    const lessons = generateLessons(g, g.startDate);
    data.lessons.push(...lessons);
    audit(ctx, "group.create", "group", g.id, tl("{0}; {1} dars", g.name, lessons.length)); persist();
    return { group: g, lessonsCreated: lessons.length };
  }
  const g = byId(data.groups, id ?? "") ?? fail(404, tl("Guruh topilmadi"));
  if (!inBranch(branchScope(ctx), g!.branchId)) fail(403, tl("Boshqa filial guruhi"));
  if (sub === "schedule" && method === "PUT") return setSchedule(ctx, g!, body);
  if (sub === "close") {
    g!.status = "closed"; g!.endDate = todayIso();
    data.lessons.filter((l) => l.groupId === g!.id && l.date > todayIso() && l.status === "scheduled").forEach((l) => { l.status = "cancelled"; l.cancelReason = tl("Guruh yopildi"); });
    data.enrollments.filter((e) => e.groupId === g!.id && (e.status === "active" || e.status === "frozen")).forEach((e) => { e.status = "completed"; e.endDate = todayIso(); e.history.push({ at: new Date().toISOString(), action: "completed", by: ctx.user.fullName, note: tl("Guruh yopildi") }); });
    audit(ctx, "group.close", "group", g!.id, g!.name); persist(); return g;
  }
  const before = { teacherId: g!.teacherId, roomId: g!.roomId };
  Object.assign(g, pick(body, ["name", "teacherId", "roomId", "capacity"]));
  if (before.teacherId !== g!.teacherId || before.roomId !== g!.roomId) data.lessons.filter((l) => l.groupId === g!.id && l.date >= todayIso() && l.status === "scheduled").forEach((l) => { l.teacherId = g!.teacherId; l.roomId = g!.roomId; });
  audit(ctx, "group.update", "group", g!.id, g!.name); persist(); return g;
}
/**
 * Recurring weekly schedule: weekdays + start/end time + room; the group's own teacher teaches.
 * Applies from tomorrow: future lessons without attendance are replaced, past and recorded lessons stay.
 */
function setSchedule(ctx: Ctx, g: Group, body: any) {
  const data = getDb();
  const days: number[] = Array.isArray(body?.days) ? [...new Set<number>(body.days.map(Number))].filter((d) => d >= 1 && d <= 7).sort() : [];
  if (!days.length) fail(422, tl("Dars kunlarini tanlang"));
  if (!TIME.test(body?.startTime ?? "") || !TIME.test(body?.endTime ?? "") || body.startTime >= body.endTime) fail(422, tl("Tugash vaqti boshlanishdan keyin bo'lsin"));
  const room = byId(data.rooms, body?.roomId ?? "") ?? fail(422, tl("Xonani tanlang"));
  if (room!.branchId !== g.branchId) fail(422, tl("Xona guruh filialida bo'lishi kerak"));
  if (g.status !== "active") fail(422, tl("Guruh yopilgan"));
  assertWorkingTime(g.branchId, null, body.startTime, body.endTime);
  const closed = days.filter((d) => !byId(data.branches, g.branchId)!.workingHours.days.includes(d));
  if (closed.length) fail(422, tl("Tanlangan kunlarning ba'zisida filial ishlamaydi."));
  const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const durationMinutes = toMinutes(body.endTime) - toMinutes(body.startTime);
  const tomorrow = isoDate(addDays(new Date(), 1));
  const conflicts = checkGroup({ teacherId: g.teacherId, roomId: room!.id, days, startTime: body.startTime, durationMinutes, startDate: tomorrow, excludeGroupId: g.id });
  if (conflicts.length && !body.ignoreConflicts) fail(409, tl("Jadval to'qnashuvi: {0}", conflicts[0].label));
  const keep = (l: Lesson) => l.groupId !== g.id || l.date < tomorrow || l.attendanceTaken || !!data.attendance[l.id]?.length;
  const before = data.lessons.length;
  data.lessons = data.lessons.filter(keep);
  const removed = before - data.lessons.length;
  Object.assign(g, { days, startTime: body.startTime, durationMinutes, roomId: room!.id });
  const lessons = generateLessons(g, tomorrow);
  data.lessons.push(...lessons);
  audit(ctx, "group.schedule", "group", g.id, tl("{0}: {1} {2}–{3}, {4}; {5} dars", g.name, days.join(","), body.startTime, body.endTime, room!.name, lessons.length)); persist();
  return { group: g, lessonsCreated: lessons.length, lessonsRemoved: removed };
}
function checkGroup(body: any): Conflict[] {
  if (!body?.teacherId || !body?.roomId || !body?.startTime || !Array.isArray(body?.days)) return [];
  const temp: Group = { id: body.excludeGroupId ?? "__new__", name: "", courseId: "", branchId: "", teacherId: body.teacherId, roomId: body.roomId, capacity: 0, days: body.days, startTime: body.startTime, durationMinutes: Number(body.durationMinutes) || 90, startDate: body.startDate || todayIso(), endDate: null, status: "active" };
  const seen = new Set<string>(); const out: Conflict[] = [];
  generateLessons(temp, temp.startDate, 4).forEach((l) => conflictsFor({ ...l, id: undefined }).forEach((c) => {
    const other = byId(getDb().lessons, c.lessonId);
    if (other?.groupId === body.excludeGroupId) return;
    const key = `${c.kind}:${other?.groupId}`; if (!seen.has(key)) { seen.add(key); out.push(c); }
  }));
  return out;
}

function lessonsRoute(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  if (method === "POST" && id === "plan") { need(ctx, "lessons.write"); return planCheck(ctx, body); }
  if (method === "POST" && id === "series") { need(ctx, "lessons.write"); return createSeries(ctx, body); }
  if (method === "POST" && id === "check") {
    need(ctx, "lessons.write");
    const base = body?.lessonId ? byId(data.lessons, body.lessonId) : undefined;
    const group = byId(data.groups, body?.groupId ?? base?.groupId ?? "");
    const cand = { id: body?.lessonId, groupId: group?.id ?? "", date: body?.date ?? base?.date, start: body?.start ?? base?.start, end: body?.end ?? base?.end, teacherId: body?.teacherId ?? base?.teacherId ?? group?.teacherId, roomId: body?.roomId ?? base?.roomId ?? group?.roomId };
    return cand.date && cand.start && cand.end ? conflictsFor(cand as never) : [];
  }
  if (method === "GET" && !id) {
    const groupIds = new Set(visibleGroups(ctx, query.branchId).map((g) => g.id));
    // Teachers see only the lessons assigned to them.
    const mineOnly = isRole(ctx, "teacher");
    return data.lessons.filter((l) => groupIds.has(l.groupId) && (!mineOnly || l.teacherId === ctx.user.personId) && (!query.from || l.date >= query.from) && (!query.to || l.date <= query.to) && (!query.groupId || l.groupId === query.groupId) && (!query.teacherId || l.teacherId === query.teacherId) && (!query.status || l.status === query.status))
      .map(lessonRow).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  }
  const lesson = byId(data.lessons, id ?? "") ?? fail(404, tl("Dars topilmadi"));
  const own = isRole(ctx, "teacher") && lesson!.teacherId === ctx.user.personId;
  const visible = isRole(ctx, "teacher") ? own : visibleGroups(ctx).some((g) => g.id === lesson!.groupId);
  if (!visible) fail(403, tl("Bu darsga ruxsat yo'q"));

  if (sub === "sheet") {
    const until = isoDate(addDays(new Date(`${lesson!.date}T00:00:00`), data.settings.attendanceEditDays));
    const held = lesson!.date <= todayIso() && lesson!.status !== "cancelled";
    // Teachers: own lessons within the editing window. Directors: may correct any held lesson, also after the window.
    const editable = can(ctx, "attendance.write") && held && (isRole(ctx, "director") || (isRole(ctx, "teacher") && own && todayIso() <= until));
    if (isRole(ctx, "student") || !(own || can(ctx, "attendance.read"))) fail(403, tl("Davomatni ko'rish huquqi yo'q"));
    if (method === "GET") return sheet(lesson!, editable, isRole(ctx, "teacher") ? until : null);
    if (!editable) fail(403, lesson!.date > todayIso() ? tl("Dars hali bo'lmagan") : tl("Davomatni tahrirlash muddati o'tgan yoki ruxsat yo'q"));
    const prev = new Map((data.attendance[lesson!.id] ?? []).map((r) => [r.studentId, r]));
    const allowGrades = can(ctx, "grades.write") && own;
    const roster = new Set(sheet(lesson!, false, null).students.map((x) => x.id));
    const sent: AttendanceRecord[] = Array.isArray(body?.records) ? body.records : [];
    if (sent.some((r) => !roster.has(r.studentId))) fail(422, tl("Ro'yxatda yo'q o'quvchi yuborildi."));
    if (sent.length !== roster.size || sent.some((r) => !["present", "late", "absent", "excused"].includes(r.mark as string))) fail(422, tl("Har bir o'quvchini belgilang."));
    data.attendance[lesson!.id] = sent.map((r: AttendanceRecord) => {
      const grade = allowGrades ? r.grade : prev.get(r.studentId)?.grade ?? null;
      if (grade !== null && (grade < 1 || grade > data.settings.gradeScale)) fail(422, tl("Baho 1 dan {0} gacha bo'lishi kerak", data.settings.gradeScale));
      return { studentId: r.studentId, mark: r.mark, grade: r.mark === "absent" ? null : grade, note: r.note ?? "" };
    });
    if (can(ctx, "lessons.content")) { lesson!.topic = body?.topic ?? lesson!.topic; lesson!.homework = body?.homework ?? lesson!.homework; }
    lesson!.attendanceTaken = true; lesson!.status = "done";
    audit(ctx, prev.size ? "attendance.correct" : "attendance.save", "lesson", lesson!.id, `${lessonRow(lesson!).groupName} ${lesson!.date}`); persist();
    return sheet(lesson!, editable, isRole(ctx, "teacher") ? until : null);
  }
  if (method === "PATCH") {
    const scheduleFields = ["date", "start", "end", "roomId", "teacherId"].filter((k) => body?.[k] !== undefined && body[k] !== (lesson as any)[k]);
    let changed = 0, holidays = 0;
    if (scheduleFields.length) {
      need(ctx, "lessons.write");
      if (!inBranch(branchScope(ctx), lesson!.branchId)) fail(403, tl("Boshqa filial"));
      const plan = editPlan(lesson!, body, body?.scope === "following" ? "following" : "one");
      plan.forEach(({ next }) => {
        if (!DATE.test(next.date) || !TIME.test(next.start) || !TIME.test(next.end) || next.start >= next.end) fail(422, tl("Sana yoki vaqt noto'g'ri"));
        assertWorkingTime(lesson!.branchId, next.date, next.start, next.end, { holidays: false });
      });
      // A holiday never blocks a move: that one date is closed (the lesson is cancelled there), the other weeks go ahead.
      const closedOn = (d: string) => holidayOn(d, lesson!.branchId);
      const conflicts = planConflicts(plan.map((p) => p.next).filter((n) => !closedOn(n.date)), new Set(plan.map((p) => p.lesson.id)));
      if (conflicts.length && !body.ignoreConflicts) fail(409, tl("Jadval to'qnashuvi: {0}", conflicts[0].label), conflicts);
      // "This lesson and future weeks" splits the series: the changed lessons get a new series id; earlier lessons keep theirs.
      const newSeries = plan.length > 1 ? nextId("s") : null;
      plan.forEach(({ lesson: l, next }) => {
        Object.assign(l, pick(next, ["date", "start", "end", "roomId", "teacherId"])); if (newSeries) l.seriesId = newSeries;
        const h = closedOn(l.date);
        if (h && l.status === "scheduled") { l.status = "cancelled"; l.cancelReason = tl("Bayram: {0}", h.name); holidays += 1; }
      });
      changed = plan.length;
      audit(ctx, "lesson.reschedule", "lesson", lesson!.id, `${lesson!.date} ${lesson!.start}${plan.length > 1 ? tl(" (+{0} keyingi hafta)", plan.length - 1) : ""}`);
    }
    if (body?.topic !== undefined || body?.homework !== undefined) {
      if (!(can(ctx, "lessons.write") || (own && can(ctx, "lessons.content")))) fail(403, tl("Mavzuni o'zgartirish huquqi yo'q"));
      if (body.topic !== undefined) lesson!.topic = body.topic;
      if (body.homework !== undefined) lesson!.homework = body.homework;
    }
    persist(); return { ...lesson!, changed, holidays };
  }
  need(ctx, "lessons.write");
  if (sub === "cancel") { if (!String(body?.reason ?? "").trim()) fail(422, tl("Bekor qilish sababini yozing")); lesson!.status = "cancelled"; lesson!.cancelReason = body.reason; audit(ctx, "lesson.cancel", "lesson", lesson!.id, body.reason); persist(); return lesson; }
  if (sub === "restore") { const c = conflictsFor(lesson!); if (c.length) fail(409, tl("Qayta tiklab bo'lmaydi: {0}", c[0].label)); const h = holidayOn(lesson!.date, lesson!.branchId); if (h) fail(422, tl("Bu kun bayram: {0}", h.name)); lesson!.status = lesson!.attendanceTaken ? "done" : "scheduled"; lesson!.cancelReason = ""; audit(ctx, "lesson.restore", "lesson", lesson!.id, ""); persist(); return lesson; }
  return fail(404, tl("Noma'lum amal"));
}
/** Lessons an edit touches. "following" = this lesson and later lessons of the same series that are not cancelled and have no attendance. */
function editPlan(lesson: Lesson, body: any, scope: "one" | "following") {
  const data = getDb();
  const patch = pick(body, ["date", "start", "end", "roomId", "teacherId"]) as Partial<Lesson>;
  const shiftDays = patch.date ? Math.round((new Date(`${patch.date}T00:00:00`).getTime() - new Date(`${lesson.date}T00:00:00`).getTime()) / 86400000) : 0;
  const targets = scope === "following" && lesson.seriesId
    ? data.lessons.filter((l) => l.id === lesson.id || (l.seriesId === lesson.seriesId && l.date > lesson.date && l.status !== "cancelled" && !l.attendanceTaken && !data.attendance[l.id]?.length))
    : [lesson];
  return targets.sort((a, b) => a.date.localeCompare(b.date)).map((l) => ({ lesson: l, next: { ...l, ...patch, date: isoDate(addDays(new Date(`${l.date}T00:00:00`), shiftDays)) } }));
}
/** Conflicts of a set of planned lessons, ignoring the lessons being replaced. One entry per kind and colliding group. */
function planConflicts(planned: Pick<Lesson, "date" | "start" | "end" | "teacherId" | "roomId" | "groupId">[], ignore: Set<string>): Conflict[] {
  const seen = new Set<string>(); const out: Conflict[] = [];
  planned.forEach((p) => conflictsFor({ ...p, id: undefined }).forEach((c) => {
    if (ignore.has(c.lessonId)) return;
    const key = `${c.kind}:${c.lessonId}`; if (!seen.has(key)) { seen.add(key); out.push(c); }
  }));
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
/** Dates of a new weekly series: from today (if the slot has not started) or the next occurrence, 12 weeks, skipping days off and holidays. */
function seriesDates(branchId: string, weekday: number, start: string, weeks = 12) {
  const branch = byId(getDb().branches, branchId);
  const out: string[] = [];
  const first = new Date(); first.setHours(0, 0, 0, 0);
  if (isoWeekday(first) === weekday && start <= nowHm()) first.setDate(first.getDate() + 1);
  for (let d = first, n = 0; n < weeks * 7; d = addDays(d, 1), n += 1) {
    if (isoWeekday(d) !== weekday) continue;
    if (branch && !branch.workingHours.days.includes(weekday)) continue;
    if (holidayOn(isoDate(d), branchId)) continue;
    out.push(isoDate(d));
  }
  return out;
}
/** The lessons a form would create or change, for checking before saving. */
function plannedLessons(body: any): { planned: Lesson[]; ignore: Set<string>; group: Group | undefined } {
  const data = getDb();
  if (body?.lessonId) {
    const base = byId(data.lessons, body.lessonId) ?? fail(404, tl("Dars topilmadi"));
    const plan = editPlan(base!, body, body.scope === "following" ? "following" : "one");
    // Dates that fall on a holiday are closed, not checked for conflicts.
    return { planned: plan.map((p) => p.next).filter((n) => !holidayOn(n.date, base!.branchId)), ignore: new Set(plan.map((p) => p.lesson.id)), group: byId(data.groups, base!.groupId) };
  }
  const group = byId(data.groups, body?.groupId ?? "");
  if (!group) return { planned: [], ignore: new Set(), group };
  const mk = (date: string): Lesson => ({ id: "", groupId: group.id, courseId: group.courseId, branchId: group.branchId, teacherId: body.teacherId || group.teacherId, roomId: body.roomId || group.roomId, date, start: body.start, end: body.end, topic: "", homework: "", status: "scheduled", cancelReason: "", attendanceTaken: false, seriesId: null });
  const dates: string[] = body.date ? [body.date] : (Array.isArray(body.weekdays) ? body.weekdays : []).flatMap((w: number) => seriesDates(group.branchId, Number(w), body.start));
  return { planned: dates.map(mk), ignore: new Set(), group };
}
function planCheck(ctx: Ctx, body: any): PlanCheck {
  const data = getDb();
  if (!TIME.test(body?.start ?? "") || !TIME.test(body?.end ?? "") || body.start >= body.end) return { conflicts: [], lessons: 0, freeRooms: [], freeTeachers: [] };
  const { planned, ignore, group } = plannedLessons(body);
  if (!group || !planned.length) return { conflicts: [], lessons: planned.length, freeRooms: [], freeTeachers: [] };
  if (!inBranch(branchScope(ctx), group.branchId)) fail(403, tl("Boshqa filial"));
  const conflicts = planConflicts(planned, ignore);
  const busy = (pred: (l: Lesson) => boolean) => planned.some((p) => data.lessons.some((l) => !ignore.has(l.id) && l.status !== "cancelled" && pred(l) && overlaps(l, p)));
  const roomId = planned[0].roomId, teacherId = planned[0].teacherId;
  const freeRooms = conflicts.some((c) => c.kind === "room")
    ? data.rooms.filter((r) => r.active && r.branchId === group.branchId && r.id !== roomId && (r.online || !busy((l) => l.roomId === r.id))).map((r) => ({ id: r.id, name: r.name, capacity: r.capacity }))
    : [];
  const freeTeachers = conflicts.some((c) => c.kind === "teacher")
    ? data.teachers.filter((t) => t.active && t.branchId === group.branchId && t.id !== teacherId && !busy((l) => l.teacherId === t.id)).map((t) => ({ id: t.id, name: fullName(t) }))
    : [];
  return { conflicts, lessons: planned.length, freeRooms, freeTeachers };
}
function createSeries(ctx: Ctx, body: any) {
  const data = getDb();
  required(body, { groupId: tl("Guruh"), start: tl("Boshlanish"), end: tl("Tugash") });
  const g = byId(data.groups, body.groupId) ?? fail(404, tl("Guruh topilmadi"));
  if (!inBranch(branchScope(ctx), g!.branchId)) fail(403, tl("Boshqa filial"));
  if (g!.status !== "active") fail(422, tl("Guruh yopilgan"));
  const weekdays: number[] = Array.isArray(body.weekdays) ? [...new Set<number>(body.weekdays.map(Number))].filter((d) => d >= 1 && d <= 7).sort() : [];
  if (!weekdays.length) fail(422, tl("Hafta kunini tanlang"));
  if (!TIME.test(body.start) || !TIME.test(body.end) || body.start >= body.end) fail(422, tl("Tugash vaqti boshlanishdan keyin bo'lsin"));
  const room = byId(data.rooms, body.roomId || g!.roomId) ?? fail(422, tl("Xonani tanlang"));
  if (room!.branchId !== g!.branchId) fail(422, tl("Xona guruh filialida bo'lishi kerak"));
  const teacher = byId(data.teachers, body.teacherId || g!.teacherId) ?? fail(422, tl("Ustozni tanlang"));
  assertWorkingTime(g!.branchId, null, body.start, body.end);
  const closed = weekdays.filter((d) => !byId(data.branches, g!.branchId)!.workingHours.days.includes(d));
  if (closed.length) fail(422, tl("Tanlangan kunlarning ba'zisida filial ishlamaydi."));
  const { planned } = plannedLessons({ ...body, weekdays, roomId: room!.id, teacherId: teacher!.id, date: undefined });
  const conflicts = planConflicts(planned, new Set());
  if (conflicts.length && !body.ignoreConflicts) fail(409, tl("Jadval to'qnashuvi: {0}", conflicts[0].label), conflicts);
  const seriesIds: string[] = [];
  weekdays.forEach((w) => {
    const sid = nextId("s"); seriesIds.push(sid);
    planned.filter((p) => isoWeekday(new Date(`${p.date}T00:00:00`)) === w).forEach((p) => data.lessons.push({ ...p, id: nextId("l"), seriesId: sid }));
  });
  // Keep the group's summary pattern in step when the series uses its usual time.
  if (body.start === g!.startTime) g!.days = [...new Set([...g!.days, ...weekdays])].sort();
  audit(ctx, "lesson.series", "group", g!.id, tl("{0}: {1} {2}–{3}, {4}; {5} dars", g!.name, weekdays.join(","), body.start, body.end, room!.name, planned.length)); persist();
  return { seriesIds, lessonsCreated: planned.length };
}
function createLesson(ctx: Ctx, body: any) {
  const data = getDb();
  required(body, { groupId: tl("Guruh"), date: tl("Sana"), start: tl("Boshlanish"), end: tl("Tugash") });
  const g = byId(data.groups, body.groupId) ?? fail(404, tl("Guruh topilmadi"));
  if (!inBranch(branchScope(ctx), g!.branchId)) fail(403, tl("Boshqa filial"));
  const l: Lesson = { id: nextId("l"), groupId: g!.id, courseId: g!.courseId, branchId: g!.branchId, teacherId: body.teacherId || g!.teacherId, roomId: body.roomId || g!.roomId, date: body.date, start: body.start, end: body.end, topic: body.topic ?? "", homework: "", status: "scheduled", cancelReason: "", attendanceTaken: false, seriesId: null };
  if (!DATE.test(l.date) || !TIME.test(l.start) || !TIME.test(l.end) || l.start >= l.end) fail(422, tl("Sana yoki vaqt noto'g'ri"));
  assertWorkingTime(g!.branchId, l.date, l.start, l.end);
  const conflicts = conflictsFor(l);
  if (conflicts.length && !body.ignoreConflicts) fail(409, tl("Jadval to'qnashuvi: {0}", conflicts[0].label), conflicts);
  data.lessons.push(l); audit(ctx, "lesson.create", "lesson", l.id, `${g!.name} ${l.date} ${l.start}`); persist(); return l;
}
function sheet(lesson: Lesson, editable: boolean, editableUntil: string | null): LessonSheet {
  const data = getDb();
  const ids = data.enrollments.filter((e) => e.groupId === lesson.groupId && e.startDate <= lesson.date && (e.status === "active" || (e.endDate ?? "9999") >= lesson.date) && e.status !== "frozen").map((e) => e.studentId);
  const recs = new Map((data.attendance[lesson.id] ?? []).map((r) => [r.studentId, r]));
  const students = [...new Set([...ids, ...recs.keys()])].map((sid) => byId(data.students, sid)!).filter(Boolean).map((s) => ({ id: s.id, firstName: s.firstName, lastName: s.lastName, middleName: s.middleName })).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  return { lesson: lessonRow(lesson), students, records: students.map((s) => recs.get(s.id) ?? { studentId: s.id, mark: null, grade: null, note: "" }), saved: recs.size > 0, editable, editableUntil };
}

// ---- money ---------------------------------------------------------------------------------------
function paymentRow(p: Payment): PaymentRow {
  const data = getDb();
  const s = byId(data.students, p.studentId);
  const e = p.enrollmentId ? byId(data.enrollments, p.enrollmentId) : undefined;
  return { ...p, studentName: s ? fullName(s) : "—", studentCode: s?.code ?? "—", methodName: byId(data.paymentMethods, p.methodId)?.name ?? "—", branchName: byId(data.branches, p.branchId)?.name ?? "—", courseName: e ? byId(data.courses, e.courseId)?.name ?? "—" : tl("Eng eski qarzdan") };
}
function studentAccountView(studentId: string): StudentAccount {
  const data = getDb();
  const acc = accountOf(data, studentId, todayIso());
  const rows = data.payments.filter((p) => p.studentId === studentId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).map(paymentRow);
  return {
    ...acc, studentId, payments: rows, adjustments: data.adjustments.filter((a) => a.studentId === studentId),
    obligations: acc.obligations.sort((a, b) => b.periodStart.localeCompare(a.periodStart) || a.enrollmentId.localeCompare(b.enrollmentId)),
    enrollments: data.enrollments.filter((e) => e.studentId === studentId && e.billing).map((e) => {
      const v = currentVersion(e.billing!, todayIso() < e.startDate ? e.startDate : todayIso());
      return { id: e.id, courseName: byId(data.courses, e.courseId)?.name ?? "—", groupName: byId(data.groups, e.groupId)?.name ?? "—", status: e.status, startDate: e.startDate, billing: e.billing!, currentFee: v.monthlyFee, currentDiscount: v.discount };
    }),
    refundable: acc.credit,
  };
}
/** Validates and builds (does not save) a payment or refund. */
function buildPayment(ctx: Ctx, s: Student, input: { kind: "payment" | "refund"; amount: unknown; methodId: string; date: string; reference?: string; note?: string; enrollmentId: string | null; correctionOf?: string }, pendingEnrollments: Enrollment[] = []): Payment {
  const data = getDb();
  const amount = amountOf(input.amount);
  const m = byId(data.paymentMethods, input.methodId ?? "");
  if (!m || !m.active) fail(422, tl("To'lov usulini tanlang."));
  const date = input.date || todayIso();
  if (!DATE.test(date)) fail(422, tl("Sana noto'g'ri"));
  if (date > todayIso()) fail(422, tl("Kelgusi sana bilan to'lov kiritib bo'lmaydi."));
  assertOpen(date);
  if (input.enrollmentId && !data.enrollments.concat(pendingEnrollments).some((e) => e.id === input.enrollmentId && e.studentId === s.id)) fail(422, tl("Bu kurs o'quvchiga tegishli emas."));
  if (input.kind === "refund") {
    const refundable = accountOf(data, s.id, todayIso()).credit;
    if (amount > refundable) fail(422, tl("Qaytarish mumkin bo'lgan summa: {0}. Avval majburiyatni tuzating.", money(refundable)));
    if (!String(input.note ?? "").trim()) fail(422, tl("Qaytarish sababini yozing."));
  }
  const year = date.slice(0, 4);
  data.receipts[year] = (data.receipts[year] ?? 0) + 1;
  const seq = data.payments.reduce((max, p) => Math.max(max, Number(p.id.slice(3)) || 0), 0) + 1;
  return {
    id: `TX-${String(seq).padStart(6, "0")}`, receiptNo: `KV-${year}-${String(data.receipts[year]).padStart(6, "0")}`, kind: input.kind, studentId: s.id, branchId: s.branchId,
    enrollmentId: input.enrollmentId, amount, date, methodId: m!.id, reference: String(input.reference ?? "").trim(), note: String(input.note ?? "").trim(), createdAt: new Date().toISOString(),
    createdBy: ctx.user.id, createdByName: ctx.user.fullName, status: "active", voidReason: "", voidedAt: null, voidedByName: "", correctionOf: input.correctionOf ?? null, correctedBy: null,
  };
}
function paymentsRoute(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  need(ctx, "finance.read");
  const scope = branchScope(ctx, query?.branchId);
  if (method === "GET" && !id) {
    const q = String(query.q ?? "").toLowerCase().trim();
    const rows = data.payments.filter((p) => inBranch(scope, p.branchId) && (!query.from || p.date >= query.from) && (!query.to || p.date <= query.to) && (!query.methodId || p.methodId === query.methodId)
      && (!query.kind || p.kind === query.kind) && (query.status ? p.status === query.status : true) && (!query.studentId || p.studentId === query.studentId))
      .map(paymentRow).filter((r) => !q || `${r.studentName} ${r.studentCode} ${r.receiptNo} ${r.id} ${r.reference}`.toLowerCase().includes(q))
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    const live = rows.filter((r) => r.status === "active");
    return { ...paged(rows, query), sum: live.reduce((t, r) => t + signed(r), 0), count: live.length };
  }
  if (method === "GET") {
    const p = byId(data.payments, id ?? "") ?? fail(404, tl("To'lov topilmadi"));
    if (!inBranch(scope, p!.branchId)) fail(403, tl("Boshqa filial"));
    return paymentRow(p!);
  }
  if (method === "POST" && !id) {
    const kind = body?.kind === "refund" ? "refund" : "payment";
    need(ctx, kind === "refund" ? "payments.correct" : "payments.write");
    const s = byId(data.students, body?.studentId ?? "") ?? fail(404, tl("O'quvchi topilmadi"));
    if (!inBranch(branchScope(ctx), s!.branchId)) fail(403, tl("Boshqa filial o'quvchisi"));
    // Idempotency: a repeated request (double click, network retry) returns the first payment instead of creating another.
    const repeat = body?.requestId ? data.payments.find((x) => x.requestId === body.requestId) : undefined;
    if (repeat) return { payment: paymentRow(repeat), account: summaryOf(accountOf(data, s!.id, todayIso())), repeated: true };
    const p = buildPayment(ctx, s!, { kind, amount: body?.amount, methodId: body?.methodId, date: body?.date, reference: body?.reference, note: body?.note, enrollmentId: body?.enrollmentId || null });
    if (body?.requestId) p.requestId = String(body.requestId);
    data.payments.push(p);
    audit(ctx, kind === "refund" ? "payment.refund" : "payment.create", "payment", p.id, `${s!.code} ${fullName(s!)}: ${money(p.amount)} (${byId(data.paymentMethods, p.methodId)?.name})`); persist();
    return { payment: paymentRow(p), account: summaryOf(accountOf(data, s!.id, todayIso())) };
  }
  const p = byId(data.payments, id ?? "") ?? fail(404, tl("To'lov topilmadi"));
  if (!inBranch(branchScope(ctx), p!.branchId)) fail(403, tl("Boshqa filial"));
  need(ctx, "payments.correct");
  if (p!.status !== "active") fail(422, tl("Bu to'lov allaqachon bekor qilingan."));
  const reason = String(body?.reason ?? "").trim();
  if (!reason) fail(422, tl("Sababini yozing."));
  assertOpen(p!.date);
  if (sub === "void") {
    Object.assign(p!, { status: "voided", voidReason: reason, voidedAt: new Date().toISOString(), voidedByName: ctx.user.fullName });
    audit(ctx, "payment.void", "payment", p!.id, `${p!.receiptNo} ${money(p!.amount)}: ${reason}`); persist();
    return paymentRow(p!);
  }
  if (sub === "correct") {
    const s = byId(data.students, p!.studentId)!;
    Object.assign(p!, { status: "voided", voidReason: reason, voidedAt: new Date().toISOString(), voidedByName: ctx.user.fullName });
    try {
      const fixed = buildPayment(ctx, s, { kind: p!.kind, amount: body?.amount ?? p!.amount, methodId: body?.methodId ?? p!.methodId, date: body?.date ?? p!.date, reference: body?.reference ?? p!.reference, note: body?.note ?? p!.note, enrollmentId: body?.enrollmentId === undefined ? p!.enrollmentId : body.enrollmentId || null, correctionOf: p!.id });
      p!.correctedBy = fixed.id;
      data.payments.push(fixed);
      audit(ctx, "payment.correct", "payment", p!.id, `${p!.receiptNo} → ${fixed.receiptNo}: ${reason}`); persist();
      return paymentRow(fixed);
    } catch (e) {
      Object.assign(p!, { status: "active", voidReason: "", voidedAt: null, voidedByName: "" }); // all-or-nothing
      invalidateLedger();
      throw e;
    }
  }
  return fail(404, tl("Noma'lum amal"));
}
function createAdjustment(ctx: Ctx, body: any) {
  need(ctx, "payments.correct");
  const data = getDb();
  const s = byId(data.students, body?.studentId ?? "") ?? fail(404, tl("O'quvchi topilmadi"));
  if (!inBranch(branchScope(ctx), s!.branchId)) fail(403, tl("Boshqa filial o'quvchisi"));
  const ob = accountOf(data, s!.id, todayIso()).obligations.find((o) => o.id === body?.obligationId) ?? fail(404, tl("Majburiyat topilmadi"));
  if (ob!.periodStart > todayIso() || ob!.status === "frozen") fail(422, tl("Faqat boshlangan oy majburiyatini tuzatish mumkin."));
  const amount = amountOf(body?.amount);
  if (amount > ob!.amount) fail(422, tl("Tuzatish summasi {0} dan oshmasin.", money(ob!.amount)));
  const reason = String(body?.reason ?? "").trim();
  if (!reason) fail(422, tl("Sababini yozing."));
  const a = { id: `ADJ-${String(data.adjustments.length + 1).padStart(6, "0")}`, obligationId: ob!.id, enrollmentId: ob!.enrollmentId, studentId: s!.id, branchId: s!.branchId, amount, reason, date: todayIso(), createdAt: new Date().toISOString(), createdByName: ctx.user.fullName };
  data.adjustments.push(a);
  audit(ctx, "obligation.adjust", "obligation", ob!.id, `${s!.code}: −${money(amount)}; ${reason}`); persist();
  return a;
}
function debtRows(ctx: Ctx, query: any): DebtRow[] {
  const data = getDb(); const today = todayIso();
  const scope = branchScope(ctx, query.branchId);
  return data.students.filter((s) => inBranch(scope, s.branchId) && s.status === "active").map((s) => {
    const full = accountOf(data, s.id, today);
    const acc = summaryOf(full);
    const groups = data.enrollments.filter((e) => e.studentId === s.id && (e.status === "active" || e.status === "frozen")).map((e) => byId(data.groups, e.groupId)?.name).join(", ");
    const open = full.obligations.filter((o) => o.balance > 0 && o.status !== "frozen" && (o.periodStart <= today || o.dueDate <= addDaysIso(today, data.billing.dueSoonDays)));
    const startedOpen = open.filter((o) => o.periodStart <= today);
    const last = data.payments.filter((p) => p.studentId === s.id && p.status === "active" && p.kind === "payment").sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))[0];
    const courseOf = (enrollmentId: string) => { const e = byId(data.enrollments, enrollmentId); return e ? byId(data.courses, e.courseId)?.name ?? "—" : "—"; };
    return {
      ...acc, studentId: s.id, studentCode: s.code, studentName: fullName(s), phone: s.phone, guardianPhone: s.guardianPhone, branchId: s.branchId, branchName: byId(data.branches, s.branchId)?.name ?? "—", groups,
      courses: [...new Set((startedOpen.length ? startedOpen : open).map((o) => courseOf(o.enrollmentId)))].join(", "),
      oldestDueDate: open.map((o) => o.dueDate).sort()[0] ?? null,
      lastPaymentDate: last?.date ?? null, lastPaymentAmount: last?.amount ?? 0,
      partial: startedOpen.some((o) => o.paidAmount > 0),
      dueToday: open.some((o) => o.dueDate === today && o.status !== "overdue"),
    };
  });
}
function debts(ctx: Ctx, query: any) {
  need(ctx, "finance.read");
  const q = String(query.q ?? "").toLowerCase().trim();
  const all = debtRows(ctx, query);
  const today = todayIso(), soon = addDaysIso(today, getDb().billing.dueSoonDays);
  let rows = all.filter((r) => r.debt > 0 || (query.filter === "due_soon" && r.status === "due_soon"));
  if (query.filter === "overdue") rows = rows.filter((r) => r.overdue > 0);
  if (query.filter === "today") rows = all.filter((r) => r.dueToday);
  if (query.filter === "due_soon") rows = all.filter((r) => r.overdue === 0 && !!r.oldestDueDate && r.oldestDueDate > today && r.oldestDueDate <= soon);
  if (Number(query.minDays)) rows = rows.filter((r) => r.overdueDays >= Number(query.minDays));
  if (q) rows = rows.filter((r) => `${r.studentName} ${r.studentCode} ${r.phone} ${r.guardianPhone} ${r.groups}`.toLowerCase().includes(q));
  const sort = String(query.sort ?? "days");
  rows.sort((a, b) => sort === "amount" ? b.debt - a.debt : sort === "name" ? a.studentName.localeCompare(b.studentName) : b.overdueDays - a.overdueDays || b.debt - a.debt);
  return { ...paged(rows, query), totalDebt: rows.reduce((t, r) => t + r.debt, 0), totalOverdue: rows.reduce((t, r) => t + r.overdue, 0) };
}
function financeSummary(ctx: Ctx, query: any): FinanceSummary {
  need(ctx, "finance.read");
  const data = getDb(); const today = todayIso();
  const month = typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month) ? query.month : monthOf(today);
  const scope = branchScope(ctx, query.branchId);
  const txs = data.payments.filter((p) => p.status === "active" && inBranch(scope, p.branchId) && monthOf(p.date) === month);
  const rows = debtRows(ctx, { branchId: query.branchId });
  const byMethod = data.paymentMethods.map((m) => { const list = txs.filter((p) => p.methodId === m.id); return { methodId: m.id, name: m.name, amount: list.reduce((t, p) => t + signed(p), 0), count: list.length }; }).filter((m) => m.count);
  const charged = data.students.filter((s) => inBranch(scope, s.branchId)).reduce((t, s) => t + accountOf(data, s.id, today).obligations.filter((o) => o.month === month && o.periodStart <= today && o.status !== "frozen").reduce((x, o) => x + o.amount, 0), 0);
  return {
    month, received: txs.reduce((t, p) => t + signed(p), 0), receivedToday: txs.filter((p) => p.date === today).reduce((t, p) => t + signed(p), 0), charged,
    totalDebt: rows.reduce((t, r) => t + r.debt, 0), overdueDebt: rows.reduce((t, r) => t + r.overdue, 0), debtors: rows.filter((r) => r.debt > 0).length,
    overdueDebtors: rows.filter((r) => r.overdue > 0).length, dueSoon: rows.filter((r) => r.status === "due_soon").length, byMethod,
    byBranch: data.branches.filter((b) => inBranch(scope, b.id)).map((b) => { const br = rows.filter((r) => r.branchId === b.id); return { branchId: b.id, name: b.name, received: txs.filter((p) => p.branchId === b.id).reduce((t, p) => t + signed(p), 0), debt: br.reduce((t, r) => t + r.debt, 0), debtors: br.filter((r) => r.debt > 0).length }; }),
  };
}
function paymentMethods(ctx: Ctx, method: string, id: string | undefined, body: any) {
  const data = getDb();
  if (method === "GET") { need(ctx, "finance.read", "paymentMethods.manage"); return data.paymentMethods; }
  need(ctx, "paymentMethods.manage");
  if (method === "POST") {
    required(body, { name: tl("Nomi") });
    if (data.paymentMethods.some((m) => m.name.toLowerCase() === String(body.name).trim().toLowerCase())) fail(409, tl("Bunday to'lov usuli bor."));
    const m = { id: nextId("pm"), name: storedName(String(body.name).trim()) as string, active: true };
    data.paymentMethods.push(m); audit(ctx, "payment-method.create", "payment-method", m.id, m.name); persist(); return m;
  }
  const m = byId(data.paymentMethods, id ?? "") ?? fail(404, tl("Topilmadi"));
  if (body?.active === false && data.paymentMethods.filter((x) => x.active).length === 1) fail(422, tl("Kamida bitta faol to'lov usuli qolishi kerak."));
  Object.assign(m, pick({ ...body, name: body?.name === undefined ? undefined : storedName(body.name) }, ["name", "active"])); audit(ctx, "payment-method.update", "payment-method", m!.id, `${m!.name}${m!.active ? "" : tl(" (o'chirildi)")}`); persist(); return m;
}
function saveBilling(ctx: Ctx, body: any): BillingSettings {
  const data = getDb();
  const next: BillingSettings = { ...data.billing, ...pick(body, ["defaultMode", "calendarDueDay", "graceDays", "firstCalendarMonth", "freezePolicy", "dueSoonDays", "roundTo"]) };
  if (!["enrollment", "calendar"].includes(next.defaultMode)) fail(422, tl("To'lov tartibi noto'g'ri"));
  if (!Number.isInteger(next.calendarDueDay) || next.calendarDueDay < 1 || next.calendarDueDay > 28) fail(422, tl("To'lov kuni 1 dan 28 gacha bo'lsin."));
  if (!Number.isInteger(next.graceDays) || next.graceDays < 0 || next.graceDays > 31) fail(422, tl("Imtiyozli kunlar 0 dan 31 gacha bo'lsin."));
  if (!Number.isInteger(next.dueSoonDays) || next.dueSoonDays < 0 || next.dueSoonDays > 31) fail(422, tl("Ogohlantirish kunlari 0 dan 31 gacha bo'lsin."));
  if (![1, 100, 1000].includes(next.roundTo)) fail(422, tl("Yaxlitlash 1, 100 yoki 1000 so'm bo'lsin."));
  if (!["full", "prorated"].includes(next.firstCalendarMonth) || !["skip", "charge"].includes(next.freezePolicy)) fail(422, tl("Qoida qiymati noto'g'ri."));
  const changed = Object.keys(next).filter((k) => (next as any)[k] !== (data.billing as any)[k]);
  data.billing = next;
  audit(ctx, "billing.update", "billing", "-", changed.map((k) => `${k}=${(next as any)[k]}`).join(", ") || tl("o'zgarishsiz")); persist();
  return next;
}

// ---- accounting reports ----------------------------------------------------------------------------
const summary = ({ sheets: _s, checks: _c, ...rest }: MonthlyReport): MonthlyReportSummary => rest;
function accounting(ctx: Ctx, method: string, id: string | undefined, rid: string | undefined, action: string | undefined, query: any, body: any) {
  const data = getDb();
  need(ctx, "accounting.export", "accounting.approve");
  // Administrators: their branch only. Directors and managers: one branch or all (null).
  const scopeOf = (requested: unknown) => (BRANCH_PINNED.includes(ctx.user.role) ? ctx.user.branchId : typeof requested === "string" && requested ? requested : null);
  const mayOpen = (r: MonthlyReport) => !BRANCH_PINNED.includes(ctx.user.role) || r.branchId === ctx.user.branchId;
  const versionsOf = (month: string, scope: string | null) => data.reports.filter((r) => r.month === month && r.branchId === scope).sort((a, b) => b.version - a.version).map(summary);
  if (id === "monthly" && method === "GET") {
    const res = monthlyOf(String(query.month ?? ""), scopeOf(query.branchId));
    // GET /accounting/monthly/{code}: one sheet with its rows (opened on demand).
    if (rid) return res.report.sheets.find((s) => s.code === rid) ?? fail(404, tl("Varaq topilmadi"));
    // summary=1: totals, checks and sheet headers only — the screen loads rows when a section is opened.
    if (query.summary) return { ...res, report: { ...res.report, sheets: res.report.sheets.map((s) => ({ ...s, rowCount: s.rows.length, rows: [] })) } };
    return res;
  }
  function monthlyOf(month: string, scope: string | null): AccountingMonthly {
    if (!/^\d{4}-\d{2}$/.test(month)) fail(422, tl("Oyni tanlang"));
    if (month > monthOf(todayIso())) fail(422, tl("Kelgusi oy uchun hisobot yo'q."));
    const latest = latestReport(month, scope);
    const prepared = latest ? summary(latest) : null;
    if (latest && (latest.status === "approved" || latest.status === "archived")) return { report: latest, prepared, versions: versionsOf(month, scope) };
    const live: MonthlyReport = {
      id: latest?.id ?? `LIVE-${month}-${scope ?? "ALL"}`, month, version: latest?.version ?? 0, status: latest ? "draft" : "live", branchId: scope,
      generatedAt: new Date().toISOString(), generatedByName: latest?.generatedByName ?? ctx.user.fullName, automatic: latest?.automatic ?? false, approvedAt: null, approvedByName: "", archivedAt: null,
      correctionReason: latest?.correctionReason ?? "", supersedes: latest?.supersedes ?? null, ...buildMonthlyReport(data, month, scope),
    };
    return { report: live, prepared, versions: versionsOf(month, scope) };
  }
  if (id !== "reports") return fail(404, tl("Noma'lum amal"));
  if (method === "GET" && !rid) {
    const scope = scopeOf(query.branchId);
    return data.reports.filter((r) => r.branchId === scope && (!query.month || r.month === query.month)).sort((a, b) => b.month.localeCompare(a.month) || b.version - a.version).map(summary);
  }
  if (method === "GET") {
    const r = byId(data.reports, rid ?? "") ?? fail(404, tl("Hisobot topilmadi"));
    if (!mayOpen(r!)) fail(403, tl("Ruxsat yo'q"));
    return r;
  }
  // Preparing, refreshing, approving and correcting the final report: director only.
  need(ctx, "accounting.approve");
  if (method === "POST" && !rid) {
    const month = String(body?.month ?? "");
    const scope = scopeOf(body?.branchId);
    if (!/^\d{4}-\d{2}$/.test(month)) fail(422, tl("Oyni tanlang"));
    if (month > monthOf(todayIso())) fail(422, tl("Kelgusi oy uchun hisobot yaratib bo'lmaydi."));
    const latest = latestReport(month, scope);
    if (latest && (latest.status === "approved" || latest.status === "archived")) fail(409, tl("{0} hisoboti tasdiqlangan. O'zgartirish uchun \"Tuzatish versiyasi\"ni oching.", monthLabel(month)));
    if (latest && latest.status === "draft") {
      Object.assign(latest, buildMonthlyReport(data, month, scope), { generatedAt: new Date().toISOString(), generatedByName: ctx.user.fullName, automatic: false });
      audit(ctx, "report.refresh", "report", latest.id, `${monthLabel(month)} v${latest.version}`); persist();
      return latest;
    }
    const r = createReport(month, scope, ctx.user.fullName, false);
    audit(ctx, "report.generate", "report", r.id, monthLabel(month)); persist();
    return r;
  }
  const r = byId(data.reports, rid ?? "") ?? fail(404, tl("Hisobot topilmadi"));
  if (!mayOpen(r!)) fail(403, tl("Ruxsat yo'q"));
  return reportAction(ctx, r!, action ?? "", body);
}
function reportAction(ctx: Ctx, r: MonthlyReport, action: string, body: any) {
  const data = getDb();
  need(ctx, "accounting.approve");
  if (action === "approve") {
    if (r.status !== "draft") fail(422, tl("Faqat qoralamani tasdiqlash mumkin."));
    if (r.month >= monthOf(todayIso())) fail(422, tl("Oy hali tugamagan — tasdiqlash oy tugagach mumkin."));
    Object.assign(r, buildMonthlyReport(data, r.month, r.branchId), { generatedAt: new Date().toISOString() }); // approve what the records say now
    if (!r.checksOk) fail(422, tl("Tekshiruvlar o'tmadi. Avval farqlarni tuzating va hisobotni yangilang."));
    const prev = r.supersedes ? byId(data.reports, r.supersedes) : undefined;
    if (prev) prev.status = "superseded";
    Object.assign(r, { status: "approved", approvedAt: new Date().toISOString(), approvedByName: ctx.user.fullName });
    audit(ctx, "report.approve", "report", r.id, `${monthLabel(r.month)} v${r.version}`); persist(); return r;
  }
  if (action === "archive") {
    if (r.status !== "approved") fail(422, tl("Faqat tasdiqlangan hisobotni arxivlash mumkin."));
    Object.assign(r, { status: "archived", archivedAt: new Date().toISOString() });
    audit(ctx, "report.archive", "report", r.id, `${monthLabel(r.month)} v${r.version}`); persist(); return r;
  }
  if (action === "correct") {
    if (r.status !== "approved" && r.status !== "archived") fail(422, tl("Tuzatish versiyasi faqat tasdiqlangan hisobotdan ochiladi."));
    if (latestReport(r.month, r.branchId)?.id !== r.id) fail(409, tl("Bu oy uchun yangiroq versiya bor."));
    const reason = String(body?.reason ?? "").trim();
    if (!reason) fail(422, tl("Tuzatish sababini yozing."));
    const next = createReport(r.month, r.branchId, ctx.user.fullName, false, r, reason);
    audit(ctx, "report.correct", "report", next.id, `${monthLabel(r.month)} v${next.version}: ${reason}`); persist(); return next;
  }
  return fail(404, tl("Noma'lum amal"));
}

// ---- dashboards & reports -------------------------------------------------------------------
function adminDashboard(ctx: Ctx, query: any): AdminDashboard {
  need(ctx, "reports.branch", "reports.network");
  const data = getDb(); const scope = branchScope(ctx, query?.branchId); const today = todayIso(); const now = nowHm();
  const lessons = data.lessons.filter((l) => inBranch(scope, l.branchId));
  const todays = lessons.filter((l) => l.date === today && l.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start));
  const in3 = isoDate(addDays(new Date(), 3));
  const upcoming = lessons.filter((l) => l.date > today && l.date <= in3 && l.status === "scheduled").sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 12);
  const since7 = isoDate(addDays(new Date(), -7));
  const recs = recordsWhere((l) => inBranch(scope, l.branchId) && l.date >= since7);
  const busyNow = new Set(todays.filter((l) => l.start <= now && now < l.end).map((l) => l.roomId));
  const freeRoomsNow = data.rooms.filter((r) => inBranch(scope, r.branchId) && r.active && !r.online && !busyNow.has(r.id)).map((r) => {
    const next = todays.find((l) => l.roomId === r.id && l.start > now);
    return { id: r.id, name: r.name, freeUntil: next?.start ?? null };
  });
  const horizon = isoDate(addDays(new Date(), 14));
  const window = lessons.filter((l) => l.date >= today && l.date <= horizon && l.status !== "cancelled");
  const conflicts: AdminDashboard["conflicts"] = []; const seen = new Set<string>();
  window.forEach((a) => conflictsFor(a).forEach((c) => {
    const key = [a.id, c.lessonId].sort().join("|"); if (seen.has(key)) { const hit = conflicts.find((x) => [x.a.id, x.b.id].sort().join("|") === key); if (hit && !hit.kinds.includes(c.kind)) hit.kinds.push(c.kind); return; }
    seen.add(key); conflicts.push({ a: lessonRow(a), b: lessonRow(byId(data.lessons, c.lessonId)!), kinds: [c.kind] });
  }));
  const missing = lessons.filter((l) => l.status !== "cancelled" && !l.attendanceTaken && (l.date < today || (l.date === today && l.end <= now)) && l.date >= isoDate(addDays(new Date(), -data.settings.attendanceEditDays)));
  const activeStudentIds = new Set(data.enrollments.filter((e) => e.status === "active" && inBranch(scope, e.branchId)).map((e) => e.studentId));
  const result: AdminDashboard = {
    todayLessons: todays.map(lessonRow), upcomingLessons: upcoming.map(lessonRow),
    newRegistrations7d: data.students.filter((s) => inBranch(scope, s.branchId) && s.registeredAt >= addDays(new Date(), -7).toISOString()).length,
    activeStudents: activeStudentIds.size, activeGroups: data.groups.filter((g) => inBranch(scope, g.branchId) && g.status === "active").length,
    attendanceRate7d: rate(recs), freeRoomsNow, conflicts, missingAttendance: missing.map(lessonRow).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
    newApplications: data.applications.filter((a) => inBranch(scope, a.branchId) && a.status === "new").length,
    newStudents: data.students.filter((s) => inBranch(scope, s.branchId) && s.registeredAt >= addDays(new Date(), -7).toISOString()).sort((a, b) => b.registeredAt.localeCompare(a.registeredAt)).slice(0, 8)
      .map((s) => ({ id: s.id, name: fullName(s), code: s.code, registeredAt: s.registeredAt, groups: data.enrollments.filter((e) => e.studentId === s.id && e.status === "active").map((e) => byId(data.groups, e.groupId)?.name).join(", ") })),
    atRisk: (() => {
      const since30 = isoDate(addDays(new Date(), -30));
      return data.enrollments.filter((e) => e.status === "active" && inBranch(scope, e.branchId)).map((e) => {
        const r = rate(recordsWhere((l, x) => l.groupId === e.groupId && x.studentId === e.studentId && l.date >= since30));
        const s = byId(data.students, e.studentId)!;
        return { studentId: s.id, name: fullName(s), groupName: byId(data.groups, e.groupId)?.name ?? "—", attendanceRate: r ?? 100 };
      }).filter((x) => x.attendanceRate < 75).sort((a, b) => a.attendanceRate - b.attendanceRate).slice(0, 6);
    })(),
  };
  if (can(ctx, "finance.read")) {
    const rows = debtRows(ctx, { branchId: query?.branchId });
    const todayTx = data.payments.filter((p) => p.status === "active" && p.date === today && inBranch(scope, p.branchId));
    const soon = addDaysIso(today, data.billing.dueSoonDays);
    const overdue = rows.filter((r) => r.overdue > 0).sort((a, b) => b.overdueDays - a.overdueDays || b.overdue - a.overdue);
    const dueToday = rows.filter((r) => r.dueToday && r.overdue === 0);
    const upcoming = rows.filter((r) => r.overdue === 0 && !r.dueToday && !!r.oldestDueDate && r.oldestDueDate > today && r.oldestDueDate <= soon).sort((a, b) => a.oldestDueDate!.localeCompare(b.oldestDueDate!));
    result.finance = {
      receivedToday: todayTx.reduce((t, p) => t + signed(p), 0), paymentsToday: todayTx.filter((p) => p.kind === "payment").length,
      overdueDebtors: overdue.length, overdueDebt: rows.reduce((t, r) => t + r.overdue, 0), dueSoon: upcoming.length, dueTodayCount: dueToday.length,
      overdue: overdue.slice(0, 6), dueToday: dueToday.slice(0, 6), upcoming: upcoming.slice(0, 6),
    };
  }
  return result;
}
function monthEnds(n: number) { const out: Date[] = []; const d = new Date(); for (let i = n - 1; i >= 0; i -= 1) out.push(new Date(d.getFullYear(), d.getMonth() - i + 1, 0, 23, 59)); return out; }

/** Branch report. Attendance and grades cover the last 30 days; growth covers `months` month-ends. */
function branchReport(branchId: string, months = 6): BranchReport {
  const data = getDb(); const branch = byId(data.branches, branchId) ?? fail(404, tl("Filial topilmadi"));
  const groups = data.groups.filter((g) => g.branchId === branchId && g.status === "active");
  const ens = data.enrollments.filter((e) => e.branchId === branchId);
  const active = new Set(ens.filter((e) => e.status === "active").map((e) => e.studentId));
  const growth = monthEnds(Math.min(12, Math.max(3, months))).map((end) => {
    const iso = isoDate(end);
    return { label: MONTHS[end.getMonth()], detail: `${MONTHS_FULL[end.getMonth()]} ${end.getFullYear()}`, value: new Set(ens.filter((e) => e.startDate <= iso && (!e.endDate || e.endDate > iso)).map((e) => e.studentId)).size };
  });
  const since90 = isoDate(addDays(new Date(), -90));
  const terminated = new Set(ens.filter((e) => e.status === "terminated" && (e.endDate ?? "") >= since90).map((e) => e.studentId));
  const since30 = isoDate(addDays(new Date(), -30));
  const recs = recordsWhere((l) => l.branchId === branchId && l.date >= since30);
  const capacity = groups.reduce((s, g) => s + g.capacity, 0);
  const enrolled = groups.reduce((s, g) => s + data.enrollments.filter((e) => e.groupId === g.id && e.status === "active").length, 0);
  const rooms = data.rooms.filter((r) => r.branchId === branchId && !r.online && r.active).map((r) => {
    const hours = groups.filter((g) => g.roomId === r.id).reduce((s, g) => s + (g.days.length * g.durationMinutes) / 60, 0);
    return { id: r.id, name: r.name, utilization: Math.min(100, Math.round((hours / (6 * 12)) * 100)) };
  });
  return {
    branchId, branchName: branch!.name, activeStudents: active.size, growth,
    groupOccupancy: pct(enrolled, capacity), attendanceRate: rate(recs), averageGrade: gradesOf(recs),
    retention: pct(active.size, active.size + terminated.size), roomUtilization: rooms.length ? Math.round(rooms.reduce((s, r) => s + r.utilization, 0) / rooms.length) : null,
    teachers: data.teachers.filter((t) => t.branchId === branchId).map((t) => { const tr = recordsWhere((l) => l.teacherId === t.id); const row = teacherRow(t);
      return { id: t.id, name: fullName(t), weeklyHours: row.weeklyHours, groups: row.groups, attendanceRate: rate(tr), averageGrade: gradesOf(tr), onTime: row.attendanceOnTime }; }),
    courses: data.courses.map((c) => { const cg = groups.filter((g) => g.courseId === c.id); const ids = new Set(cg.map((g) => g.id)); const cr = recordsWhere((l) => ids.has(l.groupId));
      return { id: c.id, name: c.name, students: new Set(data.enrollments.filter((e) => ids.has(e.groupId) && e.status === "active").map((e) => e.studentId)).size, averageGrade: gradesOf(cr) }; })
      .filter((c) => c.students > 0).sort((a, b) => b.students - a.students),
    rooms, groups: groups.map((g) => { const r = groupRow(g); return { id: g.id, name: g.name, enrolled: r.enrolled, capacity: g.capacity, attendanceRate: r.attendanceRate }; }),
  };
}
/**
 * GET /attendance/journal — one row per held/planned lesson for reviewing attendance (manager, director).
 * Read-only; needs attendance.read. Cancelled lessons are left out.
 */
function attendanceJournal(ctx: Ctx, query: any): AttendanceJournal {
  need(ctx, "attendance.read");
  const data = getDb(); const today = todayIso(); const now = nowHm();
  const from = DATE.test(String(query.from ?? "")) ? String(query.from) : today;
  const to = DATE.test(String(query.to ?? "")) ? String(query.to) : from;
  if (from > to) fail(422, tl("Davr boshi oxiridan keyin bo'lmasin"));
  if (diffDaysIso(to, from) > 62) fail(422, tl("Davr ko'pi bilan 62 kun bo'lsin"));
  const groups = new Map(visibleGroups(ctx, query.branchId).map((g) => [g.id, g]));
  const groupId = typeof query.groupId === "string" && query.groupId ? query.groupId : null;
  const rows: AttendanceJournalRow[] = data.lessons
    .filter((l) => groups.has(l.groupId) && (!groupId || l.groupId === groupId) && l.status !== "cancelled" && l.date >= from && l.date <= to)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .map((l) => {
      const r = lessonRow(l);
      const recs = data.attendance[l.id] ?? [];
      const started = l.date < today || (l.date === today && l.start <= now);
      const status: AttendanceJournalRow["status"] = l.attendanceTaken ? "taken" : started ? "missing" : "not_started";
      return {
        lessonId: l.id, date: l.date, start: l.start, end: l.end, groupId: l.groupId, groupName: r.groupName, courseName: r.courseName,
        branchId: l.branchId, branchName: byId(data.branches, l.branchId)?.name ?? "—", teacherName: r.teacherName, roomName: r.roomName,
        students: l.attendanceTaken ? recs.length : r.studentCount, status,
        absent: l.attendanceTaken ? recs.filter((x) => x.mark === "absent").length : null,
        late: l.attendanceTaken ? recs.filter((x) => x.mark === "late").length : null,
      };
    });
  const count = (s: AttendanceJournalRow["status"]) => rows.filter((x) => x.status === s).length;
  return { from, to, rows, totals: { lessons: rows.length, taken: count("taken"), missing: count("missing"), notStarted: count("not_started"), absent: rows.reduce((t, x) => t + (x.absent ?? 0), 0) } };
}
const diffDaysIso = (later: string, earlier: string) => Math.round((new Date(`${later}T00:00:00Z`).getTime() - new Date(`${earlier}T00:00:00Z`).getTime()) / 86400000);

function reports(ctx: Ctx, kind: string | undefined, query: any): unknown {
  const data = getDb();
  if (kind === "admin") {
    need(ctx, "reports.branch", "reports.network");
    const scope = branchScope(ctx, query.branchId);
    const days = Number(query.days) || 30; const since = addDays(new Date(), -days);
    const students = data.students.filter((s) => inBranch(scope, s.branchId) && s.registeredAt >= since.toISOString()).sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
    const weeks = Math.ceil(days / 7);
    const registrations = Array.from({ length: weeks }, (_, i) => { const from = addDays(new Date(), -(weeks - i) * 7); const to = addDays(from, 7);
      const end = addDays(to, -1);
      return { label: `${from.getDate()}-${MONTHS[from.getMonth()].toLowerCase()}`, detail: tl("{0}-{1} – {2}-{3} haftasi", from.getDate(), MONTHS_GEN[from.getMonth()], end.getDate(), MONTHS_GEN[end.getMonth()]), value: students.filter((s) => s.registeredAt >= from.toISOString() && s.registeredAt < to.toISOString()).length }; });
    const lessons = data.lessons.filter((l) => inBranch(scope, l.branchId) && l.date >= isoDate(since) && l.date <= todayIso());
    const result: AdminReport = {
      registrations, newStudents: students.map((s) => ({ id: s.id, name: fullName(s), registeredAt: s.registeredAt, groups: data.enrollments.filter((e) => e.studentId === s.id).map((e) => byId(data.groups, e.groupId)?.name).join(", ") })),
      groups: data.groups.filter((g) => inBranch(scope, g.branchId) && g.status === "active").map((g) => { const r = groupRow(g); return { id: g.id, name: g.name, enrolled: r.enrolled, capacity: g.capacity, attendanceRate: r.attendanceRate }; }),
      cancelledLessons: lessons.filter((l) => l.status === "cancelled").length, lessonsHeld: lessons.filter((l) => l.status === "done").length,
      attendanceRate: rate(recordsWhere((l) => inBranch(scope, l.branchId) && l.date >= isoDate(since))),
    };
    return result;
  }
  if (kind === "branch") {
    const months = Number(query.months) || 6;
    if (can(ctx, "reports.network")) return branchReport(String(query.branchId || data.branches[0].id), months);
    need(ctx, "reports.branch");
    return branchReport(ctx.user.branchId ?? fail(403, tl("Filial biriktirilmagan")), months);
  }
  if (kind === "network") {
    need(ctx, "reports.network");
    const branches = data.branches.filter((b) => b.active).map((b) => { const { teachers: _t, rooms: _r, groups: _g, ...rest } = branchReport(b.id, Number(query.months) || 6); return rest; });
    const since30 = isoDate(addDays(new Date(), -30));
    const allRecs = recordsWhere((l) => l.date >= since30);
    const activeAll = branches.reduce((s, b) => s + b.activeStudents, 0);
    const result: NetworkReport = { branches, totals: { activeStudents: activeAll, attendanceRate: rate(allRecs), averageGrade: gradesOf(allRecs), retention: avg(branches.map((b) => b.retention ?? 0)) } };
    return result;
  }
  if (kind === "section") return sectionReport(ctx, query);
  if (kind === "teacher") {
    need(ctx, "reports.teacher");
    const groups = visibleGroups(ctx).filter((g) => g.status === "active");
    const result: TeacherReport = {
      groups: groups.map((g) => { const r = recordsWhere((l) => l.groupId === g.id); return { id: g.id, name: g.name, students: groupRow(g).enrolled, attendanceRate: rate(r), averageGrade: gradesOf(r) }; }),
      atRisk: groups.flatMap((g) => data.enrollments.filter((e) => e.groupId === g.id && e.status === "active").map((e) => {
        const r = recordsWhere((l, x) => l.groupId === g.id && x.studentId === e.studentId); const ar = rate(r); const gr = gradesOf(r);
        const reasons = [ar !== null && ar < 80 ? `davomat ${ar}%` : "", gr !== null && gr < 7 ? `o'rtacha baho ${gr}` : ""].filter(Boolean);
        return reasons.length ? { studentId: e.studentId, name: fullName(byId(data.students, e.studentId)!), groupName: g.name, attendanceRate: ar, averageGrade: gr, reason: reasons.join(", ") } : null;
      }).filter((x): x is NonNullable<typeof x> => !!x)),
    };
    return result;
  }
  return fail(404, tl("Hisobot topilmadi"));
}
function progress(ctx: Ctx, studentId: string): StudentProgress {
  const data = getDb(); const student = byId(data.students, studentId) ?? fail(404, tl("O'quvchi topilmadi"));
  let ens = data.enrollments.filter((e) => e.studentId === studentId);
  if (isRole(ctx, "teacher")) { const own = teacherGroupIds(ctx); ens = ens.filter((e) => own.has(e.groupId)); }
  const groupIds = new Set(ens.map((e) => e.groupId));
  const lessons = data.lessons.filter((l) => groupIds.has(l.groupId)).sort((a, b) => b.date.localeCompare(a.date));
  const attendance = lessons.flatMap((l) => (data.attendance[l.id] ?? []).filter((r) => r.studentId === studentId).map((r) => { const t = byId(data.teachers, l.teacherId); return { id: `${l.id}:${r.studentId}`, lessonId: l.id, date: l.date, start: l.start, end: l.end, courseName: byId(data.courses, l.courseId)?.name ?? "—", groupName: byId(data.groups, l.groupId)?.name ?? "—", teacherName: t ? fullName(t) : "—", mark: r.mark, topic: l.topic, note: r.note ?? "" }; }));
  const today = todayIso();
  const homework = lessons.filter((l) => l.homework && l.status !== "cancelled" && l.date >= isoDate(addDays(new Date(), -14))).map((l) => {
    const next = data.lessons.filter((x) => x.groupId === l.groupId && x.date > l.date && x.status !== "cancelled").sort((a, b) => a.date.localeCompare(b.date))[0];
    return { lessonId: l.id, date: l.date, courseName: byId(data.courses, l.courseId)?.name ?? "—", text: l.homework, due: next?.date ?? today };
  });
  return {
    student: student!, attendance, homework,
    courses: ens.map((e) => {
      const g = byId(data.groups, e.groupId); const t = g ? byId(data.teachers, g.teacherId) : undefined;
      const recs = data.lessons.filter((l) => l.groupId === e.groupId).flatMap((l) => (data.attendance[l.id] ?? []).filter((r) => r.studentId === studentId).map((r) => ({ r, l })));
      return { enrollment: e, courseName: byId(data.courses, e.courseId)?.name ?? "—", groupName: g?.name ?? "—", teacherName: t ? fullName(t) : "—",
        schedule: g ? { days: g.days, start: g.startTime, end: addMinutes(g.startTime, g.durationMinutes), roomName: byId(data.rooms, g.roomId)?.name ?? "—" } : null,
        attendanceRate: rate(recs.map((x) => x.r)), averageGrade: gradesOf(recs.map((x) => x.r)),
        grades: recs.filter((x) => x.r.grade !== null).map((x) => ({ date: x.l.date, value: x.r.grade!, topic: x.l.topic })).sort((a, b) => b.date.localeCompare(a.date)) };
    }),
  };
}

function usersRoute(ctx: Ctx, method: string, id: string | undefined, sub: string | undefined, query: any, body: any) {
  const data = getDb();
  need(ctx, "users.manage");
  if (method === "GET") { const q = String(query.q ?? "").toLowerCase(); return data.users.filter((u) => (!query.role || u.role === query.role) && (!q || `${u.fullName} ${u.username}`.toLowerCase().includes(q))); }
  const temp = () => `K${Math.random().toString(36).slice(2, 8)}!`;
  const NEEDS_BRANCH: Role[] = ["admin", "teacher", "student"];
  if (method === "POST" && !id) {
    required(body, { username: tl("Login"), fullName: tl("F.I.Sh."), role: tl("Rol") });
    if (!(ROLES as readonly string[]).includes(body.role)) fail(422, tl("Rol noto'g'ri"));
    if (data.users.some((u) => u.username === body.username)) fail(409, tl("Bu login band"));
    if (NEEDS_BRANCH.includes(body.role) && !body.branchId) fail(422, tl("Bu rol uchun filialni tanlang"));
    const user: User = { id: nextId("u"), username: body.username, fullName: body.fullName, role: body.role, branchId: NEEDS_BRANCH.includes(body.role) ? body.branchId : null, personId: body.personId || null, active: true, email: body.email ?? "", lastLoginAt: null };
    const temporaryPassword = temp(); data.users.push(user); data.passwords[user.id] = temporaryPassword;
    audit(ctx, "user.create", "user", user.id, `${user.username} (${user.role})`); persist(); return { user, temporaryPassword };
  }
  const user = byId(data.users, id ?? "") ?? fail(404, tl("Foydalanuvchi topilmadi"));
  if (sub === "reset-password") { const temporaryPassword = temp(); data.passwords[user!.id] = temporaryPassword; audit(ctx, "user.reset-password", "user", user!.id, user!.username); persist(); return { temporaryPassword }; }
  if (user!.id === ctx.user.id && (body?.active === false || (body?.role && body.role !== user!.role))) fail(422, tl("O'z hisobingizni bloklab yoki rolini o'zgartirib bo'lmaydi"));
  if (body?.role && NEEDS_BRANCH.includes(body.role) && !(body.branchId ?? user!.branchId)) fail(422, tl("Bu rol uchun filialni tanlang"));
  Object.assign(user, pick(body, ["fullName", "role", "branchId", "email", "active"]));
  audit(ctx, "user.update", "user", user!.id, JSON.stringify(pick(body, ["role", "branchId", "active"]))); persist(); return user;
}

// ---- operational report sections ---------------------------------------------------------------
/** Who may open each section (in addition to reports.branch / reports.network). */
export const SECTION_NEEDS: Record<ReportSectionKey, Permission[]> = {
  students: [], courses: [], lessons: [],
  attendance: ["attendance.read"],
  payments: ["finance.read"], debts: ["finance.read"], expenses: ["finance.read"],
};
const ENROLLMENT_UZ = tmap({ active: "Faol", frozen: "Muzlatilgan", terminated: "To'xtatilgan", completed: "Tugatgan" } as const, ["active","frozen","terminated","completed"]);
const WEEKDAY_UZ = tmap(["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"]);
const col = (key: string, label: string, type: SheetColumn["type"], link?: SheetColumn["link"]): SheetColumn => (link ? { key, label, type, link } : { key, label, type });
const card = (key: string, label: string, value: number | null, kind: ReportCard["kind"] = "int", extra: Partial<ReportCard> = {}): ReportCard => ({ key, label, value, kind, ...extra });
const inPeriod = (date: string, from: string, to: string) => date >= from && date <= to;

function sectionReport(ctx: Ctx, query: any): SectionReport {
  const section = String(query.section ?? "") as ReportSectionKey;
  if (!(section in SECTION_NEEDS)) fail(404, tl("Hisobot topilmadi"));
  need(ctx, "reports.branch", "reports.network");
  if (SECTION_NEEDS[section].length) need(ctx, ...SECTION_NEEDS[section]);
  const today = todayIso();
  const from = DATE.test(String(query.from ?? "")) ? String(query.from) : `${today.slice(0, 8)}01`;
  const to = DATE.test(String(query.to ?? "")) ? String(query.to) : today;
  if (from > to) fail(422, tl("Davr boshi oxiridan keyin bo'lmasin"));
  const scope = branchScope(ctx, query.branchId);
  const built = buildSection(section, from, to, scope);
  let branches: SectionReport["branches"] = null;
  if (scope === null && section !== "expenses") {
    const list = getDb().branches.filter((b) => b.active);
    branches = {
      columns: [col("branch", tl("Filial"), "text"), ...built.cards.map((c) => col(c.key, c.label, c.kind === "money" ? "money" : c.kind === "pct" ? "pct" : "int"))],
      rows: list.map((b) => ({ branchId: b.id, branch: b.name, ...Object.fromEntries(buildSection(section, from, to, b.id).cards.map((c) => [c.key, c.value])) })),
    };
  }
  return { section, from, to, branchId: scope, ...built, branches };
}

function buildSection(section: ReportSectionKey, from: string, to: string, scope: string | null): Pick<SectionReport, "cards" | "columns" | "rows" | "missingSource"> {
  const data = getDb(); const today = todayIso(); const now = nowHm();
  const bn = (id: string) => byId(data.branches, id)?.name ?? "—";
  const cn = (id: string) => byId(data.courses, id)?.name ?? "—";
  const tn = (id: string) => { const t = byId(data.teachers, id); return t ? fullName(t) : "—"; };
  const past = (l: Lesson) => l.date < today || (l.date === today && l.end <= now);
  const periodLessons = data.lessons.filter((l) => inBranch(scope, l.branchId) && inPeriod(l.date, from, to));

  if (section === "students") {
    const ens = data.enrollments.filter((e) => inBranch(scope, e.branchId) && e.startDate <= to && (!e.endDate || e.endDate >= from));
    const rows: SheetRow[] = ens.map((e) => { const s = byId(data.students, e.studentId)!; return {
      studentId: s.id, student: fullName(s), code: s.code, phone: s.phone, branch: bn(e.branchId), course: cn(e.courseId), groupId: e.groupId, group: byId(data.groups, e.groupId)?.name ?? "—",
      startDate: e.startDate, endDate: e.endDate ?? "", status: ENROLLMENT_UZ[e.status] }; }).sort((a, b) => String(a.student).localeCompare(String(b.student)));
    return {
      cards: [
        card("students", tl("O'qigan o'quvchilar"), new Set(ens.map((e) => e.studentId)).size),
        card("registered", tl("Yangi ro'yxatdan o'tganlar"), data.students.filter((s) => inBranch(scope, s.branchId) && inPeriod(s.registeredAt.slice(0, 10), from, to)).length),
        card("started", tl("Yangi yozilishlar"), ens.filter((e) => inPeriod(e.startDate, from, to)).length),
        card("ended", tl("Tugagan / to'xtatilgan"), ens.filter((e) => !!e.endDate && inPeriod(e.endDate, from, to)).length),
      ],
      columns: [col("student", tl("O'quvchi"), "text", "student"), col("code", "ID", "id"), col("phone", tl("Telefon"), "text"), col("branch", tl("Filial"), "text"), col("course", tl("Kurs"), "text"), col("group", tl("Guruh"), "text", "group"), col("startDate", tl("Boshlagan"), "date"), col("endDate", tl("Tugagan"), "date"), col("status", tl("Holat"), "text")],
      rows,
    };
  }
  if (section === "courses") {
    const groups = data.groups.filter((g) => inBranch(scope, g.branchId) && g.startDate <= to && (g.status === "active" || (g.endDate ?? "") >= from));
    const rows: SheetRow[] = groups.map((g) => { const r = groupRow(g); return {
      groupId: g.id, group: g.name, course: r.courseName, branch: bn(g.branchId), teacher: r.teacherName, room: r.roomName, schedule: `${g.days.map((d) => WEEKDAY_UZ[d - 1]).join(", ")} ${g.startTime}`,
      enrolled: r.enrolled, capacity: g.capacity, occupancy: pct(r.enrolled, g.capacity), held: periodLessons.filter((l) => l.groupId === g.id && l.status !== "cancelled" && past(l)).length,
      status: g.status === "active" ? tl("Faol") : tl("Yopilgan") }; }).sort((a, b) => String(a.course).localeCompare(String(b.course)) || String(a.group).localeCompare(String(b.group)));
    const enrolled = rows.reduce((t, r) => t + Number(r.enrolled), 0); const capacity = rows.reduce((t, r) => t + Number(r.capacity), 0);
    return {
      cards: [card("courses", tl("Kurslar"), new Set(groups.map((g) => g.courseId)).size), card("groups", tl("Guruhlar"), groups.length), card("enrolled", tl("Guruhlardagi o'quvchilar"), enrolled), card("occupancy", tl("Guruhlar bandligi"), pct(enrolled, capacity), "pct")],
      columns: [col("group", tl("Guruh"), "text", "group"), col("course", tl("Kurs"), "text"), col("branch", tl("Filial"), "text"), col("teacher", tl("Ustoz"), "text"), col("room", tl("Xona"), "text"), col("schedule", tl("Jadval"), "text"), col("enrolled", tl("O'quvchilar"), "int"), col("capacity", tl("Sig'im"), "int"), col("occupancy", tl("Bandlik"), "pct"), col("held", tl("O'tilgan darslar"), "int"), col("status", tl("Holat"), "text")],
      rows,
    };
  }
  if (section === "lessons") {
    const sorted = [...periodLessons].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const rows: SheetRow[] = sorted.map((l) => { const r = lessonRow(l); return {
      date: l.date, time: `${l.start}–${l.end}`, groupId: l.groupId, group: r.groupName, course: r.courseName, branch: bn(l.branchId), teacher: r.teacherName, room: r.roomName,
      status: l.status === "cancelled" ? tl("Bekor qilingan") : past(l) ? tl("O'tilgan") : tl("Rejada"), note: l.cancelReason || "" }; });
    return {
      cards: [card("total", tl("Rejadagi darslar"), sorted.length), card("held", tl("O'tilgan darslar"), sorted.filter((l) => l.status !== "cancelled" && past(l)).length, "int", { tone: "success" }),
        card("cancelled", tl("Bekor qilingan"), sorted.filter((l) => l.status === "cancelled").length, "int", { tone: "warning" }), card("upcoming", tl("Hali o'tilmagan"), sorted.filter((l) => l.status !== "cancelled" && !past(l)).length)],
      columns: [col("date", tl("Sana"), "date"), col("time", tl("Vaqt"), "text"), col("group", tl("Guruh"), "text", "group"), col("course", tl("Kurs"), "text"), col("branch", tl("Filial"), "text"), col("teacher", tl("Ustoz"), "text"), col("room", tl("Xona"), "text"), col("status", tl("Holat"), "text"), col("note", tl("Izoh"), "text")],
      rows,
    };
  }
  if (section === "attendance") {
    const held = periodLessons.filter((l) => l.status !== "cancelled" && past(l));
    const rows: SheetRow[] = [...new Set(held.map((l) => l.groupId))].map((gid) => {
      const g = byId(data.groups, gid)!; const ls = held.filter((l) => l.groupId === gid);
      const recs = ls.flatMap((l) => data.attendance[l.id] ?? []);
      const count = (m: AttendanceRecord["mark"]) => recs.filter((r) => r.mark === m).length;
      return { groupId: gid, group: g.name, course: cn(g.courseId), branch: bn(g.branchId), teacher: tn(g.teacherId), lessons: ls.length, taken: ls.filter((l) => l.attendanceTaken).length,
        present: count("present"), late: count("late"), absent: count("absent"), excused: count("excused"), rate: rate(recs) };
    }).sort((a, b) => String(a.group).localeCompare(String(b.group)));
    const recs = held.flatMap((l) => data.attendance[l.id] ?? []);
    const taken = held.filter((l) => l.attendanceTaken).length;
    return {
      cards: [card("rate", tl("Davomat"), rate(recs), "pct"), card("taken", tl("Davomat kiritilgan darslar"), taken, "int", { hint: tl("{0} ta o'tilgan darsdan", held.length) }),
        card("absent", tl("Kelmaganlar"), recs.filter((r) => r.mark === "absent").length, "int", { tone: "danger" }), card("missing", tl("Davomat kiritilmagan"), held.length - taken, "int", { tone: held.length - taken ? "warning" : undefined })],
      columns: [col("group", tl("Guruh"), "text", "group"), col("course", tl("Kurs"), "text"), col("branch", tl("Filial"), "text"), col("teacher", tl("Ustoz"), "text"), col("lessons", tl("O'tilgan darslar"), "int"), col("taken", tl("Davomat kiritilgan"), "int"),
        col("present", tl("Keldi"), "int"), col("late", tl("Kechikdi"), "int"), col("absent", tl("Kelmadi"), "int"), col("excused", tl("Sababli"), "int"), col("rate", tl("Davomat"), "pct")],
      rows,
    };
  }
  if (section === "payments") {
    const ps = data.payments.filter((p) => inBranch(scope, p.branchId) && inPeriod(p.date, from, to)).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    const live = ps.filter((p) => p.status === "active");
    const rows: SheetRow[] = ps.map((p) => { const r = paymentRow(p); return {
      date: p.date, receiptNo: p.receiptNo, studentId: p.studentId, student: r.studentName, code: r.studentCode, branch: r.branchName, course: r.courseName, method: r.methodName,
      kind: p.kind === "refund" ? tl("Qaytarish") : tl("To'lov"), amount: signed(p), status: p.status === "voided" ? tl("Bekor qilingan") : tl("Faol"), admin: p.createdByName }; });
    return {
      cards: [card("received", tl("Tushum"), live.reduce((t, p) => t + signed(p), 0), "money", { tone: "success" }), card("count", tl("To'lovlar soni"), live.filter((p) => p.kind === "payment").length),
        card("refunds", tl("Qaytarilgan"), live.filter((p) => p.kind === "refund").reduce((t, p) => t + p.amount, 0), "money"), card("voided", tl("Bekor qilingan yozuvlar"), ps.length - live.length)],
      columns: [col("date", tl("Sana"), "date"), col("receiptNo", tl("Kvitansiya"), "id"), col("student", tl("O'quvchi"), "text", "student"), col("code", "ID", "id"), col("branch", tl("Filial"), "text"), col("course", tl("Kurs"), "text"),
        col("method", tl("Usul"), "text"), col("kind", tl("Turi"), "text"), col("amount", tl("Summa"), "money"), col("status", tl("Holat"), "text"), col("admin", tl("Qabul qildi"), "text")],
      rows,
    };
  }
  if (section === "debts") {
    const asOf = to < today ? to : today;
    const rows = data.students.filter((s) => inBranch(scope, s.branchId) && s.registeredAt.slice(0, 10) <= asOf).map((s) => {
      const acc = accountOf(data, s.id, asOf);
      const open = acc.obligations.filter((o) => o.balance > 0 && o.periodStart <= asOf && o.status !== "frozen");
      const last = data.payments.filter((p) => p.studentId === s.id && p.status === "active" && p.kind === "payment" && p.date <= asOf).sort((a, b) => b.date.localeCompare(a.date))[0];
      return { studentId: s.id, student: fullName(s), code: s.code, phone: s.phone, branch: bn(s.branchId),
        courses: [...new Set(open.map((o) => cn(byId(data.enrollments, o.enrollmentId)?.courseId ?? "")))].join(", "),
        debt: acc.debt, overdue: acc.overdue, overdueDays: acc.overdueDays, lastPayment: last?.date ?? "" };
    }).filter((r) => r.debt > 0).sort((a, b) => b.overdue - a.overdue || b.debt - a.debt);
    const hint = tl("{0}.{1}.{2} holatiga", asOf.slice(8, 10), asOf.slice(5, 7), asOf.slice(0, 4));
    return {
      cards: [card("debt", tl("Jami qarz"), rows.reduce((t, r) => t + r.debt, 0), "money", { tone: "danger", hint }), card("overdue", tl("Muddati o'tgan"), rows.reduce((t, r) => t + r.overdue, 0), "money", { tone: "danger", hint }),
        card("debtors", tl("Qarzdorlar"), rows.length, "int", { hint }), card("overdueDebtors", tl("Muddati o'tganlar"), rows.filter((r) => r.overdue > 0).length, "int", { hint })],
      columns: [col("student", tl("O'quvchi"), "text", "student"), col("code", "ID", "id"), col("phone", tl("Telefon"), "text"), col("branch", tl("Filial"), "text"), col("courses", tl("Kurslar"), "text"),
        col("debt", tl("Qarz"), "money"), col("overdue", tl("Muddati o'tgan"), "money"), col("overdueDays", tl("Kechikish (kun)"), "int"), col("lastPayment", tl("Oxirgi to'lov"), "date")],
      rows,
    };
  }
  // expenses: not modelled in this system yet.
  return {
    cards: [], rows: [],
    columns: [col("date", tl("Sana"), "date"), col("category", tl("Toifa"), "text"), col("branch", tl("Filial"), "text"), col("amount", tl("Summa"), "money"), col("note", tl("Izoh"), "text")],
    missingSource: tl("Xarajatlar hali tizimda yuritilmaydi: xarajat yozuvlari uchun API va ma'lumotlar modeli yo'q (moliya tizimi / backend bilan birga qo'shiladi)."),
  };
}
