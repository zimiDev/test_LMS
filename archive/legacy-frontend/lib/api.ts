import { getRoleFromCookie, getTokenFromCookie, getUsernameFromCookie } from "@/lib/cookieUtils";
import { registerEndpointCall } from "@/lib/endpoint-tracker";
import { handleMockRequest } from "@/lib/mock-db";

export function getAuthHeaders(): HeadersInit {
  const token = getTokenFromCookie();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Small artificial latency so loading states are visible while testing. */
const simulateLatency = () => new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 230));

/**
 * Frontend-only replacement for the HTTP client: every request is answered by
 * the in-browser mock API (`mock-db.ts`). Errors are thrown as `Error`s with a
 * readable message, just like a failed HTTP call would be.
 */
export async function apiFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  registerEndpointCall(endpoint, method, options.body);

  let body: unknown;
  if (typeof options.body === "string" && options.body) {
    try {
      body = JSON.parse(options.body);
    } catch {
      body = options.body;
    }
  }

  await simulateLatency();
  return handleMockRequest(endpoint, method, body, {
    role: getRoleFromCookie(),
    username: getUsernameFromCookie(),
  }) as T;
}
