import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { getRoleFromCookie, getUsernameFromCookie, setAuthCookies, clearAuthCookies } from "@/lib/cookieUtils";
import { authenticate } from "@/lib/mock-db";
import type { AuthResponse, LoginRequest } from "@shared/schema";

export function setPrimaryColor(_color: string) {}

const DEMO_TOKEN = "demo.e30.local";

export function useLogin() {
  const [, setLocation] = useLocation();
  return useMutation({
    mutationFn: async ({ username, password }: LoginRequest): Promise<AuthResponse> => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const account = authenticate(username, password);
      return { username: account.username, role: account.role, access_token: DEMO_TOKEN };
    },
    onSuccess: (data) => {
      const role = data.role || "";
      if (!role || !data.access_token) return;
      queryClient.clear(); // drop any cached data from a previous account
      setAuthCookies(data.access_token, role, data.username);
      queryClient.setQueryData(["/api/user"], data);
      setLocation(role === "admin" ? "/dashboard" : `/${role}`);
    },
  });
}

export function useTokenLogin() {
  return useMutation({
    mutationFn: async (_input: string | { token: string; roleHint?: string }): Promise<never> => {
      throw new Error("Google/token login is disabled in frontend demo mode.");
    },
  });
}

export function useCheckToken() {
  return useMutation({
    mutationFn: async (_token: string): Promise<never> => {
      throw new Error("Remote token checks are disabled in frontend demo mode.");
    },
  });
}

export function useUser() {
  return useQuery<AuthResponse | null>({
    queryKey: ["/api/user"],
    queryFn: () => {
      const role = getRoleFromCookie();
      return role ? { role, username: getUsernameFromCookie() } : null;
    },
    staleTime: Infinity,
  });
}

export function useLogout() {
  const [, setLocation] = useLocation();
  const { data: user } = useUser();
  const logout = () => {
    clearAuthCookies();
    queryClient.clear();
    queryClient.setQueryData(["/api/user"], null);
    setLocation("/login");
  };
  return { logout, user };
}
