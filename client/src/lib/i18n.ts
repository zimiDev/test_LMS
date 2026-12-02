/**
 * Uzbek (default) and Russian interface language.
 *
 * Every user-facing string is written in Uzbek in the code and wrapped:
 *   tl("Dars qo'shish")                → string (attributes, toasts, Excel, API messages)
 *   tl("{0} ta dars", n)               → placeholders {0}, {1}… take any value
 *   tlx("Jami {0} ta dars", <b>{n}</b>) → React element; placeholders may be nodes (JSX text)
 * Uzbek needs no dictionary: the source text is the Uzbek text. Russian lives in `i18n.ru.ts`,
 * keyed by that same text. Russian plurals: "{0} {0|урок|урока|уроков}" (one / few / many).
 *
 * Stored data (names, titles, topics, notes) is never translated. Status codes and IDs stay as
 * they are; only their display labels go through tl().
 *
 * The choice is kept in a cookie (not localStorage) so it survives reloads and sign-in, and
 * changing it re-renders the whole app in place — open forms and dialogs keep what was typed.
 */
import { createElement, Fragment, useSyncExternalStore, type ReactNode } from "react";
import { RU } from "./i18n.ru";

export type Lang = "uz" | "ru";
export const LANGS: { value: Lang; label: string; short: string }[] = [
  { value: "uz", label: "O'zbekcha", short: "UZ" },
  { value: "ru", label: "Русский", short: "RU" },
];
const COOKIE = "kingdom_lang";
const hasDom = typeof document !== "undefined";

function readCookie(): Lang | null {
  if (!hasDom) return null;
  const m = document.cookie.match(/(?:^|;\s*)kingdom_lang=(uz|ru)\b/);
  return (m?.[1] as Lang) ?? null;
}

let lang: Lang = readCookie() ?? "uz";
const listeners = new Set<() => void>();
const missing = new Set<string>();

function applyDocument() {
  if (!hasDom) return;
  document.documentElement.lang = lang;
}
applyDocument();

export const getLang = () => lang;
export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  if (hasDom) document.cookie = `${COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  applyDocument();
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Re-renders the caller when the language changes. Used once at the app root (and by the switchers). */
export const useLang = () => useSyncExternalStore(subscribe, getLang, getLang);

/** Russian plural form index for n: 0 = one (1, 21), 1 = few (2–4, 22–24), 2 = many. */
export function ruPlural(n: number) {
  const a = Math.abs(Math.trunc(n)) % 100, b = a % 10;
  if (a > 10 && a < 20) return 2;
  if (b === 1) return 0;
  if (b >= 2 && b <= 4) return 1;
  return 2;
}

function lookup(src: string): string {
  if (lang === "uz") return src;
  const hit = RU[src];
  if (hit !== undefined) return hit;
  if (/[А-Яа-яЁё]/.test(src)) return src; // already Russian (e.g. a label translated by the API layer)
  // Keep leading/trailing separators (" · ", ": ") out of the key when the trimmed text is known.
  const m = src.match(/^([\s·:,–—(]*)(.*?)([\s·:,.–—)!?]*)$/s);
  if (m && m[2] && RU[m[2]] !== undefined) return m[1] + RU[m[2]] + m[3];
  missing.add(src);
  return src;
}

const PLURAL = /\{(\d+)\|([^|}]*)\|([^|}]*)\|([^|}]*)\}/g;
function parts(src: string, args: unknown[]): unknown[] {
  const text = lookup(src).replace(PLURAL, (_, i, one, few, many) => [one, few, many][ruPlural(Number(args[Number(i)]) || 0)]);
  if (!args.length) return [text];
  const out: unknown[] = [];
  let last = 0;
  text.replace(/\{(\d+)\}/g, (m, i, at: number) => { out.push(text.slice(last, at), args[Number(i)]); last = at + m.length; return m; });
  out.push(text.slice(last));
  return out;
}

/** Translate to a string. */
export function tl(src: string, ...args: unknown[]): string {
  return parts(src, args).map((p) => (p === null || p === undefined || p === false ? "" : String(p))).join("");
}

/** Translate to a React element; placeholders may be React nodes. */
export function tlx(src: string, ...args: ReactNode[]): ReactNode {
  return createElement(Fragment, null, ...(parts(src, args) as ReactNode[]));
}

/** For the browser checks: every source text that had no Russian translation. */
if (hasDom) Object.assign(window, { __i18nMissing: missing, __setLang: setLang });

/**
 * Module-level labels (status words, nav items, role names…) are written once in Uzbek;
 * wrapping them in tmap() makes every read return the current language.
 *  - tmap({ active: "Faol" })                 → every string value is a label
 *  - tmap([{ path, label }], ["label"])        → only the named keys are labels (also in nested objects/arrays)
 */
export function tmap<T extends object>(obj: T, keys?: string[]): T {
  return new Proxy(obj, {
    get(target, p, receiver) {
      const v = Reflect.get(target, p, receiver);
      if (typeof v === "string") return !keys || keys.includes(String(p)) ? tl(v) : v;
      if (v && typeof v === "object" && keys) return tmap(v as object, keys);
      return v;
    },
  });
}
