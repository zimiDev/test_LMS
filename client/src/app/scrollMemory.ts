/**
 * Back/forward restores where the user was on a list. Filters already live in the URL (useUrlState);
 * this keeps the scroll position per URL in memory and puts it back after a popstate, waiting
 * (up to 2.5 s) until the page has loaded enough content to reach that position.
 */
import { useEffect } from "react";
import { useLocation, useSearch } from "wouter";

const positions = new Map<string, number>();
let popped = false;
if (typeof window !== "undefined") {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  window.addEventListener("popstate", () => { popped = true; });
}

export function useScrollMemory() {
  const [path] = useLocation();
  const search = useSearch();
  const key = `${path}?${search}`;
  useEffect(() => {
    let cancelled = false;
    let restoring = false;
    // Only while this URL is still the current one: the next page may fire scroll events before this effect is cleaned up.
    const save = () => { if (!restoring && `${window.location.pathname}?${window.location.search.slice(1)}` === key) positions.set(key, window.scrollY); };
    if (popped) {
      popped = false;
      const y = positions.get(key) ?? 0;
      const start = performance.now();
      restoring = y > 0;
      const tick = () => {
        if (cancelled) return;
        const reachable = document.documentElement.scrollHeight - window.innerHeight >= y;
        if (reachable) window.scrollTo(0, y);
        if ((reachable && Math.abs(window.scrollY - y) <= 2) || performance.now() - start > 2500) { restoring = false; return; }
        requestAnimationFrame(tick);
      };
      if (restoring) requestAnimationFrame(tick);
    }
    // Any user scroll stops the restore attempt.
    const stop = () => { restoring = false; };
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("scroll", save, { passive: true });
    return () => { cancelled = true; window.removeEventListener("scroll", save); window.removeEventListener("wheel", stop); window.removeEventListener("touchmove", stop); };
  }, [key]);
}
