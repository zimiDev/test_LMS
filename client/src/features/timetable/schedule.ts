/** Pure scheduling helpers for the timetable (no React). */
import type { ConflictKind, LessonRow } from "@/api/contracts";

import { tl, tmap } from "@/lib/i18n";
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const KIND_LABEL: Record<ConflictKind, string> = tmap({ teacher: "Ustoz band", room: "Xona band", group: "Guruh band" }, ["teacher","room","group"]);

export type Candidate = Pick<LessonRow, "id" | "date" | "start" | "end" | "teacherId" | "roomId" | "groupId">;
export type Clash = { kind: ConflictKind; other: LessonRow };

/** Same rule as the API: overlapping non-cancelled lessons sharing teacher, (physical) room or group. */
export function clashes(c: Candidate, all: LessonRow[], onlineRooms: Set<string>): Clash[] {
  const out: Clash[] = [];
  const s = toMin(c.start), e = toMin(c.end);
  for (const o of all) {
    if (o.id === c.id || o.status === "cancelled" || o.date !== c.date) continue;
    if (!(s < toMin(o.end) && toMin(o.start) < e)) continue;
    if (o.teacherId === c.teacherId) out.push({ kind: "teacher", other: o });
    if (o.roomId === c.roomId && !onlineRooms.has(c.roomId)) out.push({ kind: "room", other: o });
    if (o.groupId === c.groupId) out.push({ kind: "group", other: o });
  }
  return out;
}

export function clashIndex(lessons: LessonRow[], onlineRooms: Set<string>) {
  const index = new Map<string, Clash[]>();
  for (const l of lessons) {
    if (l.status === "cancelled") continue;
    const c = clashes(l, lessons, onlineRooms);
    if (c.length) index.set(l.id, c);
  }
  return index;
}

/** Side-by-side columns for overlapping lessons inside one day (like Google Calendar). */
export function layoutDay(lessons: LessonRow[]) {
  const sorted = [...lessons].sort((a, b) => toMin(a.start) - toMin(b.start) || toMin(b.end) - toMin(a.end));
  const placed = new Map<string, { col: number; cols: number }>();
  let cluster: LessonRow[] = []; let clusterEnd = -1; let colEnds: number[] = [];
  const flush = () => { const cols = colEnds.length || 1; cluster.forEach((l) => { placed.get(l.id)!.cols = cols; }); cluster = []; colEnds = []; };
  for (const l of sorted) {
    const s = toMin(l.start), e = toMin(l.end);
    if (s >= clusterEnd) { flush(); clusterEnd = -1; }
    let col = colEnds.findIndex((end) => end <= s);
    if (col === -1) { col = colEnds.length; colEnds.push(e); } else colEnds[col] = e;
    placed.set(l.id, { col, cols: 1 }); cluster.push(l); clusterEnd = Math.max(clusterEnd, e);
  }
  flush();
  return placed;
}

/** A small set of conflict-free alternatives: other rooms now, nearby hours, same time on other days. */
export function suggestions(l: LessonRow, all: LessonRow[], rooms: { id: string; name: string; branchId: string; online: boolean; active: boolean }[], weekDates: string[], onlineRooms: Set<string>, limit = 4) {
  const dur = toMin(l.end) - toMin(l.start);
  const out: { label: string; note: string; patch: { date: string; start: string; end: string; roomId: string } }[] = [];
  const free = (c: Candidate) => clashes(c, all, onlineRooms).length === 0;
  const tryAdd = (date: string, startMin: number, roomId: string, note: string) => {
    if (out.length >= limit || startMin < 8 * 60 || startMin + dur > 21 * 60) return;
    const c = { ...l, date, start: toTime(startMin), end: toTime(startMin + dur), roomId };
    if (free(c) && !out.some((o) => o.patch.date === date && o.patch.start === c.start && o.patch.roomId === roomId)) out.push({ label: `${date}|${c.start}–${c.end}`, note, patch: { date, start: c.start, end: c.end, roomId } });
  };
  rooms.filter((r) => r.branchId === l.branchId && r.id !== l.roomId && r.active && !r.online).forEach((r) => tryAdd(l.date, toMin(l.start), r.id, tl("Boshqa xona: {0}", r.name)));
  [60, -60, 120, -120, 180].forEach((d) => tryAdd(l.date, toMin(l.start) + d, l.roomId, tl("Shu kun, shu xona")));
  weekDates.filter((d) => d !== l.date).forEach((d) => tryAdd(d, toMin(l.start), l.roomId, tl("Shu vaqt, boshqa kun")));
  return out;
}

