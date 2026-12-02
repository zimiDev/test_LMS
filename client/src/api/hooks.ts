/**
 * React Query wiring: one QueryClient, cache keys per resource, and two helpers
 * that give every screen the same loading / error / success behaviour.
 */
import { QueryClient, useMutation, useQuery, type QueryKey, type UseQueryOptions } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { ApiError } from "./client";

import { tl } from "@/lib/i18n";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 1,
    },
    mutations: { retry: false },
  },
});

/** Resource prefixes used for cache invalidation after writes. */
export type Resource =
  | "students" | "enrollments" | "applications" | "groups" | "lessons" | "courses" | "teachers" | "rooms" | "branches"
  | "dashboards" | "reports" | "users" | "roles" | "settings" | "audit" | "materials" | "search"
  | "payments" | "debts" | "accounts" | "finance" | "paymentMethods" | "billing" | "accounting" | "holidays";

/** Every cache that shows money; invalidate them all after any financial write. */
export const MONEY: Resource[] = ["payments", "debts", "accounts", "finance", "students", "accounting", "dashboards"];

const ALWAYS: Resource[] = ["dashboards", "accounts", "debts", "finance", "reports"];

export function useApi<T>(key: QueryKey, fn: () => Promise<T>, options?: Omit<UseQueryOptions<T, ApiError>, "queryKey" | "queryFn">) {
  return useQuery<T, ApiError>({ queryKey: key, queryFn: fn, ...options });
}

type MutationOptions<TVars, TResult> = {
  invalidate: Resource[];
  /** Toast shown on success; a function receives the result and variables. */
  success?: string | ((result: TResult, vars: TVars) => string);
  onSuccess?: (result: TResult, vars: TVars) => void;
  /** Return true to handle the error yourself (no toast). */
  onError?: (error: ApiError, vars: TVars) => boolean | void;
};

export function useApiMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, options: MutationOptions<TVars, TResult>) {
  return useMutation<TResult, ApiError, TVars>({
    mutationFn: fn,
    onSuccess: (result, vars) => {
      // Derived views (dashboards, balances, debts, reports) depend on almost every write: always refresh them.
      new Set<Resource>([...options.invalidate, ...ALWAYS]).forEach((resource) => queryClient.invalidateQueries({ queryKey: [resource] }));
      const message = typeof options.success === "function" ? options.success(result, vars) : options.success;
      if (message) toast({ title: message });
      options.onSuccess?.(result, vars);
    },
    onError: (error, vars) => {
      if (options.onError?.(error, vars)) return;
      toast({ variant: "destructive", title: tl("Saqlanmadi"), description: error.message });
    },
  });
}
