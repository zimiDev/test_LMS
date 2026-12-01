/**
 * Uzbek (Latin) date, time and number formatting.
 *
 * Browsers ship incomplete "uz" locale data (Chrome renders "M12 2, Wed"),
 * so the LMS never relies on Intl for Uzbek text — everything goes through here.
 */
export const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
export const MONTHS_SHORT = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
/** Index 0 = Monday. */
export const WEEKDAYS_LONG = ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"];
export const WEEKDAYS_SHORT = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

const pad = (n: number) => String(n).padStart(2, "0");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Accepts `YYYY-MM-DD`, an ISO timestamp or a Date; date-only strings are local dates. */
export function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
}
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;

export const uzDate = {
  /** 02.12.2026 — tables */
  numeric: (v: string | Date | null | undefined) => { if (!v) return "—"; const d = toDate(v); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; },
  /** 2-dekabr */
  dayMonth: (v: string | Date) => { const d = toDate(v); return `${d.getDate()}-${MONTHS[d.getMonth()]}`; },
  /** 2-dekabr, 2026 */
  dayMonthYear: (v: string | Date) => { const d = toDate(v); return `${d.getDate()}-${MONTHS[d.getMonth()]}, ${d.getFullYear()}`; },
  /** chorshanba */
  weekday: (v: string | Date) => WEEKDAYS_LONG[mondayIndex(toDate(v))],
  /** Ch */
  weekdayShort: (v: string | Date) => WEEKDAYS_SHORT[mondayIndex(toDate(v))],
  /** 2-dekabr, chorshanba */
  dayLong: (v: string | Date) => { const d = toDate(v); return `${d.getDate()}-${MONTHS[d.getMonth()]}, ${WEEKDAYS_LONG[mondayIndex(d)]}`; },
  /** Chorshanba, 2-dekabr — sentence start */
  weekdayFirst: (v: string | Date) => { const d = toDate(v); return `${capital(WEEKDAYS_LONG[mondayIndex(d)])}, ${d.getDate()}-${MONTHS[d.getMonth()]}`; },
  /** Dekabr 2026 */
  monthYear: (v: string | Date) => { const d = toDate(v); return `${capital(MONTHS[d.getMonth()])} ${d.getFullYear()}`; },
  /** 30-noyabr – 5-dekabr (same month: 1–5-dekabr) */
  range: (a: string | Date, b: string | Date) => {
    const x = toDate(a), y = toDate(b);
    return x.getMonth() === y.getMonth() ? `${x.getDate()}–${y.getDate()}-${MONTHS[y.getMonth()]}` : `${x.getDate()}-${MONTHS[x.getMonth()]} – ${y.getDate()}-${MONTHS[y.getMonth()]}`;
  },
  /** 14:05 */
  time: (v: string | Date) => { const d = toDate(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; },
  /** 02.12.2026, 14:05 */
  dateTime: (v: string) => { const d = toDate(v); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; },
  /** "bugun", "ertaga", "kecha" or "2-dekabr" */
  relative: (v: string | Date) => {
    const d = toDate(v); d.setHours(0, 0, 0, 0); const t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = Math.round((d.getTime() - t.getTime()) / 86400000);
    return diff === 0 ? "bugun" : diff === 1 ? "ertaga" : diff === -1 ? "kecha" : `${d.getDate()}-${MONTHS[d.getMonth()]}`;
  },
};

/** 1 250 (space-separated thousands, comma decimal). */
export function uzNumber(v: number, decimals = 0) {
  const fixed = v.toFixed(decimals);
  const [int, frac] = fixed.split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (frac ? `,${frac}` : "");
}

/** 1 250 000 so'm */
export function uzMoney(v: number | null | undefined, withUnit = true) {
  if (v === null || v === undefined) return "—";
  const sign = v < 0 ? "−" : "";
  return `${sign}${uzNumber(Math.abs(Math.round(v)))}${withUnit ? " so'm" : ""}`;
}
/** "2026-11" → "Noyabr 2026" */
export function uzMonth(ym: string) {
  const m = MONTHS[Number(ym.slice(5, 7)) - 1] ?? "";
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${ym.slice(0, 4)}`;
}

/** Minutes between two HH:MM times → "1 soat 30 daqiqa". */
export function uzDuration(start: string, end: string) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const m = toMin(end) - toMin(start);
  const h = Math.floor(m / 60), r = m % 60;
  return [h ? `${h} soat` : "", r ? `${r} daqiqa` : ""].filter(Boolean).join(" ") || "0 daqiqa";
}
