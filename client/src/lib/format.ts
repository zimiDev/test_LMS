/**
 * Date, time, number and money formatting in the interface language (Uzbek Latin or Russian).
 *
 * Browsers ship incomplete "uz" locale data (Chrome renders "M12 2, Wed"), so the LMS never relies
 * on Intl for these texts — both languages are formatted here from fixed tables.
 * The exported names keep their historic `uz*` prefix; they follow the current language.
 */
import { getLang } from "./i18n";

const UZ = {
  months: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"],
  monthsShort: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
  weekdays: ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"],
  weekdaysShort: ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"],
};
const RU = {
  /** nominative (month titles) */
  months: ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"],
  /** genitive ("2 декабря") */
  monthsOf: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  monthsShort: ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
  weekdays: ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"],
  weekdaysShort: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
};
const ru = () => getLang() === "ru";
const live = <T,>(pick: () => T[]) => new Proxy([] as T[], { get: (_, p) => Reflect.get(pick(), p) });

/** Month names in the current language, index 0 = January (nominative). */
export const MONTHS: string[] = live(() => (ru() ? RU.months : UZ.months));
export const MONTHS_SHORT: string[] = live(() => (ru() ? RU.monthsShort : UZ.monthsShort));
/** Index 0 = Monday. */
export const WEEKDAYS_LONG: string[] = live(() => (ru() ? RU.weekdays : UZ.weekdays));
export const WEEKDAYS_SHORT: string[] = live(() => (ru() ? RU.weekdaysShort : UZ.weekdaysShort));

const pad = (n: number) => String(n).padStart(2, "0");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Accepts `YYYY-MM-DD`, an ISO timestamp or a Date; date-only strings are local dates. */
export function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
}
const mondayIndex = (d: Date) => (d.getDay() + 6) % 7;
/** "2-dekabr" / "2 декабря" */
const dm = (d: Date) => (ru() ? `${d.getDate()} ${RU.monthsOf[d.getMonth()]}` : `${d.getDate()}-${UZ.months[d.getMonth()]}`);
const wd = (d: Date) => WEEKDAYS_LONG[mondayIndex(d)];

export const uzDate = {
  /** 02.12.2026 — tables */
  numeric: (v: string | Date | null | undefined) => { if (!v) return "—"; const d = toDate(v); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; },
  /** 2-dekabr · 2 декабря */
  dayMonth: (v: string | Date) => dm(toDate(v)),
  /** 2-dekabr, 2026 · 2 декабря 2026 */
  dayMonthYear: (v: string | Date) => { const d = toDate(v); return ru() ? `${dm(d)} ${d.getFullYear()}` : `${dm(d)}, ${d.getFullYear()}`; },
  /** chorshanba · среда */
  weekday: (v: string | Date) => wd(toDate(v)),
  /** ISO weekday 1 (Monday) … 7 → "Dushanba" · "Понедельник". */
  weekdayName: (n: number) => capital(WEEKDAYS_LONG[(n - 1 + 7) % 7]),
  /** Ch · Ср */
  weekdayShort: (v: string | Date) => WEEKDAYS_SHORT[mondayIndex(toDate(v))],
  /** 2-dekabr, chorshanba · 2 декабря, среда */
  dayLong: (v: string | Date) => { const d = toDate(v); return `${dm(d)}, ${wd(d)}`; },
  /** Chorshanba, 2-dekabr · Среда, 2 декабря — sentence start */
  weekdayFirst: (v: string | Date) => { const d = toDate(v); return `${capital(wd(d))}, ${dm(d)}`; },
  /** Dekabr 2026 · Декабрь 2026 */
  monthYear: (v: string | Date) => { const d = toDate(v); return `${capital(MONTHS[d.getMonth()])} ${d.getFullYear()}`; },
  /** 30-noyabr – 5-dekabr (same month: 1–5-dekabr) · 30 ноября – 5 декабря (1–5 декабря) */
  range: (a: string | Date, b: string | Date) => {
    const x = toDate(a), y = toDate(b);
    if (x.getMonth() !== y.getMonth()) return `${dm(x)} – ${dm(y)}`;
    return ru() ? `${x.getDate()}–${y.getDate()} ${RU.monthsOf[y.getMonth()]}` : `${x.getDate()}–${y.getDate()}-${UZ.months[y.getMonth()]}`;
  },
  /** 14:05 */
  time: (v: string | Date) => { const d = toDate(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; },
  /** 02.12.2026, 14:05 */
  dateTime: (v: string) => { const d = toDate(v); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; },
  /** "bugun", "ertaga", "kecha" or "2-dekabr" · "сегодня", "завтра", "вчера", "2 декабря" */
  relative: (v: string | Date) => {
    const d = toDate(v); d.setHours(0, 0, 0, 0); const t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = Math.round((d.getTime() - t.getTime()) / 86400000);
    const words = ru() ? ["сегодня", "завтра", "вчера"] : ["bugun", "ertaga", "kecha"];
    return diff === 0 ? words[0] : diff === 1 ? words[1] : diff === -1 ? words[2] : dm(d);
  },
};

/** 1 250 (space-separated thousands, comma decimal) — the same in both languages. */
export function uzNumber(v: number, decimals = 0) {
  const fixed = v.toFixed(decimals);
  const [int, frac] = fixed.split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (frac ? `,${frac}` : "");
}

/** Currency unit after the amount: "so'm" · "сум". */
export const currencyUnit = () => (ru() ? "сум" : "so'm");

/** 1 250 000 so'm · 1 250 000 сум */
export function uzMoney(v: number | null | undefined, withUnit = true) {
  if (v === null || v === undefined) return "—";
  const sign = v < 0 ? "−" : "";
  return `${sign}${uzNumber(Math.abs(Math.round(v)))}${withUnit ? ` ${currencyUnit()}` : ""}`;
}
/** "2026-11" → "Noyabr 2026" · "Ноябрь 2026" */
export function uzMonth(ym: string) {
  const m = MONTHS[Number(ym.slice(5, 7)) - 1] ?? "";
  return `${capital(m)} ${ym.slice(0, 4)}`;
}

/** Minutes between two HH:MM times → "1 soat 30 daqiqa" · "1 ч 30 мин". */
export function uzDuration(start: string, end: string) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const m = toMin(end) - toMin(start);
  const h = Math.floor(m / 60), r = m % 60;
  const [hu, mu] = ru() ? ["ч", "мин"] : ["soat", "daqiqa"];
  return [h ? `${h} ${hu}` : "", r ? `${r} ${mu}` : ""].filter(Boolean).join(" ") || `0 ${mu}`;
}
