
import { tmap } from "@/lib/i18n";/**
 * Role → permission matrix and per-role navigation.
 *
 * This is the single source for what each LMS role can see and do in the UI.
 * The mock API applies the same matrix so the demo behaves realistically, but
 * neither is security: real authorization must be enforced by the backend.
 * Full matrix with reasons: docs/ROLE_PERMISSIONS.md.
 */
export const ROLES = ["director", "manager", "admin", "teacher", "student"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = tmap({
  director: "Direktor",
  manager: "Menejer",
  admin: "Administrator",
  teacher: "Ustoz",
  student: "O'quvchi",
}, ["director","manager","admin","teacher","student"]);

export const PERMISSIONS = tmap({
  "students.read": "O'quvchilarni ko'rish",
  "students.write": "O'quvchini ro'yxatga olish va tahrirlash",
  "enrollments.write": "Kursga yozish, ko'chirish, muzlatish, to'xtatish",
  "courses.write": "Kurslar va narxlarni boshqarish",
  "groups.write": "Guruhlarni boshqarish",
  "teachers.write": "Ustozlarni boshqarish",
  "rooms.write": "Xonalarni boshqarish",
  "lessons.write": "Darslarni yaratish, ko'chirish, bekor qilish",
  "lessons.content": "Mavzu, uy vazifasi va materiallar",
  "attendance.write": "Davomat kiritish va tahrirlash",
  "attendance.read": "Davomat ko'rsatkichlari, jurnali va hisobotlari",
  "grades.write": "Baho qo'yish",
  "academic.read": "O'quv ma'lumotlarini ko'rish (jadval, guruhlar)",
  "reports.branch": "Filial operatsion hisobotlari",
  "reports.network": "Barcha filiallar o'quv hisobotlari",
  "reports.teacher": "O'z guruhlari natijalari",
  "reports.self": "Shaxsiy kabinet (darslar, baholar, to'lovlar)",
  "finance.read": "To'lovlar, qarzlar va summalarni ko'rish",
  "payments.write": "To'lov qabul qilish",
  "payments.correct": "To'lovni tuzatish, bekor qilish, qaytarish, chegirma",
  "paymentMethods.manage": "To'lov usullarini sozlash",
  "billing.manage": "To'lov qoidalarini sozlash",
  "accounting.export": "Oylik buxgalteriya hisobotini ko'rish va Excel yuklab olish",
  "accounting.approve": "Oylik hisobotni tayyorlash, tasdiqlash va arxivlash",
  "users.manage": "Xodimlar va kirish hisoblari",
  "roles.manage": "Rollar va huquqlarni sozlash",
  "branches.manage": "Filiallar, ish vaqti va bayramlar",
  "settings.manage": "Umumiy sozlamalar",
  "audit.read": "O'zgarishlar jurnali",
} as const, ["students.read","students.write","enrollments.write","courses.write","groups.write","teachers.write","rooms.write","lessons.write","lessons.content","attendance.write","attendance.read","grades.write","academic.read","reports.branch","reports.network","reports.teacher","reports.self","finance.read","payments.write","payments.correct","paymentMethods.manage","billing.manage","accounting.export","accounting.approve","users.manage","roles.manage","branches.manage","settings.manage","audit.read"]);
export type Permission = keyof typeof PERMISSIONS;

/** Permissions that expose money. */
export const FINANCE_PERMISSIONS: Permission[] = ["finance.read", "payments.write", "payments.correct", "paymentMethods.manage", "billing.manage", "accounting.export", "accounting.approve"];
/**
 * Hard role rules (v2.4, 2026-12-02) — never grantable, whatever the matrix says:
 *  - Managers see payments, debts and reports read-only: they never accept, correct or refund money,
 *    never change billing rules, never prepare or approve the monthly report, never mark attendance, never manage roles.
 *  - Administrators work in their own branch: no corrections/refunds, no global course prices, no attendance,
 *    no organization-wide settings, no final accounting approval.
 *  - Teachers never see money.
 */
export const ROLE_LOCKED: Record<Role, Permission[]> = {
  // v2.5: the director watches money and the timetable but does not take payments or build the schedule.
  director: ["payments.write", "lessons.write", "groups.write"],
  manager: ["payments.write", "payments.correct", "paymentMethods.manage", "billing.manage", "accounting.approve", "attendance.write", "roles.manage", "users.manage", "settings.manage", "branches.manage"],
  admin: ["payments.correct", "courses.write", "accounting.approve", "attendance.write", "attendance.read", "paymentMethods.manage", "billing.manage", "roles.manage", "users.manage", "settings.manage", "branches.manage", "audit.read", "reports.network"],
  teacher: [...FINANCE_PERMISSIONS, "students.write", "enrollments.write", "courses.write", "groups.write", "teachers.write", "rooms.write", "lessons.write", "users.manage", "roles.manage", "branches.manage", "settings.manage", "audit.read"],
  student: [],
};
export const isLocked = (role: Role, p: Permission) => ROLE_LOCKED[role].includes(p);
/** The director must always be able to fix the matrix. */
export const LOCKED_GRANTS: Partial<Record<Role, Permission[]>> = { director: ["roles.manage", "users.manage"] };

export const isFinance = (p: Permission) => FINANCE_PERMISSIONS.includes(p);

/**
 * Pilot scope (2026-12-02): switched off for these roles whatever the matrix says.
 *  - Teachers only take attendance: no grades, homework/topics, materials or results screen.
 *  - Administrators do not see or take attendance (also in ROLE_LOCKED).
 *  - Grading and lesson content editing are hidden for everyone.
 * The data (attendance, grades) is kept; removing an entry here brings the feature back.
 */
export const PILOT_REVOKED: Record<Role, Permission[]> = {
  director: ["grades.write", "lessons.content"],
  manager: ["grades.write", "lessons.content"],
  admin: ["attendance.write", "attendance.read", "grades.write", "lessons.content"],
  teacher: ["grades.write", "lessons.content", "reports.teacher"],
  student: [],
};
/** What a role can really do: the stored matrix minus the hard role rules and the pilot switches. */
export function effectivePermissions(role: Role, stored: Permission[]): Permission[] {
  return stored.filter((p) => !isLocked(role, p) && !PILOT_REVOKED[role].includes(p));
}

/** Default matrix. The director can change it (Sozlamalar → Rollar va huquqlar). */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  director: [
    "students.read", "students.write", "enrollments.write", "courses.write", "teachers.write", "rooms.write", "academic.read",
    "attendance.read", "attendance.write", "reports.network", "reports.branch", "finance.read", "payments.correct", "paymentMethods.manage", "billing.manage",
    "accounting.export", "accounting.approve", "users.manage", "roles.manage", "branches.manage", "settings.manage", "audit.read",
  ],
  manager: [
    "students.read", "students.write", "enrollments.write", "courses.write", "groups.write", "teachers.write", "rooms.write", "lessons.write", "academic.read",
    "attendance.read", "reports.network", "finance.read", "accounting.export",
  ],
  admin: [
    "students.read", "students.write", "enrollments.write", "groups.write", "teachers.write", "rooms.write", "lessons.write",
    "academic.read", "reports.branch", "finance.read", "payments.write", "accounting.export",
  ],
  teacher: ["attendance.write"],
  student: ["reports.self"],
};

