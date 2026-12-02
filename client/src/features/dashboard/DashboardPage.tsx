import { lazy, Suspense } from "react";
import { useSession } from "@/app/auth";
import type { Role } from "@/app/permissions";
import { PageLoading } from "@/components/kit";

/** Each role has its own dashboard; only the one needed is downloaded. */
const BY_ROLE: Record<Role, React.LazyExoticComponent<() => JSX.Element>> = {
  director: lazy(() => import("./DirectorDashboard")),
  manager: lazy(() => import("./ManagerDashboard")),
  admin: lazy(() => import("./AdminDashboard")),
  // Teachers have no dashboard in the pilot: /dashboard redirects to /attendance (App.tsx).
  teacher: lazy(() => import("@/features/attendance/AttendancePage")),
  student: lazy(() => import("./StudentDashboard")),
};

export default function DashboardPage() {
  const { user } = useSession();
  const View = BY_ROLE[user.role];
  return <Suspense fallback={<PageLoading />}><View /></Suspense>;
}
