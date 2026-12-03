/**
 * Data contracts between the LMS frontend and the (future) centralized backend.
 *
 * Every screen talks to these shapes only. The mock API in `src/mock` implements
 * them today; the real backend must return the same JSON. Dates are ISO strings:
 * `YYYY-MM-DD` for dates, `HH:MM` for times, full ISO-8601 for timestamps.
 * Money is an integer number of so'm (UZS) — never a float, never a string.
 *
 * Fields marked FINANCE are removed from every response for roles without
 * `finance.read` (manager, teacher); see docs/ROLE_PERMISSIONS.md.
 */
import type { Permission, Role } from "@/app/permissions";

export type ID = string;
/** Integer so'm. */
export type Money = number;

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface WorkingHours { start: string; end: string; /** ISO weekdays the branch is open. */ days: number[] }
export interface Branch { id: ID; code: string; name: string; address: string; active: boolean; workingHours: WorkingHours }
export interface Holiday { id: ID; date: string; name: string; /** null = all branches */ branchId: ID | null }

export interface User {
  id: ID;
  username: string;
  fullName: string;
  role: Role;
  branchId: ID | null;
  /** Teacher or student record this account belongs to. */
  personId: ID | null;
  active: boolean;
  email: string;
  lastLoginAt: string | null;
}

export interface Session { token: string; user: User; permissions: Permission[] }

export interface Person { firstName: string; lastName: string; middleName: string }

export type StudentStatus = "active" | "archived";
export interface Student extends Person {
  id: ID;
  code: string;
  birthDate: string | null;
  phone: string;
  guardianName: string;
  guardianPhone: string;
  branchId: ID;
  status: StudentStatus;
  registeredAt: string;
  /** Administrator who registered the student. */
  registeredByName: string;
  notes: string;
}
/** List row: student plus academic summary computed by the server. */
export interface StudentRow extends Student {
  activeCourses: number;
  groupNames: string[];
  attendanceRate: number | null;
  averageGrade: number | null;
  /** FINANCE: present only for roles with `finance.read`. */
  account?: BalanceSummary;
}

export interface Teacher extends Person {
  id: ID;
  phone: string;
  email: string;
  branchId: ID;
  subjects: string[];
  maxWeeklyHours: number;
  active: boolean;
}
export interface TeacherRow extends Teacher { groups: number; weeklyHours: number; attendanceOnTime: number | null }

export interface Course {
  id: ID;
  name: string;
  level: string;
  description: string;
  durationMonths: number;
  totalLessons: number;
  lessonMinutes: number;
  active: boolean;
  /** FINANCE: current monthly price for new enrollments. */
  monthlyFee?: Money;
  /** FINANCE: every price change, newest last. Existing enrollments keep their own fee. */
  priceHistory?: { from: string; fee: Money; by: string }[];
}
export interface CourseRow extends Course { activeGroups: number; activeStudents: number }

export interface Room { id: ID; name: string; branchId: ID; capacity: number; equipment: string; online: boolean; active: boolean }

export type GroupStatus = "active" | "closed";
export interface Group {
  id: ID;
  name: string;
  courseId: ID;
  branchId: ID;
  teacherId: ID;
  roomId: ID;
  capacity: number;
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  days: number[];
  startTime: string;
  durationMinutes: number;
  startDate: string;
  endDate: string | null;
  status: GroupStatus;
}
export interface GroupRow extends Group { courseName: string; teacherName: string; roomName: string; enrolled: number; attendanceRate: number | null }

export type EnrollmentStatus = "active" | "frozen" | "terminated" | "completed";
export interface EnrollmentEvent { at: string; action: "enrolled" | "transferred" | "frozen" | "resumed" | "terminated" | "completed" | "billing"; by: string; note: string }

// ---- billing (FINANCE) ------------------------------------------------------------
/** enrollment: each period starts on the enrollment start day; calendar: periods are calendar months. */
export type BillingMode = "enrollment" | "calendar";
export type DiscountKind = "none" | "percent" | "amount";
export interface Discount { kind: DiscountKind; value: number; reason: string }
/** One fee/discount version of an enrollment, applied to periods starting on or after `from`. */
export interface BillingVersion { from: string; monthlyFee: Money; discount: Discount; setBy: string; reason: string }
export interface EnrollmentBilling { mode: BillingMode; versions: BillingVersion[] }
export interface FreezePeriod { from: string; to: string | null; reason: string }

