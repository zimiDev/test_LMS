import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Loader2, MapPin, UserRound } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { uzDate } from "@/lib/format";

export type TimetableLesson = {
  lesson_id: string;
  position: number;
  subject: string;
  topic: string;
  homework: string;
  classroom: string;
  teacher: { first_name: string; middle_name: string; last_name: string };
  /** Present on lessons served by the API; used to identify the teacher for conflict checks. */
  teacher_edbo?: number;
  teacherId?: string;
  /** Lesson is cancelled: shown struck-through and ignored by conflict checks. */
  cancelled?: boolean;
  group: { en: string; ua: string };
  event: { startAt: string; endAt: string };
};

/** Keeps lessons from the start of the current week (Monday) up to two weeks ahead. */
export function isInScheduleWindow(lesson: TimetableLesson) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 21);
  const at = new Date(lesson.event.startAt).getTime();
  return at >= start.getTime() && at < end.getTime();
}

export function TimetableLoading() {
  return <Card><CardContent className="flex items-center justify-center gap-2 py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Yuklanmoqda...</CardContent></Card>;
}

const day = { format: (d: Date) => uzDate.dayLong(d) };
const time = { format: (d: Date) => uzDate.time(d) };

/** Read-only, day-by-day list used by the student and teacher schedule pages. */
export function Timetable({ lessons, emptyText = "Bu davr uchun dars topilmadi." }: { lessons: TimetableLesson[]; emptyText?: string }) {
  const groups = lessons.reduce<Record<string, TimetableLesson[]>>((result, lesson) => {
    const key = new Date(lesson.event.startAt).toDateString();
    (result[key] ||= []).push(lesson);
    return result;
  }, {});
  const dates = Object.keys(groups).sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  if (!dates.length) return <Card><CardContent className="py-12 text-center text-muted-foreground">{emptyText}</CardContent></Card>;
  return <div className="space-y-5">{dates.map((key) => <Card key={key}><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><CalendarDays className="h-5 w-5 text-primary" />{day.format(new Date(key))}</CardTitle><CardDescription>{groups[key].length} ta dars</CardDescription></CardHeader><CardContent className="space-y-3">{groups[key].sort((a, b) => a.position - b.position).map((lesson) => <div key={lesson.lesson_id} className="rounded-lg border p-4"><div className="flex flex-col justify-between gap-2 sm:flex-row"><div><div className="font-semibold">{lesson.position}. {lesson.subject}</div><div className="mt-1 text-sm text-muted-foreground">{lesson.topic}</div></div><div className="text-sm text-muted-foreground"><div className="flex items-center gap-1"><Clock className="h-4 w-4" />{time.format(new Date(lesson.event.startAt))} – {time.format(new Date(lesson.event.endAt))}</div><div className="mt-1 flex items-center gap-1"><MapPin className="h-4 w-4" />{lesson.classroom}</div></div></div><div className="mt-3 grid gap-1 border-t pt-3 text-sm sm:grid-cols-2"><span className="flex items-center gap-1"><UserRound className="h-4 w-4" />{lesson.teacher.last_name} {lesson.teacher.first_name}</span><span><b>Uy vazifasi:</b> {lesson.homework || "Berilmagan"}</span></div></div>)}</CardContent></Card>)}</div>;
}

// ---------------------------------------------------------------------------
// Scheduling: brand, time helpers, conflict engine
// ---------------------------------------------------------------------------

/** Kingdom Education brand accents used by the admin scheduler. */
export const brand = {
  primaryButton: "bg-primary text-primary-foreground hover:bg-primary-hover",
  text: "text-primary",
  activeChip: "border-primary bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground",
  goldPill: "bg-gold-soft text-gold-ink",
  goldUnderline: "shadow-[inset_0_-3px_0_hsl(var(--gold))]",
  selectedRing: "ring-2 ring-primary ring-offset-2 ring-offset-background",
  dropTarget: "bg-accent outline-dashed outline-2 -outline-offset-4 outline-primary",
  danger: "text-destructive",
  dangerSolid: "bg-destructive text-destructive-foreground",
  dangerSoft: "border-destructive/30 bg-danger-soft",
  okSolid: "bg-success-soft text-success",
};

