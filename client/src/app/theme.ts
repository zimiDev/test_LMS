import { useSyncExternalStore } from "react";

/** Light/dark preference (a per-device UI setting, not application data). */
const KEY = "kingdom-theme";
type Theme = "light" | "dark";
const listeners = new Set<() => void>();

function read(): Theme {
  try { const saved = localStorage.getItem(KEY); if (saved === "light" || saved === "dark") return saved; } catch { /* ignore */ }
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
let current: Theme = typeof window === "undefined" ? "light" : read();

export function applyTheme() { document.documentElement.classList.toggle("dark", current === "dark"); }
export function toggleTheme() {
  current = current === "dark" ? "light" : "dark";
  try { localStorage.setItem(KEY, current); } catch { /* ignore */ }
  applyTheme();
  listeners.forEach((l) => l());
}
export function useTheme() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => "light" as Theme);
}