export interface Enrollment {
  id: ID;
  studentId: ID;
  groupId: ID;
  courseId: ID;
  branchId: ID;
  status: EnrollmentStatus;
  startDate: string;
  endDate: string | null;
  history: EnrollmentEvent[];
  freezes: FreezePeriod[];
  /** Enrollment this one continues after a transfer to another course. */
  transferredFrom: ID | null;
  /** FINANCE */
  billing?: EnrollmentBilling;
}
export interface EnrollmentRow extends Enrollment { studentName: string; groupName: string; courseName: string }

export type ApplicationStatus = "new" | "placed" | "rejected";
export interface Application {
  id: ID;
  fullName: string;
  phone: string;
  courseId: ID;
  branchId: ID;
  preferredTime: string;
  source: string;
  createdAt: string;
  status: ApplicationStatus;
}

export type LessonStatus = "scheduled" | "done" | "cancelled";
export interface Lesson {
  id: ID;
  groupId: ID;
  courseId: ID;
  branchId: ID;
  teacherId: ID;
  roomId: ID;
  date: string;
  start: string;
  end: string;
  topic: string;
  homework: string;
  status: LessonStatus;
  cancelReason: string;
  attendanceTaken: boolean;
  /** Weekly series this lesson belongs to (same group, weekday and time); null = one-time lesson. */
  seriesId: ID | null;
}
/** Which lessons an edit or move changes: only this one, or this one and the later lessons of its weekly series. */
export type EditScope = "one" | "following";
/** Result of checking a planned lesson or series before saving: what collides and what is free instead. */
export interface PlanCheck { conflicts: Conflict[]; lessons: number; freeRooms: { id: ID; name: string; capacity: number }[]; freeTeachers: { id: ID; name: string }[] }
export interface LessonRow extends Lesson { groupName: string; courseName: string; teacherName: string; roomName: string; studentCount: number }

/** Attendance journal (GET /attendance/journal): one row per lesson, for staff who read attendance. */
export type JournalStatus = "taken" | "missing" | "not_started";
export interface AttendanceJournalRow {
  lessonId: ID; date: string; start: string; end: string;
  groupId: ID; groupName: string; courseName: string; branchId: ID; branchName: string; teacherName: string; roomName: string;
  /** Marked students once saved, otherwise the active roster size. */
  students: number;
  /** "taken" = Kiritilgan · "missing" = Kiritilmagan (lesson started, nothing saved) · "not_started" = Hali boshlanmagan. */
  status: JournalStatus;
  /** Only when attendance was saved. */
  absent: number | null;
  late: number | null;
}
export interface AttendanceJournal {
  from: string; to: string;
  rows: AttendanceJournalRow[];
  totals: { lessons: number; taken: number; missing: number; notStarted: number; absent: number };
}

export type AttendanceMark = "present" | "late" | "absent" | "excused";
export interface AttendanceRecord { studentId: ID; mark: AttendanceMark; grade: number | null; note: string }
/** A roster line: mark is null until attendance is saved (opening a roster never creates records). */
export interface SheetRecord extends Omit<AttendanceRecord, "mark"> { mark: AttendanceMark | null }
export interface LessonSheet {
  lesson: LessonRow; students: (Person & { id: ID })[]; records: SheetRecord[];
  /** true once attendance was saved for this lesson. */
  saved: boolean;
  editable: boolean;
  /** Last day a teacher may still change saved attendance (null when it does not apply). Directors can correct later. */
  editableUntil: string | null;
}

export type ConflictKind = "teacher" | "room" | "group";
/** `date`/`start`/`end` identify the conflicting lesson so forms can show it. */
export interface Conflict { kind: ConflictKind; lessonId: ID; label: string; date: string; start: string; end: string }

export interface Material { id: ID; courseId: ID; title: string; url: string; kind: "link" | "file"; addedAt: string }

export interface AuditEntry { id: ID; at: string; userId: ID; userName: string; action: string; entity: string; entityId: ID; details: string }

export interface SystemSettings {
  organizationName: string;
  academicYear: string;
  gradeScale: number;
  attendanceEditDays: number;
  defaultLessonMinutes: number;
  sessionTimeoutMinutes: number;
}

/**
 * Payment rules the director configures. Every value that decides money is here,
 * so no billing policy is hidden in code (docs/BUSINESS_RULES.md §2).
 */