/** Data scope each role is limited to (applied by the API layer, shown in the UI). */
export const ROLE_SCOPE: Record<Role, string> = tmap({
  director: "Barcha filiallar",
  manager: "Barcha filiallar",
  admin: "O'z filiali",
  teacher: "O'z guruhlari",
  student: "Faqat o'zi",
}, ["director","manager","admin","teacher","student"]);
/** Roles whose data is pinned to `user.branchId`. */
export const BRANCH_PINNED: Role[] = ["admin"];

export type NavItem = { label: string; href: string; icon: NavIcon };
export type NavGroup = { label?: string; items: NavItem[] };
export type NavIcon =
  | "home" | "calendar" | "check" | "users" | "user-plus" | "layers" | "book" | "teacher" | "door" | "wallet" | "alert" | "sheet"
  | "chart" | "settings" | "shield" | "building" | "log" | "file" | "star" | "clipboard";

export const NAVIGATION: Record<Role, NavGroup[]> = tmap({
  director: [
    { items: [{ label: "Bosh sahifa", href: "/dashboard", icon: "home" }] },
    { label: "Moliya", items: [
      { label: "To'lovlar", href: "/payments", icon: "wallet" },
      { label: "Qarzdorlar", href: "/debts", icon: "alert" },
    ] },
    { label: "O'quv jarayoni", items: [
      { label: "O'quvchilar", href: "/students", icon: "users" },
      { label: "Guruhlar", href: "/groups", icon: "layers" },
      { label: "Dars jadvali", href: "/timetable", icon: "calendar" },
      { label: "Ustozlar", href: "/teachers", icon: "teacher" },
      { label: "Hisobotlar", href: "/reports", icon: "chart" },
    ] },
    { items: [{ label: "Sozlamalar", href: "/settings", icon: "settings" }] },
  ],
  manager: [
    { items: [
      { label: "Bosh sahifa", href: "/dashboard", icon: "home" },
      { label: "O'quvchilar", href: "/students", icon: "users" },
      { label: "To'lovlar", href: "/payments", icon: "wallet" },
      { label: "Qarzdorlar", href: "/debts", icon: "alert" },
      { label: "Guruhlar", href: "/groups", icon: "layers" },
      { label: "Dars jadvali", href: "/timetable", icon: "calendar" },
      { label: "Ustozlar", href: "/teachers", icon: "teacher" },
      { label: "Kurslar", href: "/courses", icon: "book" },
      { label: "Xonalar", href: "/rooms", icon: "door" },
      { label: "Hisobotlar", href: "/reports", icon: "chart" },
    ] },
  ],
  admin: [
    { items: [
      { label: "Bosh sahifa", href: "/dashboard", icon: "home" },
      { label: "O'quvchilar", href: "/students", icon: "users" },
      { label: "To'lovlar", href: "/payments", icon: "wallet" },
      { label: "Qarzdorlar", href: "/debts", icon: "alert" },
      { label: "Dars jadvali", href: "/timetable", icon: "calendar" },
      { label: "Guruhlar", href: "/groups", icon: "layers" },
      { label: "Hisobotlar", href: "/reports", icon: "chart" },
    ] },
    { label: "Boshqaruv", items: [
      { label: "Xonalar", href: "/rooms", icon: "door" },
      { label: "Ustozlar", href: "/teachers", icon: "teacher" },
    ] },
  ],
  teacher: [
    { items: [
      { label: "Davomat", href: "/attendance", icon: "check" },
    ] },
  ],
  student: [
    { items: [
      { label: "Bosh sahifa", href: "/dashboard", icon: "home" },
      { label: "Jadval", href: "/timetable", icon: "calendar" },
      { label: "To'lovlar", href: "/my/payments", icon: "wallet" },
      { label: "Davomat", href: "/my/attendance", icon: "check" },
      { label: "Kurslarim", href: "/my/courses", icon: "book" },
    ] },
  ],
}, ["label"]);

/** Roles whose primary device is a phone: bottom tab bar instead of a sidebar on small screens. */
export const MOBILE_FIRST: Role[] = ["student"];

/** First screen after sign-in. Teachers go straight to attendance. */
export const HOME: Record<Role, string> = { director: "/dashboard", manager: "/dashboard", admin: "/dashboard", teacher: "/attendance", student: "/dashboard" };