const GROUP_TONES = [
  { card: "border-violet-200 bg-violet-50 dark:border-violet-900 dark:bg-violet-950/40", dot: "bg-violet-600" },
  { card: "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40", dot: "bg-blue-600" },
  { card: "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40", dot: "bg-emerald-700" },
  { card: "border-orange-200 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/40", dot: "bg-orange-700" },
  { card: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40", dot: "bg-amber-700" },
  { card: "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60", dot: "bg-slate-600" },
];

function toneOf(groupEn: string) {
  let hash = 0;
  for (const char of groupEn) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return GROUP_TONES[hash % GROUP_TONES.length];
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Local "YYYY-MM-DDTHH:MM:00" — the format the schedule API stores. */
export const toLocalIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
/** "DD-MM-YYYY" — the lesson `date` field the API expects. */
export const toApiDate = (d: Date) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
export const startOf = (lesson: TimetableLesson) => new Date(lesson.event.startAt);
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export const fmtTime = (iso: string) => time.format(new Date(iso));
export const fmtRange = (lesson: TimetableLesson) => `${fmtTime(lesson.event.startAt)}–${fmtTime(lesson.event.endAt)}`;
export const fmtDayLong = (d: Date) => day.format(d);
export const fmtWeekday = (d: Date) => uzDate.weekday(d);
export const fmtDayMonth = (d: Date) => uzDate.dayMonth(d);

export const teacherName = (lesson: TimetableLesson) => `${lesson.teacher.last_name} ${lesson.teacher.first_name}`.trim();
export const teacherKey = (lesson: TimetableLesson) => lesson.teacherId ?? (lesson.teacher_edbo != null ? String(lesson.teacher_edbo) : teacherName(lesson));

/** Returns a copy of the lesson moved to another day, hour and/or classroom, keeping its duration. */
export function moveLesson(lesson: TimetableLesson, to: { day?: Date; hour?: number; classroom?: string }): TimetableLesson {
  const start = startOf(lesson);
  const duration = new Date(lesson.event.endAt).getTime() - start.getTime();
  const next = new Date(start);
  if (to.day) next.setFullYear(to.day.getFullYear(), to.day.getMonth(), to.day.getDate());
  if (to.hour !== undefined) next.setHours(to.hour, 0, 0, 0);
  return {
    ...lesson,
    classroom: to.classroom ?? lesson.classroom,
    event: { startAt: toLocalIso(next), endAt: toLocalIso(new Date(next.getTime() + duration)) },
  };
}

export type ConflictKind = "teacher" | "room" | "group";
export type LessonConflict = { kind: ConflictKind; other: TimetableLesson };
export const CONFLICT_LABEL: Record<ConflictKind, string> = { teacher: "Ustoz band", room: "Xona band", group: "Guruh band" };
export type BranchOf = (lesson: TimetableLesson) => string;

/** Online lessons never clash on a room. */
const VIRTUAL_ROOMS = new Set(["", "moodle", "online", "onlayn", "zoom"]);

export function conflictKinds(a: TimetableLesson, b: TimetableLesson, branchOf: BranchOf): ConflictKind[] {
  if (a.lesson_id === b.lesson_id || a.cancelled || b.cancelled) return [];
  const aStart = startOf(a).getTime(), aEnd = new Date(a.event.endAt).getTime();
  const bStart = startOf(b).getTime(), bEnd = new Date(b.event.endAt).getTime();
  if (!(aStart < bEnd && bStart < aEnd)) return [];
  const kinds: ConflictKind[] = [];
  if (teacherKey(a) === teacherKey(b)) kinds.push("teacher");
  if (!VIRTUAL_ROOMS.has(a.classroom.trim().toLowerCase()) && a.classroom === b.classroom && branchOf(a) === branchOf(b)) kinds.push("room");
  if (a.group.en === b.group.en) kinds.push("group");
  return kinds;
}

/** Every lesson's conflicts, computed once per data change (lessons are bucketed by day). */
export function buildConflictIndex(lessons: TimetableLesson[], branchOf: BranchOf) {
  const index = new Map<string, LessonConflict[]>();
  const byDay = new Map<string, TimetableLesson[]>();
  lessons.forEach((lesson) => {
    const key = dayKey(startOf(lesson));
    byDay.set(key, [...(byDay.get(key) ?? []), lesson]);
  });
  byDay.forEach((bucket) => {
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        const a = bucket[i], b = bucket[j];
        conflictKinds(a, b, branchOf).forEach((kind) => {
          index.set(a.lesson_id, [...(index.get(a.lesson_id) ?? []), { kind, other: b }]);
          index.set(b.lesson_id, [...(index.get(b.lesson_id) ?? []), { kind, other: a }]);
        });
      }
    }
  });
  return index;
}

