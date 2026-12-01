import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

/** Default query function: joins the query key into a path and asks the mock API. */
const defaultQueryFn: QueryFunction = ({ queryKey }) => apiFetch(queryKey.join("/"));

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: defaultQueryFn,
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
