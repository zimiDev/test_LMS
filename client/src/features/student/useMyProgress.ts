import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";

/** The signed-in student's academic progress (one request shared by all student pages). */
export function useMyProgress() {
  const { user } = useSession();
  return useApi(["students", user.personId, "progress"], () => api.students.progress(user.personId!), { enabled: !!user.personId });
}