/** Fixed course → colour mapping (colour follows the course, never its rank). */
export const COURSE_TONES = [
  { block: "bg-violet-50 border-violet-300 text-violet-950 dark:bg-violet-950/50 dark:border-violet-700 dark:text-violet-50", dot: "bg-violet-500" },
  { block: "bg-sky-50 border-sky-300 text-sky-950 dark:bg-sky-950/50 dark:border-sky-700 dark:text-sky-50", dot: "bg-sky-500" },
  { block: "bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-50", dot: "bg-emerald-500" },
  { block: "bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-50", dot: "bg-amber-500" },
  { block: "bg-rose-50 border-rose-300 text-rose-950 dark:bg-rose-950/50 dark:border-rose-700 dark:text-rose-50", dot: "bg-rose-500" },
  { block: "bg-teal-50 border-teal-300 text-teal-950 dark:bg-teal-950/50 dark:border-teal-700 dark:text-teal-50", dot: "bg-teal-500" },
  { block: "bg-indigo-50 border-indigo-300 text-indigo-950 dark:bg-indigo-950/50 dark:border-indigo-700 dark:text-indigo-50", dot: "bg-indigo-500" },
  { block: "bg-orange-50 border-orange-300 text-orange-950 dark:bg-orange-950/50 dark:border-orange-700 dark:text-orange-50", dot: "bg-orange-500" },
];

/** Free windows of at least `min` minutes inside working hours. */
export function freeWindows(lessons: LessonRow[], date: string, open: string, close: string, min = 60) {
  const busy = lessons.filter((l) => l.date === date && l.status !== "cancelled").map((l) => [toMin(l.start), toMin(l.end)]).sort((a, b) => a[0] - b[0]);
  const out: [string, string][] = [];
  let cursor = toMin(open);
  const nowMin = date === isoOf(new Date()) ? new Date().getHours() * 60 + new Date().getMinutes() : 0;
  cursor = Math.max(cursor, Math.ceil(nowMin / 30) * 30);
  for (const [s, e] of busy) { if (s - cursor >= min) out.push([toTime(cursor), toTime(s)]); cursor = Math.max(cursor, e); }
  if (toMin(close) - cursor >= min) out.push([toTime(cursor), close]);
  return out;
}

/** ISO weekday of a YYYY-MM-DD date: 1 = Monday … 7 = Sunday. */
export const isoWeekdayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return ((d.getDay() + 6) % 7) + 1; };

/**
 * The weekdays the timetable shows and the day pickers offer: the working days of the branches in
 * scope (Sozlamalar → Filiallar va ish vaqti). The API refuses lessons on other days with the same rule.
 * One branch → its days; no branch picked → every day any active branch works. Until branches load: Mon–Sat.
 */
export function openWeekdays(branches: { id: string; active?: boolean; workingHours: { days: number[] } }[], branchId?: string | null): number[] {
  const scope = branchId ? branches.filter((b) => b.id === branchId) : branches.filter((b) => b.active !== false);
  if (!scope.length) return [1, 2, 3, 4, 5, 6];
  return [...new Set(scope.flatMap((b) => b.workingHours.days))].sort((a, b) => a - b);
}

/**
 * Dates a week shows: the open weekdays, plus any day that already has a lesson (e.g. a Sunday lesson
 * made before the branch closed on Sundays) — those stay visible and marked as a day off.
 */
export function shownWeekDates(monday: string, open: number[], lessonDates: Iterable<string>, addDays: (iso: string, n: number) => string): string[] {
  const used = new Set(lessonDates);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d, i) => open.includes(i + 1) || used.has(d));
}