export interface BillingSettings {
  /** Mode pre-selected for new enrollments. */
  defaultMode: BillingMode;
  /** Calendar mode: day of month (1–28) each month's payment is due. */
  calendarDueDay: number;
  /** Days after the due date before an unpaid amount counts as overdue debt. */
  graceDays: number;
  /** Calendar mode, enrollment starting mid-month: charge the full first month or only the remaining days. */
  firstCalendarMonth: "full" | "prorated";
  /** A period that starts while the enrollment is frozen: not charged (skip) or charged as usual. */
  freezePolicy: "skip" | "charge";
  /** "Due soon" warning window in days. */
  dueSoonDays: number;
  /** Prorated and percent amounts are rounded to this many so'm (1, 100, 1000). */
  roundTo: 1 | 100 | 1000;
}

/** Payment methods never require a transaction number (pilot decision 2026-12-02). */
export interface PaymentMethod { id: ID; name: string; active: boolean }

export type ObligationStatus = "paid" | "partial" | "pending" | "overdue" | "frozen" | "upcoming";
/** One monthly charge of one enrollment. Always computed, never stored or edited by hand. */
export interface Obligation {
  id: ID;
  enrollmentId: ID;
  studentId: ID;
  branchId: ID;
  courseId: ID;
  /** Accounting month YYYY-MM (month of periodStart). */
  month: string;
  periodStart: string;
  periodEnd: string;
  /** Date the payment is expected. */
  dueDate: string;
  /** Last day before it becomes overdue debt (dueDate + graceDays). */
  deadline: string;
  baseAmount: Money;
  prorated: boolean;
  discountAmount: Money;
  adjustmentAmount: Money;
  /** baseAmount − discountAmount − adjustmentAmount */
  amount: Money;
  paidAmount: Money;
  balance: Money;
  status: ObligationStatus;
  overdueDays: number;
  /** Date the last payment that closed it was made. */
  paidAt: string | null;
}

export type PaymentKind = "payment" | "refund";
export interface Payment {
  /** Transaction ID, e.g. TX-000123. */
  id: ID;
  receiptNo: string;
  kind: PaymentKind;
  studentId: ID;
  branchId: ID;
  /** Course the money is for; null = oldest debt first. */
  enrollmentId: ID | null;
  amount: Money;
  date: string;
  methodId: ID;
  /** Optional transaction/receipt number. Not asked for new payments; kept on older records. */
  reference: string;
  note: string;
  createdAt: string;
  createdBy: ID;
  createdByName: string;
  status: "active" | "voided";
  voidReason: string;
  voidedAt: string | null;
  voidedByName: string;
  /** This payment replaces a voided one (a correction). */
  correctionOf: ID | null;
  /** The payment that replaced this one. */
  correctedBy: ID | null;
  /** Client-generated key; the same key never creates a second payment (double-click, retry). */
  requestId?: string;
}
export interface PaymentRow extends Payment { studentName: string; studentCode: string; methodName: string; branchName: string; courseName: string }

/** A recorded reduction of one obligation (write-off, goodwill, late discount). Never edits the obligation itself. */
export interface Adjustment { id: ID; obligationId: ID; enrollmentId: ID; studentId: ID; branchId: ID; amount: Money; reason: string; date: string; createdAt: string; createdByName: string }

