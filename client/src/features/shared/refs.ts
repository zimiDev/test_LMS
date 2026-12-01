/** Cached reference data shared by many screens (branches, courses, teachers, rooms, groups). */
import { useMemo } from "react";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";

const LONG = { staleTime: 5 * 60_000 };

export function useBranches() { return useApi(["branches"], api.branches.list, LONG); }
export function useCourses() { return useApi(["courses"], () => api.courses.list(), LONG); }
export function useTeachers(enabled = true) { return useApi(["teachers"], () => api.teachers.list(), { ...LONG, enabled }); }
export function useRooms(enabled = true) { return useApi(["rooms"], () => api.rooms.list(), { ...LONG, enabled }); }
export function useGroups(query: Record<string, string> = {}) { return useApi(["groups", query], () => api.groups.list(query)); }
export function usePaymentMethods(enabled = true) { return useApi(["paymentMethods"], api.finance.methods, { ...LONG, enabled }); }
export function useBillingSettings(enabled = true) { return useApi(["billing"], api.finance.settings, { ...LONG, enabled }); }

/** Lookup maps so tables can show names without extra requests. */
export function useNames() {
  const { can } = useAuth();
  const academic = can("academic.read");
  const { data: branches = [] } = useBranches();
  const { data: courses = [] } = useCourses();
  const { data: rooms = [] } = useRooms(academic);
  return useMemo(() => ({
    branch: (id: string | null | undefined) => branches.find((b) => b.id === id)?.name ?? "—",
    course: (id: string) => courses.find((c) => c.id === id)?.name ?? "—",
    room: (id: string) => rooms.find((r) => r.id === id)?.name ?? "—",
    branches, courses, rooms,
  }), [branches, courses, rooms]);
}
