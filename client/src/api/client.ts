/**
 * The only HTTP entry point of the LMS.
 *
 * - `VITE_API_BASE_URL` set   → requests go to the real backend with `fetch`.
 * - `VITE_API_BASE_URL` unset → requests are answered by the in-browser mock API
 *   (`src/mock`), which is lazy-loaded so it never ships in a backend build path.
 *
 * Pages never call fetch, localStorage or the mock directly — only `api.*` from
 * `./endpoints` (usually through the React Query hooks in `./hooks`).
 */
import { clearAuthCookies, getTokenFromCookie } from "@/lib/cookieUtils";

import { tl, tmap, getLang } from "@/lib/i18n";
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "";
export const USING_MOCK_API = !API_BASE_URL;
const API_PREFIX = "/api/v1";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>;
type Options = { query?: Query; body?: unknown };

const unauthorizedListeners = new Set<() => void>();
/** Lets the auth layer react to an expired or invalid session from any request. */
export function onUnauthorized(listener: () => void) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function queryString(query?: Query) {
  if (!query) return "";
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && value !== "all") params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : "";
}

const MESSAGES: Record<number, string> = tmap({
  0: "Server bilan aloqa yo'q. Internetni tekshiring va qayta urinib ko'ring.",
  400: "So'rovda xatolik bor.",
  401: "Sessiya tugagan. Qaytadan kiring.",
  403: "Bu amal uchun huquqingiz yo'q.",
  404: "Ma'lumot topilmadi.",
  409: "Ma'lumot boshqa yozuv bilan to'qnashdi.",
  422: "Ma'lumotlar noto'g'ri to'ldirilgan.",
  500: "Serverda xatolik. Birozdan so'ng qayta urinib ko'ring.",
}, ["0","400","401","403","404","409","422","500"]);

async function viaHttp<T>(method: string, path: string, { query, body }: Options): Promise<T> {
  const token = getTokenFromCookie();
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${API_PREFIX}${path}${queryString(query)}`, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json", "Accept-Language": getLang(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, MESSAGES[0]);
  }
  const text = await response.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new ApiError(response.status, data?.message || MESSAGES[response.status] || MESSAGES[500], data);
  return data as T;
}

async function viaMock<T>(method: string, path: string, { query, body }: Options): Promise<T> {
  const { handleMockRequest } = await import("@/mock/server");
  // No artificial latency: the UI must feel instant. Set VITE_MOCK_LATENCY_MS to exercise loading states.
  const latency = Number(import.meta.env.VITE_MOCK_LATENCY_MS) || 0;
  if (latency) await new Promise((resolve) => setTimeout(resolve, latency));
  // Test hook (mock mode only): the browser check sets window.__mockFailNext = "PUT" to make the next such request fail like a network error.
  const w = window as unknown as { __mockFailNext?: string };
  if (w.__mockFailNext === method) { delete w.__mockFailNext; throw new ApiError(0, tl("Server bilan aloqa yo'q.")); }
  return handleMockRequest<T>({ method, path, query: query ?? {}, body, token: getTokenFromCookie() });
}

export async function request<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, options: Options = {}): Promise<T> {
  try {
    return await (USING_MOCK_API ? viaMock<T>(method, path, options) : viaHttp<T>(method, path, options));
  } catch (error) {
    const apiError = error instanceof ApiError ? error : new ApiError(500, error instanceof Error ? error.message : MESSAGES[500]);
    if (apiError.status === 401 && path !== "/auth/login") {
      clearAuthCookies();
      unauthorizedListeners.forEach((listener) => listener());
    }
    throw apiError;
  }
}

/** Development only: restore the mock database to its seed. No-op against a real backend. */
export async function resetMockData() {
  if (!USING_MOCK_API) return;
  const { resetMockDb } = await import("@/mock/server");
  resetMockDb();
}

export const http = {
  get: <T>(path: string, query?: Query) => request<T>("GET", path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, { body }),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
