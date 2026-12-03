/**
 * Typed API surface. One function per backend endpoint; the paths here are the
 * contract documented in docs/API_CONTRACTS.md and docs/openapi.yaml.
 */
import type { Permission, Role } from "@/app/permissions";
import { http, type Query } from "./client";
import type {
  AttendanceJournal,
  AccountingMonthly, ReportSheet,
  EditScope, PlanCheck, Adjustment, AdminDashboard, AdminReport, Application, AttendanceRecord, AuditEntry, BalanceSummary, BillingMode, BillingSettings, Branch, BranchReport, Conflict, Course, CourseRow,
  DebtRow, Discount, Enrollment, EnrollmentRow, EnrollmentStatus, FinanceSummary, Group, GroupRow, Holiday, Lesson, LessonRow, LessonSheet, Money, MonthlyReport,
  MonthlyReportSummary, MyAccount, NetworkReport, ReportSectionKey, SectionReport, Paged, Payment, PaymentMethod, PaymentRow, Room, RolePermissions, SearchHit, Session, Student, StudentAccount, StudentProgress,
  StudentRow, SystemSettings, Teacher, TeacherReport, TeacherRow, User,
} from "./contracts";

export type StudentInput = Pick<Student, "firstName" | "lastName" | "middleName" | "birthDate" | "phone" | "guardianName" | "guardianPhone" | "notes"> & { branchId?: string };
export type EnrollmentInput = { groupId: string; startDate: string; monthlyFee?: Money; discount?: Discount; mode?: BillingMode };
/** `reference` (transaction number) is optional and no longer asked for in the UI. */
export type PaymentInput = { studentId: string; amount: Money; methodId: string; date: string; enrollmentId: string | null; reference?: string; note?: string; kind?: "payment" | "refund"; requestId?: string };
export type RegisterInput = StudentInput & {
  enrollments: EnrollmentInput[];
  firstPayment?: { amount: Money; methodId: string; date: string; reference?: string; /** index into `enrollments`; null = oldest debt first */ enrollmentIndex: number | null } | null;
  applicationId?: string;
  allowDuplicate?: boolean;
};
export type RegisterResult = { student: Student; enrollments: Enrollment[]; payment: Payment | null; account: BalanceSummary; login: { username: string; temporaryPassword: string } };
export type GroupInput = Omit<Group, "id" | "status" | "endDate" | "branchId"> & { branchId?: string };
/** Weekly pattern of a group: weekdays, time and room. The group's own teacher teaches. */
export type SeriesInput = { groupId: string; weekdays: number[]; start: string; end: string; teacherId: string; roomId: string; ignoreConflicts?: boolean };
export type PlanInput = { groupId?: string; teacherId?: string; roomId?: string; start: string; end: string; date?: string; weekdays?: number[]; lessonId?: string; scope?: EditScope };
export type ScheduleInput = { days: number[]; startTime: string; endTime: string; roomId: string; ignoreConflicts?: boolean };
export type LessonInput = Pick<Lesson, "groupId" | "date" | "start" | "end" | "roomId" | "teacherId" | "topic">;
export type PaymentsPage = Paged<PaymentRow> & { sum: Money; count: number };
export type DebtsPage = Paged<DebtRow> & { totalDebt: Money; totalOverdue: Money };