/** Conflicts a lesson would have at a hypothetical position. */
export function conflictsFor(candidate: TimetableLesson, lessons: TimetableLesson[], branchOf: BranchOf): LessonConflict[] {
  const day = startOf(candidate);
  return lessons.filter((other) => sameDay(startOf(other), day)).flatMap((other) => conflictKinds(candidate, other, branchOf).map((kind) => ({ kind, other })));
}

export const uniqueKinds = (conflicts: LessonConflict[]) => Array.from(new Set(conflicts.map((c) => c.kind)));

export type SlotSuggestion = { key: string; label: string; note: string; lesson: TimetableLesson };

/** Conflict-free alternatives: another room at the same time, then nearby hours, then other days this week. */
export function suggestSlots(lesson: TimetableLesson, lessons: TimetableLesson[], branchOf: BranchOf, rooms: string[], weekDays: Date[], limit = 5): SlotSuggestion[] {
  const out: SlotSuggestion[] = [];
  const free = (candidate: TimetableLesson) => conflictsFor(candidate, lessons, branchOf).length === 0;
  const start = startOf(lesson);
  rooms.filter((room) => room !== lesson.classroom).forEach((room) => {
    const candidate = moveLesson(lesson, { classroom: room });
    if (out.length < 2 && free(candidate)) out.push({ key: `room-${room}`, label: `${fmtWeekday(start)}, ${fmtRange(candidate)}`, note: `Boshqa xona: ${room}`, lesson: candidate });
  });
  const hour = start.getHours();
  const days = [start, ...weekDays.filter((d) => !sameDay(d, start))];
  for (const d of days) {
    const hours = sameDay(d, start) ? [hour - 1, hour + 1, hour - 2, hour + 2, hour + 3] : [hour];
    for (const h of hours) {
      if (out.length >= limit) return out;
      if (h < 8 || h > 20) continue;
      const candidate = moveLesson(lesson, { day: d, hour: h });
      if (free(candidate)) out.push({ key: `${dayKey(d)}-${h}`, label: `${fmtWeekday(d)}, ${fmtRange(candidate)}`, note: `${lesson.classroom} · ustoz, guruh va xona bo'sh`, lesson: candidate });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scheduling: presentational pieces
// ---------------------------------------------------------------------------

export function ConflictBadge({ kinds, className }: { kinds: ConflictKind[]; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", brand.dangerSolid, className)}>
      <AlertTriangle className="h-3 w-3" aria-hidden />
      {kinds.length ? kinds.map((k) => CONFLICT_LABEL[k]).join(" · ") : "To'qnashuv"}
    </span>
  );
}

type LessonCardProps = {
  lesson: TimetableLesson;
  branch: string;
  conflicts: LessonConflict[];
  selected: boolean;
  dragging: boolean;
  edited: boolean;
  compact?: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
};

export function LessonCard({ lesson, branch, conflicts, selected, dragging, edited, compact, readOnly, onSelect, onDragStart, onDragEnd }: LessonCardProps & { readOnly?: boolean }) {
  const tone = toneOf(lesson.group.en);
  const hasConflict = conflicts.length > 0;
  const handleDragStart = (e: DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData("text/plain", lesson.lesson_id);
    e.dataTransfer.effectAllowed = "move";
    onDragStart();
  };
  return (
    <div
      draggable={!readOnly && !lesson.cancelled}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "rounded-xl border transition-shadow hover:shadow-md",
        !readOnly && !lesson.cancelled && "cursor-grab active:cursor-grabbing",
        lesson.cancelled && "opacity-60 [&_.truncate]:line-through",
        compact ? "p-2" : "flex-[1_1_260px] p-3 sm:max-w-[420px]",
        hasConflict ? cn("border-2 border-destructive", brand.dangerSoft) : tone.card,
        selected && brand.selectedRing,
        dragging && "opacity-40",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="flex w-full flex-col gap-1 text-left focus-visible:outline-none"
        aria-label={`${lesson.subject}, ${fmtRange(lesson)}, ${lesson.classroom}${hasConflict ? `, to'qnashuv: ${uniqueKinds(conflicts).map((k) => CONFLICT_LABEL[k]).join(", ")}` : ""}`}
      >
        {compact ? (
          <>
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
              {fmtTime(lesson.event.startAt)}
              {hasConflict && <AlertTriangle className={cn("h-3 w-3", brand.danger)} aria-hidden />}
              {edited && <span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />}
            </span>
            <span className="truncate text-[13px] font-bold">{lesson.subject}</span>
            <span className="truncate text-[11px] text-muted-foreground">{lesson.classroom} · {teacherName(lesson)}</span>
          </>
        ) : (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", tone.dot)} aria-hidden />
                <span className="truncate text-[15px] font-bold">{lesson.subject}</span>
              </span>
              {hasConflict ? <ConflictBadge kinds={uniqueKinds(conflicts)} /> : <span className="shrink-0 rounded-full border bg-background px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{branch}</span>}
            </span>
            <span className="text-[13px] text-muted-foreground">{fmtRange(lesson)} · {lesson.classroom}</span>
            <span className="truncate text-[13px] text-muted-foreground">{teacherName(lesson)} · {lesson.group.ua}</span>
            {edited && <span className={cn("mt-1 self-start rounded-full px-2 py-0.5 text-[11px] font-bold", brand.goldPill)}>Saqlanmagan</span>}
          </>
        )}
      </button>
    </div>
  );
}

/** Drop target that previews the conflicts a drop would cause before the user lets go. */
function DropZone({ enabled, preview, onDrop, className, children }: { enabled: boolean; preview: () => LessonConflict[] | null; onDrop: () => void; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    if (!enabled) {
      depth.current = 0;
      setOver(false);
    }
  }, [enabled]);
  const conflicts = enabled && over ? preview() : null;
  return (
    <div
      onDragEnter={(e) => { if (!enabled) return; e.preventDefault(); depth.current += 1; setOver(true); }}
      onDragOver={(e) => { if (enabled) e.preventDefault(); }}
      onDragLeave={() => { if (!enabled) return; depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { if (!enabled) return; e.preventDefault(); depth.current = 0; setOver(false); onDrop(); }}
      className={cn(className, enabled && over && brand.dropTarget)}
    >
      {children}
      {conflicts && (
        <span role="status" className={cn("inline-flex items-center gap-1.5 self-center rounded-lg px-2.5 py-1.5 text-xs font-bold", conflicts.length ? brand.dangerSolid : brand.okSolid)}>
          {conflicts.length ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
          {conflicts.length ? `To'qnashuv: ${uniqueKinds(conflicts).map((k) => CONFLICT_LABEL[k]).join(", ")}` : "Bo'sh — shu yerga tashlang"}
        </span>
      )}
    </div>
  );
}

type BoardProps = {
  lessons: TimetableLesson[];
  conflictIndex: Map<string, LessonConflict[]>;
  branchOf: BranchOf;
  selectedId: string | null;
  draggingId: string | null;
  editedIds: Set<string>;
  readOnly?: boolean;
  onSelect: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
};

function cardProps(p: BoardProps, lesson: TimetableLesson) {
  return {
    lesson,
    branch: p.branchOf(lesson),
    conflicts: p.conflictIndex.get(lesson.lesson_id) ?? [],
    selected: p.selectedId === lesson.lesson_id,
    dragging: p.draggingId === lesson.lesson_id,
    edited: p.editedIds.has(lesson.lesson_id),
    readOnly: p.readOnly,
    onSelect: () => p.onSelect(lesson.lesson_id),
    onDragStart: () => p.onDragStart(lesson.lesson_id),
    onDragEnd: p.onDragEnd,
  };
}

const byStart = (a: TimetableLesson, b: TimetableLesson) => a.event.startAt.localeCompare(b.event.startAt);

/** Day view: an hour-by-hour agenda; dropping on a row moves the lesson to that hour. */
export function DayAgenda(props: BoardProps & { day: Date; currentHour: number | null; previewAt: (hour: number) => LessonConflict[] | null; onDropAt: (hour: number) => void }) {
  const dayLessons = props.lessons.filter((l) => sameDay(startOf(l), props.day)).sort(byStart);
  const hoursUsed = dayLessons.map((l) => startOf(l).getHours());
  const first = Math.min(8, ...hoursUsed), last = Math.max(19, ...hoursUsed);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <section aria-label="Kunlik jadval" className="rounded-2xl border bg-card py-2">
      {hours.map((hour) => {
        const items = dayLessons.filter((l) => startOf(l).getHours() === hour);
        return (
          <DropZone key={hour} enabled={!!props.draggingId} preview={() => props.previewAt(hour)} onDrop={() => props.onDropAt(hour)} className="flex min-h-16 gap-3 border-t px-3 py-2 first:border-t-0 sm:gap-4 sm:px-4">
            <div className={cn("w-12 shrink-0 pt-1 text-xs font-bold", props.currentHour === hour ? brand.text : "text-muted-foreground")}>
              {pad(hour)}:00
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-stretch gap-2.5">
              {items.map((lesson) => <LessonCard key={lesson.lesson_id} {...cardProps(props, lesson)} />)}
              {!items.length && !props.draggingId && <span className="self-center text-xs text-muted-foreground/60">—</span>}
            </div>
          </DropZone>
        );
      })}
    </section>
  );
}

/** Week view: one column per day; dropping on a column keeps the time and changes the day. */
export function WeekBoard(props: BoardProps & { days: Date[]; today: Date; previewOn: (day: Date) => LessonConflict[] | null; onDropOn: (day: Date) => void; onOpenDay: (day: Date) => void }) {
  return (
    <section aria-label="Haftalik jadval" className="overflow-hidden rounded-2xl border bg-card">
      <div className="overflow-x-auto">
        <div className="grid min-w-[860px]" style={{ gridTemplateColumns: `repeat(${props.days.length}, minmax(0, 1fr))` }}>
          {props.days.map((d) => {
            const items = props.lessons.filter((l) => sameDay(startOf(l), d)).sort(byStart);
            const isToday = sameDay(d, props.today);
            return (
              <DropZone key={dayKey(d)} enabled={!!props.draggingId} preview={() => props.previewOn(d)} onDrop={() => props.onDropOn(d)} className="flex min-h-[520px] flex-col gap-2 border-l px-2.5 py-3 first:border-l-0">
                <button type="button" onClick={() => props.onOpenDay(d)} className={cn("flex flex-col items-start rounded-md px-1 pb-2 text-left hover:bg-muted", isToday && cn(brand.text, brand.goldUnderline))}>
                  <span className="text-xs font-semibold capitalize">{fmtWeekday(d)}</span>
                  <span className="text-lg font-bold">{d.getDate()}</span>
                </button>
                {items.map((lesson) => <LessonCard key={lesson.lesson_id} compact {...cardProps(props, lesson)} />)}
              </DropZone>
            );
          })}
        </div>
      </div>
      <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Darsni boshqa kunga sudrang — vaqt va xona saqlanadi. Kun nomini bosib, kunlik ko'rinishga o'ting.</p>
    </section>
  );
}
