/**
 * Route table: which screen each path renders and who may open it.
 * Navigation hides items whose route the current session cannot open.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { Permission, Role } from "./permissions";

export type Access = { permissions?: Permission[]; roles?: Role[] };
export type RouteDef = { path: string; access: Access; component: LazyExoticComponent<ComponentType<any>> };

const academic: Access = { permissions: ["academic.read", "students.read"] };

export const ROUTES: RouteDef[] = [
  { path: "/dashboard", access: {}, component: lazy(() => import("@/features/dashboard/DashboardPage")) },
  { path: "/students", access: { permissions: ["students.read"] }, component: lazy(() => import("@/features/students/StudentsPage")) },
  { path: "/students/:id", access: { permissions: ["students.read"] }, component: lazy(() => import("@/features/students/StudentProfilePage")) },
  { path: "/enrollments", access: { permissions: ["enrollments.write"] }, component: lazy(() => import("@/features/enrollments/EnrollmentsPage")) },
  { path: "/groups", access: { ...academic, roles: ["teacher"] }, component: lazy(() => import("@/features/groups/GroupsPage")) },
  { path: "/groups/:id", access: { ...academic, roles: ["teacher"] }, component: lazy(() => import("@/features/groups/GroupDetailPage")) },
  { path: "/courses", access: academic, component: lazy(() => import("@/features/courses/CoursesPage")) },
  { path: "/teachers", access: { permissions: ["academic.read"] }, component: lazy(() => import("@/features/teachers/TeachersPage")) },
  { path: "/rooms", access: { permissions: ["academic.read"] }, component: lazy(() => import("@/features/rooms/RoomsPage")) },
  { path: "/timetable", access: { ...academic, roles: ["teacher", "student"] }, component: lazy(() => import("@/features/timetable/TimetablePage")) },
  { path: "/attendance", access: { permissions: ["attendance.write"], roles: [] }, component: lazy(() => import("@/features/attendance/AttendancePage")) },
  { path: "/lessons/:id", access: { permissions: ["attendance.write", "academic.read"] }, component: lazy(() => import("@/features/attendance/LessonPage")) },
  { path: "/reports", access: { permissions: ["reports.branch", "reports.network", "reports.teacher"] }, component: lazy(() => import("@/features/reports/ReportsPage")) },
  { path: "/payments", access: { permissions: ["finance.read"] }, component: lazy(() => import("@/features/finance/PaymentsPage")) },
  { path: "/debts", access: { permissions: ["finance.read"] }, component: lazy(() => import("@/features/finance/DebtsPage")) },
  { path: "/accounting", access: { permissions: ["accounting.export", "accounting.approve"] }, component: lazy(() => import("@/features/accounting/AccountingPage")) },
  { path: "/accounting/:id", access: { permissions: ["accounting.export", "accounting.approve"] }, component: lazy(() => import("@/features/accounting/ReportPage")) },
  { path: "/my/homework", access: { permissions: ["reports.self"] }, component: lazy(() => import("@/features/student/HomeworkPage")) },
  { path: "/my/progress", access: { permissions: ["reports.self"] }, component: lazy(() => import("@/features/student/ProgressPage")) },
  { path: "/my/courses", access: { permissions: ["reports.self"] }, component: lazy(() => import("@/features/student/CoursesPage")) },
  { path: "/my/attendance", access: { permissions: ["reports.self"] }, component: lazy(() => import("@/features/student/AttendancePage")) },
  { path: "/my/payments", access: { permissions: ["reports.self"] }, component: lazy(() => import("@/features/student/PaymentsPage")) },
  { path: "/settings", access: { permissions: ["users.manage", "roles.manage", "branches.manage", "settings.manage", "audit.read", "billing.manage", "paymentMethods.manage", "courses.write"] }, component: lazy(() => import("@/features/system/SettingsHub")) },
  { path: "/settings/users", access: { permissions: ["users.manage"] }, component: lazy(() => import("@/features/system/UsersPage")) },
  { path: "/settings/roles", access: { permissions: ["roles.manage"] }, component: lazy(() => import("@/features/system/RolesPage")) },
  { path: "/settings/branches", access: { permissions: ["branches.manage"] }, component: lazy(() => import("@/features/system/BranchesPage")) },
  { path: "/settings/calendar", access: { permissions: ["branches.manage"] }, component: lazy(() => import("@/features/system/CalendarPage")) },
  { path: "/settings/billing", access: { permissions: ["billing.manage", "paymentMethods.manage"] }, component: lazy(() => import("@/features/system/BillingPage")) },
  { path: "/settings/general", access: { permissions: ["settings.manage"] }, component: lazy(() => import("@/features/system/SettingsPage")) },
  { path: "/settings/audit", access: { permissions: ["audit.read"] }, component: lazy(() => import("@/features/system/AuditPage")) },
  { path: "/profile", access: {}, component: lazy(() => import("@/features/profile/ProfilePage")) },
];

export function allowed(access: Access, role: Role | null, can: (...p: Permission[]) => boolean) {
  if (!role) return false;
  const noRules = !access.permissions?.length && !access.roles?.length;
  return noRules || (access.roles ?? []).includes(role) || (!!access.permissions?.length && can(...access.permissions));
}

export function accessFor(href: string): Access | undefined {
  const path = href.split("?")[0];
  return ROUTES.find((r) => r.path === path)?.access;
}