export type AccountStatus = "clear" | "due_soon" | "overdue" | "advance";
export interface BalanceSummary {
  /** Total charged for periods that have started. */
  charged: Money;
  /** Payments minus refunds. */
  paid: Money;
  /** Positive = the student owes; negative never appears here (see credit). */
  debt: Money;
  /** Overpayment carried to future months. */
  credit: Money;
  /** Part of debt past its deadline. */
  overdue: Money;
  /** Days past the deadline (dueDate + graceDays) of the oldest overdue month. */
  overdueDays: number;
  /** Due date of the oldest overdue month; overdueDays count from its deadline (this + graceDays). */
  overdueDueDate: string | null;
  /** Grace days in force (billing settings), so screens can explain the count. */
  graceDays: number;
  /** Deadline of the oldest unpaid overdue obligation. */
  debtStartDate: string | null;
  oldestUnpaidMonth: string | null;
  /** Next open month that is not overdue: due date, its deadline (due + grace) and its balance. */
  nextDueDate: string | null;
  nextDeadline: string | null;
  nextDueAmount: Money;
  status: AccountStatus;
}
export interface StudentAccount extends BalanceSummary {
  studentId: ID;
  obligations: Obligation[];
  payments: PaymentRow[];
  adjustments: Adjustment[];
  enrollments: { id: ID; courseName: string; groupName: string; status: EnrollmentStatus; startDate: string; billing: EnrollmentBilling; currentFee: Money; currentDiscount: Discount }[];
  refundable: Money;
}
export interface DebtRow extends BalanceSummary {
  studentId: ID; studentCode: string; studentName: string; phone: string; guardianPhone: string; branchId: ID; branchName: string; groups: string;
  /** Courses with an open (unpaid) started month. */
  courses: string;
  /** Due date of the oldest open month (started or due soon). */
  oldestDueDate: string | null;
  lastPaymentDate: string | null;
  lastPaymentAmount: Money;
  /** Some open month is partly paid (can be overdue at the same time). */
  partial: boolean;
  /** An open month is due today. */
  dueToday: boolean;
}

export interface FinanceSummary {
  month: string;
  /** Payments − refunds dated in the month. */
  received: Money;
  receivedToday: Money;
  charged: Money;
  totalDebt: Money;
  overdueDebt: Money;
  debtors: number;
  overdueDebtors: number;
  dueSoon: number;
  byMethod: { methodId: ID; name: string; amount: Money; count: number }[];
  byBranch: { branchId: ID; name: string; received: Money; debt: Money; debtors: number }[];
}

// ---- monthly accounting report (FINANCE) -------------------------------------------
export type ColumnType = "text" | "id" | "money" | "date" | "int" | "pct" | "datetime";
export interface SheetColumn { key: string; label: string; type: ColumnType; width?: number; /** Screen only: the cell links to the record whose id is in `${link}Id` (e.g. studentId). */ link?: "student" | "group" }
export type SheetRow = Record<string, string | number | null>;
export interface ReportSheet { code: string; name: string; title: string; columns: SheetColumn[]; rows: SheetRow[]; /** Keys summed in the totals row. */ totalKeys: string[]; /** Shown under the title, e.g. "no source records". */ note?: string; /** Number of rows when the sheet was sent without them (summary=1). */ rowCount?: number }
export interface ReconciliationCheck { id: string; label: string; expected: Money; actual: Money; ok: boolean }
/** live = built from current records, not prepared yet (version 0). */
export type ReportStatus = "live" | "draft" | "approved" | "archived" | "superseded";
export interface MonthlyReportSummary {
  id: ID;
  month: string;
  version: number;
  status: ReportStatus;
  /** null = all branches */
  branchId: ID | null;
  generatedAt: string;
  generatedByName: string;
  automatic: boolean;
  approvedAt: string | null;
  approvedByName: string;
  archivedAt: string | null;
  correctionReason: string;
  supersedes: ID | null;
  checksOk: boolean;
  /** Month totals for the scope. expenses = null: no expense records exist in the LMS (shown as unavailable). */
  totals: { opening: Money; charged: Money; discounts: Money; adjustments: Money; received: Money; refunds: Money; net: Money; expenses: Money | null; closing: Money; debt: Money; credit: Money; transactions: number; receipts: number };
}
export interface MonthlyReport extends MonthlyReportSummary { checks: ReconciliationCheck[]; sheets: ReportSheet[] }
/** GET /accounting/monthly: the month's workbook for one scope. Approved/archived → the frozen version; otherwise current records (with the draft's version, if prepared). */
export interface AccountingMonthly { report: MonthlyReport; prepared: MonthlyReportSummary | null; versions: MonthlyReportSummary[] }

export type RolePermissions = Record<Role, Permission[]>;

export interface SearchHit { kind: "student" | "group" | "teacher" | "course"; id: ID; title: string; subtitle: string }

// ---- Reports (each role gets its own shape) --------------------------------------
export interface Metric { label: string; value: number; unit?: "%" | "" }
/** One chart point: short axis label, optional full label for tooltips/tables ("Noyabr 2026"). */
export interface Series { label: string; value: number; detail?: string }