export const api = {
  auth: {
    login: (username: string, password: string) => http.post<Session>("/auth/login", { username, password }),
    me: () => http.get<Session>("/auth/me"),
    changePassword: (currentPassword: string, newPassword: string) => http.post<{ ok: true }>("/auth/password", { currentPassword, newPassword }),
  },
  search: (q: string) => http.get<SearchHit[]>("/search", { q }),

  branches: {
    list: () => http.get<Branch[]>("/branches"),
    create: (input: Omit<Branch, "id" | "active"> & { active?: boolean }) => http.post<Branch>("/branches", input),
    update: (id: string, input: Partial<Branch>) => http.patch<Branch>(`/branches/${id}`, input),
  },
  holidays: {
    list: () => http.get<Holiday[]>("/holidays"),
    create: (input: Omit<Holiday, "id">) => http.post<{ holiday: Holiday; lessonsCancelled: number }>("/holidays", input),
    remove: (id: string) => http.delete<{ lessonsRestored: number }>(`/holidays/${id}`),
  },
  rooms: {
    list: (query?: Query) => http.get<Room[]>("/rooms", query),
    create: (input: Omit<Room, "id" | "branchId"> & { branchId?: string }) => http.post<Room>("/rooms", input),
    update: (id: string, input: Partial<Room>) => http.patch<Room>(`/rooms/${id}`, input),
  },
  courses: {
    list: (query?: Query) => http.get<CourseRow[]>("/courses", query),
    create: (input: Omit<Course, "id" | "priceHistory">) => http.post<Course>("/courses", input),
    update: (id: string, input: Partial<Course>) => http.patch<Course>(`/courses/${id}`, input),
  },
  teachers: {
    list: (query?: Query) => http.get<TeacherRow[]>("/teachers", query),
    get: (id: string) => http.get<TeacherRow>(`/teachers/${id}`),
    create: (input: Omit<Teacher, "id" | "active" | "branchId"> & { branchId?: string }) => http.post<Teacher>("/teachers", input),
    update: (id: string, input: Partial<Teacher>) => http.patch<Teacher>(`/teachers/${id}`, input),
  },
  students: {
    list: (query?: Query) => http.get<Paged<StudentRow>>("/students", query),
    get: (id: string) => http.get<StudentRow>(`/students/${id}`),
    register: (input: RegisterInput) => http.post<RegisterResult>("/students", input),
    update: (id: string, input: Partial<StudentInput & { status: Student["status"] }>) => http.patch<Student>(`/students/${id}`, input),
    progress: (id: string) => http.get<StudentProgress>(`/students/${id}/progress`),
    account: (id: string) => http.get<StudentAccount>(`/students/${id}/account`),
  },
  enrollments: {
    list: (query?: Query) => http.get<EnrollmentRow[]>("/enrollments", query),
    create: (studentId: string, input: EnrollmentInput) => http.post<Enrollment>("/enrollments", { studentId, ...input }),
    transfer: (id: string, input: { groupId: string; date: string; monthlyFee?: Money; discount?: Discount }) => http.post<Enrollment>(`/enrollments/${id}/transfer`, input),
    setStatus: (id: string, status: Exclude<EnrollmentStatus, "completed">, reason: string) => http.post<Enrollment>(`/enrollments/${id}/status`, { status, reason }),
    changeBilling: (id: string, input: { from: string; monthlyFee: Money; discount: Discount; reason: string }) => http.patch<Enrollment>(`/enrollments/${id}/billing`, input),
  },
  applications: {
    list: (query?: Query) => http.get<Application[]>("/applications", query),
    create: (input: Pick<Application, "fullName" | "phone" | "courseId" | "preferredTime" | "source">) => http.post<Application>("/applications", input),
    reject: (id: string) => http.post<Application>(`/applications/${id}/reject`),
  },
  groups: {
    list: (query?: Query) => http.get<GroupRow[]>("/groups", query),
    get: (id: string) => http.get<GroupRow & { roster: (StudentRow & { enrollmentId: string; enrollmentStatus: EnrollmentStatus })[] }>(`/groups/${id}`),
    create: (input: GroupInput) => http.post<{ group: Group; lessonsCreated: number }>("/groups", input),
    update: (id: string, input: Partial<Group>) => http.patch<Group>(`/groups/${id}`, input),
    close: (id: string) => http.post<Group>(`/groups/${id}/close`),
    journal: (id: string) => http.get<{ lessons: Lesson[]; students: { id: string; name: string }[]; cells: Record<string, AttendanceRecord> }>(`/groups/${id}/journal`),
    checkSchedule: (input: GroupInput & { excludeGroupId?: string }) => http.post<Conflict[]>("/groups/check", input),
    /** Replace the weekly schedule from tomorrow on; future lessons without attendance are regenerated. */
    setSchedule: (id: string, input: ScheduleInput) => http.put<{ group: Group; lessonsCreated: number; lessonsRemoved: number }>(`/groups/${id}/schedule`, input),
  },
  lessons: {
    list: (query?: Query) => http.get<LessonRow[]>("/lessons", query),
    create: (input: LessonInput) => http.post<Lesson>("/lessons", input),
    update: (id: string, input: Partial<Pick<Lesson, "date" | "start" | "end" | "roomId" | "teacherId" | "topic" | "homework">> & { ignoreConflicts?: boolean; scope?: EditScope }) => http.patch<Lesson & { changed: number; holidays: number }>(`/lessons/${id}`, input),
    /** Weekly recurring lessons: one series per weekday, from the next occurrence, 12 weeks. */
    createSeries: (input: SeriesInput) => http.post<{ seriesIds: string[]; lessonsCreated: number }>("/lessons/series", input),
    /** Checks a planned one-time lesson, weekly series, or edit (with scope) and returns conflicts plus free rooms and teachers. */
    plan: (input: PlanInput) => http.post<PlanCheck>("/lessons/plan", input),
    cancel: (id: string, reason: string) => http.post<Lesson>(`/lessons/${id}/cancel`, { reason }),
    restore: (id: string) => http.post<Lesson>(`/lessons/${id}/restore`),
    check: (input: Partial<LessonInput> & { lessonId?: string }) => http.post<Conflict[]>("/lessons/check", input),
    sheet: (id: string) => http.get<LessonSheet>(`/lessons/${id}/sheet`),
    saveSheet: (id: string, input: { records: AttendanceRecord[]; topic: string; homework: string }) => http.put<LessonSheet>(`/lessons/${id}/sheet`, input),
  },
  attendance: {
    /** One row per lesson with Kiritilgan / Kiritilmagan / Hali boshlanmagan (attendance.read; read-only). */
    journal: (query: { from?: string; to?: string; branchId?: string; groupId?: string }) => http.get<AttendanceJournal>("/attendance/journal", query),
  },
  finance: {
    summary: (query?: Query) => http.get<FinanceSummary>("/finance/summary", query),
    payments: (query?: Query) => http.get<PaymentsPage>("/payments", query),
    payment: (id: string) => http.get<PaymentRow>(`/payments/${id}`),
    pay: (input: PaymentInput) => http.post<{ payment: PaymentRow; account: BalanceSummary }>("/payments", input),
    voidPayment: (id: string, reason: string) => http.post<PaymentRow>(`/payments/${id}/void`, { reason }),
    correctPayment: (id: string, input: Partial<Pick<Payment, "amount" | "methodId" | "date" | "reference" | "note" | "enrollmentId">> & { reason: string }) => http.post<PaymentRow>(`/payments/${id}/correct`, input),
    adjust: (input: { studentId: string; obligationId: string; amount: Money; reason: string }) => http.post<Adjustment>("/adjustments", input),
    debts: (query?: Query) => http.get<DebtsPage>("/debts", query),
    myAccount: () => http.get<MyAccount>("/me/account"),
    methods: () => http.get<PaymentMethod[]>("/payment-methods"),
    createMethod: (input: Pick<PaymentMethod, "name">) => http.post<PaymentMethod>("/payment-methods", input),
    updateMethod: (id: string, input: Partial<PaymentMethod>) => http.patch<PaymentMethod>(`/payment-methods/${id}`, input),
    settings: () => http.get<BillingSettings>("/billing-settings"),
    saveSettings: (input: BillingSettings) => http.put<BillingSettings>("/billing-settings", input),
  },
  accounting: {
    /** Full report (rows included) — used for the Excel workbook. */
    monthly: (month: string, branchId?: string) => http.get<AccountingMonthly>("/accounting/monthly", { month, branchId }),
    /** Totals, checks and sheet headers without rows: the report screen's first, fast load. */
    monthlySummary: (month: string, branchId?: string) => http.get<AccountingMonthly>("/accounting/monthly", { month, branchId, summary: "1" }),
    /** One sheet with its rows, loaded when the user opens it. */
    monthlySheet: (month: string, code: string, branchId?: string) => http.get<ReportSheet>(`/accounting/monthly/${code}`, { month, branchId }),
    list: (query?: Query) => http.get<MonthlyReportSummary[]>("/accounting/reports", query),
    get: (id: string) => http.get<MonthlyReport>(`/accounting/reports/${id}`),
    generate: (month: string, branchId?: string | null) => http.post<MonthlyReport>("/accounting/reports", { month, branchId: branchId || null }),
    approve: (id: string) => http.post<MonthlyReport>(`/accounting/reports/${id}/approve`),
    archive: (id: string) => http.post<MonthlyReport>(`/accounting/reports/${id}/archive`),
    correct: (id: string, reason: string) => http.post<MonthlyReport>(`/accounting/reports/${id}/correct`, { reason }),
  },
  dashboards: {
    admin: (query?: Query) => http.get<AdminDashboard>("/dashboards/admin", query),
  },
  reports: {
    admin: (query?: Query) => http.get<AdminReport>("/reports/admin", query),
    branch: (query?: Query) => http.get<BranchReport>("/reports/branch", query),
    network: (query?: Query) => http.get<NetworkReport>("/reports/network", query),
    teacher: () => http.get<TeacherReport>("/reports/teacher"),
    section: (section: ReportSectionKey, query: { from: string; to: string; branchId?: string }) => http.get<SectionReport>("/reports/section", { section, ...query }),
  },
  system: {
    users: (query?: Query) => http.get<User[]>("/users", query),
    createUser: (input: Pick<User, "username" | "fullName" | "role" | "branchId" | "email" | "personId">) => http.post<{ user: User; temporaryPassword: string }>("/users", input),
    updateUser: (id: string, input: Partial<Pick<User, "fullName" | "role" | "branchId" | "email" | "active">>) => http.patch<User>(`/users/${id}`, input),
    resetPassword: (id: string) => http.post<{ temporaryPassword: string }>(`/users/${id}/reset-password`),
    roles: () => http.get<RolePermissions>("/roles"),
    setRole: (role: Role, permissions: Permission[]) => http.put<RolePermissions>(`/roles/${role}`, { permissions }),
    settings: () => http.get<SystemSettings>("/settings"),
    saveSettings: (input: SystemSettings) => http.put<SystemSettings>("/settings", input),
    audit: (query?: Query) => http.get<Paged<AuditEntry>>("/audit", query),
  },
};
