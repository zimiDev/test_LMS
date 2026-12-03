/**
 * /attendance — "Davomat" in the navigation.
 * Teachers get their marking workspace (own lessons only); staff who read attendance
 * (manager, director) get the read-only journal of every branch they can see.
 * Administrators have neither (no attendance.read) and are redirected by the router.
 */
import { lazy } from "react";
import { useAuth } from "@/app/auth";

const TeacherAttendance = lazy(() => import("./AttendancePage"));
const AttendanceJournal = lazy(() => import("./AttendanceJournal"));

export default function AttendanceRoute() {
  const { session } = useAuth();
  return session?.user.role === "teacher" ? <TeacherAttendance /> : <AttendanceJournal />;
}