export interface AdminDashboard {
  todayLessons: LessonRow[];
  upcomingLessons: LessonRow[];
  newRegistrations7d: number;
  activeStudents: number;
  activeGroups: number;
  attendanceRate7d: number | null;
  freeRoomsNow: { id: ID; name: string; /** "HH:MM" of the next lesson in the room today; null = free until the end of the day. */ freeUntil: string | null }[];
  conflicts: { a: LessonRow; b: LessonRow; kinds: ConflictKind[] }[];
  missingAttendance: LessonRow[];
  newApplications: number;
  /** Students registered in the last 7 days (newest first). */
  newStudents: { id: ID; name: string; code: string; registeredAt: string; groups: string }[];
  /** Students whose attendance in the last 30 days is below 75%. */
  atRisk: { studentId: ID; name: string; groupName: string; attendanceRate: number }[];
  /** FINANCE */
  finance?: {
    receivedToday: Money; paymentsToday: number; overdueDebtors: number; overdueDebt: Money; dueSoon: number; dueTodayCount: number;
    overdue: DebtRow[]; dueToday: DebtRow[]; upcoming: DebtRow[];
  };
}

export interface AdminReport {
  registrations: Series[];
  newStudents: { id: ID; name: string; registeredAt: string; groups: string }[];
  groups: { id: ID; name: string; enrolled: number; capacity: number; attendanceRate: number | null }[];
  cancelledLessons: number;
  lessonsHeld: number;
  attendanceRate: number | null;
}

export interface BranchReport {
  branchId: ID;
  branchName: string;
  activeStudents: number;
  growth: Series[];
  groupOccupancy: number | null;
  attendanceRate: number | null;
  averageGrade: number | null;
  retention: number | null;
  roomUtilization: number | null;
  teachers: { id: ID; name: string; weeklyHours: number; groups: number; attendanceRate: number | null; averageGrade: number | null; onTime: number | null }[];
  courses: { id: ID; name: string; students: number; averageGrade: number | null }[];
  rooms: { id: ID; name: string; utilization: number }[];
  groups: { id: ID; name: string; enrolled: number; capacity: number; attendanceRate: number | null }[];
}

export interface NetworkReport { branches: Omit<BranchReport, "teachers" | "rooms" | "groups">[]; totals: { activeStudents: number; attendanceRate: number | null; averageGrade: number | null; retention: number | null } }

export interface TeacherReport {
  groups: { id: ID; name: string; students: number; attendanceRate: number | null; averageGrade: number | null }[];
  atRisk: { studentId: ID; name: string; groupName: string; attendanceRate: number | null; averageGrade: number | null; reason: string }[];
}

/** One student's mark on one lesson. `id` is stable: `${lessonId}:${studentId}`. */
export interface AttendanceHistoryRow { id: string; lessonId: ID; date: string; start: string; end: string; courseName: string; groupName: string; teacherName: string; mark: AttendanceMark; topic: string; note: string }
export interface StudentProgress {
  student: Student;
  courses: {
    enrollment: Enrollment;
    courseName: string;
    groupName: string;
    teacherName: string;
    /** The group's weekly pattern (Kurslarim). */
    schedule?: { days: number[]; start: string; end: string; roomName: string } | null;
    attendanceRate: number | null;
    averageGrade: number | null;
    grades: { date: string; value: number; topic: string }[];
  }[];
  attendance: AttendanceHistoryRow[];
  homework: { lessonId: ID; date: string; courseName: string; text: string; due: string }[];
}

// ---- Operational report sections (GET /reports/section) -----------------------------
export type ReportSectionKey = "students" | "courses" | "lessons" | "attendance" | "payments" | "debts" | "expenses";
export interface ReportCard { key: string; label: string; value: number | null; kind: "int" | "money" | "pct"; hint?: string; tone?: "danger" | "warning" | "success" }
/**
 * One report section for a period and branch scope. Cards, the detail table and the
 * Excel export all come from the same filters. `branches` is the consolidated view
 * (one row per branch, same figures as the cards) when no branch is selected.
 */
export interface SectionReport {
  section: ReportSectionKey;
  from: string;
  to: string;
  /** null = all branches the caller may see. */
  branchId: ID | null;
  cards: ReportCard[];
  columns: SheetColumn[];
  rows: SheetRow[];
  branches: { columns: SheetColumn[]; rows: SheetRow[] } | null;
  /** Set when the system has no data source for this report yet. */
  missingSource?: string;
}

/** Everything the student's own cabinet needs about money. */
export type MyAccount = StudentAccount;
