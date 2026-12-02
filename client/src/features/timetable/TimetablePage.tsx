/**
 * Dars jadvali — calendar with a time axis (day and week views), filters,
 * colour legend, conflict alerts, drag-and-drop with confirmation/undo, and a
 * lesson panel. Editing needs `lessons.write`; others get the same view read-only.
 */
import { useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, ErrorState, FilterSelect, Modal, Segmented, Skeleton, useUrlState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { MONTHS, uzDate } from "@/lib/format";
import { useBranches, useCourses, useRooms } from "@/features/shared/refs";
import { LessonDialog } from "./LessonDialog";
import { LessonPanel } from "./LessonPanel";
import { COURSE_TONES, KIND_LABEL, clashIndex as buildClashIndex, freeWindows, isoOf, suggestions as findSuggestions, type Clash } from "./schedule";
import { TimeGrid } from "./TimeGrid";

type View = "day" | "week";
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };
const endOf = (start: string, minutes = 90) => { const m = Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + minutes; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return addDays(iso, -((d.getDay() + 6) % 7)); };

export default function TimetablePage() {
  const { can, session } = useAuth();
  const role = session!.user.role;
  const editable = can("lessons.write");
  const isMobile = useIsMobile();
  const wide = useSyncExternalStore((cb) => { const m = window.matchMedia("(min-width: 1280px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia("(min-width: 1280px)").matches, () => true);
  const [state, setState] = useUrlState({ view: "", date: isoOf(new Date()), branch: "", teacher: "", group: "", room: "", lesson: "" });
  const view: View = (state.view || (isMobile ? "day" : "week")) as View;
  const monday = mondayOf(state.date);
  const weekDates = Array.from({ length: 6 }, (_, i) => addDays(monday, i));
  const range = view === "day" ? { from: state.date, to: state.date } : { from: monday, to: addDays(monday, 6) };
  // Conflicts need every lesson in the range, so filters are applied on the client.
  const query = { ...range, branchId: state.branch };
  const lessons = useApi(["lessons", query], () => api.lessons.list(query));
  const { data: branches = [] } = useBranches();
  const { data: rooms = [] } = useRooms();
  const { data: courses = [] } = useCourses();
  const [dialog, setDialog] = useState<{ lesson: LessonRow | null; at?: { date: string; start: string; roomId?: string } } | null>(null);
  const [cancelling, setCancelling] = useState<LessonRow | null>(null);
  const [pendingMove, setPendingMove] = useState<{ lesson: LessonRow; to: { date: string; start: string; end: string }; clashes: Clash[] } | null>(null);

  const all = lessons.data ?? [];
  const sundayUsed = all.some((l) => l.date === addDays(monday, 6));
  const dates = view === "day" ? [state.date] : sundayUsed ? [...weekDates, addDays(monday, 6)] : weekDates;
  const onlineRooms = useMemo(() => new Set(rooms.filter((r) => r.online).map((r) => r.id)), [rooms]);
  const index = useMemo(() => buildClashIndex(all, onlineRooms), [all, onlineRooms]);
  const visible = all.filter((l) => (!state.teacher || l.teacherId === state.teacher) && (!state.group || l.groupId === state.group) && (!state.room || l.roomId === state.room));
  const courseOrder = useMemo(() => [...courses].sort((a, b) => a.id.localeCompare(b.id)).map((c) => c.id), [courses]);
  const toneOf = (l: LessonRow) => COURSE_TONES[Math.max(0, courseOrder.indexOf(l.courseId)) % COURSE_TONES.length];
  const legend = [...new Map(visible.map((l) => [l.courseId, l.courseName])).entries()];
  const selected = all.find((l) => l.id === state.lesson) ?? null;
  const conflictPairs = useMemo(() => {
    const seen = new Set<string>(); const pairs: { a: LessonRow; b: LessonRow; kinds: string[] }[] = [];
    visible.forEach((a) => (index.get(a.id) ?? []).forEach((c) => { const k = [a.id, c.other.id].sort().join(); if (!seen.has(k)) { seen.add(k); pairs.push({ a, b: c.other, kinds: [...new Set((index.get(a.id) ?? []).filter((x) => x.other.id === c.other.id).map((x) => KIND_LABEL[x.kind]))] }); } }));
    return pairs;
  }, [visible, index]);

  const options = useMemo(() => {
    const uniq = (pairs: [string, string][]) => [...new Map(pairs)].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return { teachers: uniq(all.map((l) => [l.teacherId, l.teacherName])), groups: uniq(all.map((l) => [l.groupId, l.groupName])), rooms: uniq(all.map((l) => [l.roomId, l.roomName])) };
  }, [all]);
  const activeFilters = [state.teacher, state.group, state.room].filter(Boolean).length;

  const move = useApiMutation((v: { lesson: LessonRow; to: { date: string; start: string; end: string; roomId?: string }; force?: boolean; undo?: boolean }) =>
    api.lessons.update(v.lesson.id, { ...v.to, ignoreConflicts: v.force }), {
    invalidate: ["lessons"],
    onSuccess: (_r, v) => {
      if (v.undo) { toast({ title: "O'zgarish bekor qilindi" }); return; }
      const before = { date: v.lesson.date, start: v.lesson.start, end: v.lesson.end, roomId: v.lesson.roomId };
      toast({ title: "Dars ko'chirildi", description: `${v.lesson.groupName}: ${uzDate.weekdayFirst(v.to.date)}, ${v.to.start}–${v.to.end}`,
        action: <ToastAction altText="Qaytarish" onClick={() => move.mutate({ lesson: { ...v.lesson, ...v.to }, to: before, force: true, undo: true })}>Qaytarish</ToastAction> });
    },
  });
  const cancel = useApiMutation((v: { id: string; reason: string }) => api.lessons.cancel(v.id, v.reason), { invalidate: ["lessons"], success: "Dars bekor qilindi", onSuccess: () => setCancelling(null) });
  const onMove = (lesson: LessonRow, to: { date: string; start: string; end: string }, clashes: Clash[]) => {
    if (clashes.length) setPendingMove({ lesson, to, clashes }); else move.mutate({ lesson, to });
  };

  const shift = (dir: 1 | -1) => setState({ date: addDays(state.date, dir * (view === "day" ? 1 : 7)), lesson: "" });
  const title = view === "day" ? uzDate.weekdayFirst(state.date) : `${uzDate.range(dates[0], dates[dates.length - 1])}, ${state.date.slice(0, 4)}`;
  const heading = role === "student" ? "Mening jadvalim" : role === "teacher" ? "Jadvalim" : "Dars jadvali";

  const panel = selected && (
    <LessonPanel lesson={selected} clashes={index.get(selected.id) ?? []} applying={move.isPending}
      suggestions={editable ? findSuggestions(selected, all, rooms, weekDates, onlineRooms) : []}
      onApply={(s) => move.mutate({ lesson: selected, to: s.patch })} onEdit={() => setDialog({ lesson: selected })}
      onCancel={() => setCancelling(selected)} onClose={() => setState({ lesson: "" })} />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 pb-8 pt-4 md:px-6">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 basis-full sm:mr-auto sm:basis-auto">
          <p className="text-[13px] font-semibold text-muted-foreground">{heading}</p>
          <h1 className="truncate text-[20px] leading-7 md:text-[22px]">{title}</h1>
        </div>
        <Button variant="outline" disabled={view === "day" ? state.date === isoOf(new Date()) : monday === mondayOf(isoOf(new Date()))} onClick={() => setState({ date: isoOf(new Date()), lesson: "" })}>Bugun</Button>
        <div className="flex">
          <Button variant="ghost" size="icon" onClick={() => shift(-1)} aria-label={view === "day" ? "Oldingi kun" : "Oldingi hafta"}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon" onClick={() => shift(1)} aria-label={view === "day" ? "Keyingi kun" : "Keyingi hafta"}><ChevronRight /></Button>
        </div>
        <Popover>
          <PopoverTrigger asChild><Button variant="outline" size="icon" aria-label="Sanani tanlash"><CalendarDays /></Button></PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-2">
            <MiniCalendar value={state.date} onPick={(d) => setState({ date: d, lesson: "" })} />
          </PopoverContent>
        </Popover>
        <Segmented<View> label="Ko'rinish" value={view} onChange={(v) => setState({ view: v, lesson: "" })} options={[{ value: "day", label: "Kun" }, { value: "week", label: "Hafta" }]} />
        {editable && <Button onClick={() => setDialog({ lesson: null })} className="ml-auto sm:ml-0" aria-label="Dars qo'shish"><Plus /><span className="hidden sm:inline">Dars qo'shish</span></Button>}
      </header>

      {role !== "student" && (
        <div role="search" className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&>*]:shrink-0">
          {!session!.user.branchId && <FilterSelect label="Filial" value={state.branch} onChange={(v) => setState({ branch: v, teacher: "", group: "", room: "" })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
          {role !== "teacher" && <FilterSelect label="Ustoz" value={state.teacher} onChange={(v) => setState({ teacher: v })} allLabel="Barcha ustozlar" options={options.teachers} />}
          <FilterSelect label="Guruh" value={state.group} onChange={(v) => setState({ group: v })} allLabel="Barcha guruhlar" options={options.groups} />
          <FilterSelect label="Xona" value={state.room} onChange={(v) => setState({ room: v })} allLabel="Barcha xonalar" options={options.rooms} />
          {activeFilters > 0 && <Button variant="ghost" size="sm" onClick={() => setState({ teacher: "", group: "", room: "" })}>Filtrlarni tozalash ({activeFilters})</Button>}
          {editable && <span className="ml-auto hidden text-xs text-muted-foreground lg:inline">Darsni sudrab ko'chiring · bo'sh joyga sichqonchani olib boring — dars qo'shish</span>}
        </div>
      )}

      {conflictPairs.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-[13px] text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <b>{conflictPairs.length} ta to'qnashuv:</b>
          <span className="min-w-0 flex-1 text-foreground">{conflictPairs[0].kinds.join(", ")} — {conflictPairs[0].a.groupName} va {conflictPairs[0].b.groupName}, {uzDate.weekdayFirst(conflictPairs[0].a.date)}, {conflictPairs[0].a.start}</span>
          <Button size="sm" variant="outline" className="border-destructive/40 bg-card text-destructive" onClick={() => setState({ lesson: conflictPairs[0].a.id, date: conflictPairs[0].a.date })}>Ko'rish va hal qilish</Button>
        </div>
      )}

      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {lessons.error ? <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} /> : lessons.isLoading ? <div className="flex flex-col gap-2 rounded-lg border bg-card p-4"><Skeleton className="h-6" /><Skeleton className="h-64" /></div> : (
            <TimeGrid dates={dates} lessons={visible} all={all} clashIndex={index} toneOf={toneOf} selectedId={state.lesson || null} onCreateAt={editable ? (date, start) => setDialog({ lesson: null, at: { date, start } }) : undefined}
              onSelect={(l) => setState({ lesson: l.id })} onOpenDay={(d) => setState({ date: d, view: "day" })} onMove={editable ? onMove : undefined} onlineRooms={onlineRooms} compact={view === "week"} />
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="Belgilar">
            {legend.map(([id, name]) => <span key={id} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${COURSE_TONES[Math.max(0, courseOrder.indexOf(id)) % COURSE_TONES.length].dot}`} />{name}</span>)}
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border-2 border-destructive" />To'qnashuv</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border border-dashed border-foreground/50" />Bekor qilingan</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-destructive" />Hozirgi vaqt</span>
          </div>
        </div>
        {selected && wide && <aside className="sticky top-20 w-[340px] shrink-0 rounded-lg border bg-card p-4">{panel}</aside>}
      </div>

      {role !== "student" && (
        <RoomAvailability date={view === "day" ? state.date : weekDates.includes(isoOf(new Date())) ? isoOf(new Date()) : state.date} lessons={all}
          rooms={rooms.filter((r) => r.active && !r.online && (!state.branch || r.branchId === state.branch))} branches={branches}
          onPick={editable ? (roomId, date, start) => setDialog({ lesson: null, at: { date, start, roomId } }) : undefined} />
      )}

      <Sheet open={!!selected && !wide} onOpenChange={(o) => !o && setState({ lesson: "" })}>
        <SheetContent side={isMobile ? "bottom" : "right"} className="max-h-[88vh] overflow-y-auto p-5 sm:max-w-[400px]">
          <SheetTitle className="sr-only">Dars tafsilotlari</SheetTitle><SheetDescription className="sr-only">Dars haqida ma'lumot va amallar</SheetDescription>
          {panel}
        </SheetContent>
      </Sheet>

      {editable && <LessonDialog open={!!dialog} onClose={() => setDialog(null)} lesson={dialog?.lesson ?? null} defaults={dialog?.at ? { date: dialog.at.date, start: dialog.at.start, end: endOf(dialog.at.start), ...(dialog.at.roomId || state.room ? { roomId: dialog.at.roomId || state.room } : {}) } : { ...(state.room ? { roomId: state.room } : {}) }} />}
      <ConfirmDialog open={!!cancelling} onClose={() => setCancelling(null)} title="Darsni bekor qilish" description={cancelling ? `${cancelling.groupName}, ${uzDate.weekdayFirst(cancelling.date)}, ${cancelling.start}` : undefined}
        confirmLabel="Darsni bekor qilish" destructive reason={{ label: "Sabab", placeholder: "Masalan: ustoz kasal, bayram kuni" }} pending={cancel.isPending} onConfirm={(reason) => cancel.mutate({ id: cancelling!.id, reason })} />
      <Modal open={!!pendingMove} onClose={() => setPendingMove(null)} title="Bu vaqtda to'qnashuv bor"
        description={pendingMove ? `${pendingMove.lesson.groupName} → ${uzDate.weekdayFirst(pendingMove.to.date)}, ${pendingMove.to.start}–${pendingMove.to.end}` : undefined}
        footer={<><Button variant="outline" onClick={() => setPendingMove(null)}>Ko'chirmaslik</Button><Button variant="destructive" onClick={() => { move.mutate({ lesson: pendingMove!.lesson, to: pendingMove!.to, force: true }); setPendingMove(null); }}>Baribir ko'chirish</Button></>}>
        <ul className="flex flex-col gap-1.5 text-[13px]">{pendingMove?.clashes.map((c, i) => <li key={i} className="rounded-md bg-danger-soft px-3 py-2"><b className="text-destructive">{KIND_LABEL[c.kind]}</b> — {c.other.groupName}, {c.other.start}–{c.other.end}, {c.other.roomName}, {c.other.teacherName}</li>)}</ul>
      </Modal>
    </div>
  );
}

/** Which rooms are free on a day: "now" status today and free windows (≥ 1 hour) inside working hours. Room details are edited only on Xonalar. */
function RoomAvailability({ date, lessons, rooms, branches, onPick }: { date: string; lessons: LessonRow[]; rooms: { id: string; name: string; capacity: number; branchId: string }[]; branches: { id: string; name: string; workingHours: { start: string; end: string; days: number[] } }[]; onPick?: (roomId: string, date: string, start: string) => void }) {
  const today = isoOf(new Date());
  const now = new Date().toTimeString().slice(0, 5);
  const weekday = ((new Date(`${date}T00:00:00`).getDay() + 6) % 7) + 1;
  const multiBranch = new Set(rooms.map((r) => r.branchId)).size > 1;
  return (
    <section aria-labelledby="rooms-h" className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="rooms-h" className="text-[15px] font-bold">Xonalar bandligi · {uzDate.weekdayFirst(date)}</h2>
        <a href="/rooms" className="text-[13px] font-semibold text-primary hover:underline">Xonalar va ularning ma'lumotlari</a>
      </div>
      {rooms.length === 0 ? <p className="px-4 py-3 text-[13px] text-muted-foreground">Xona yo'q.</p> : (
        <ul className="grid divide-y sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-3">
          {rooms.map((r) => {
            const b = branches.find((x) => x.id === r.branchId);
            const mine = lessons.filter((l) => l.roomId === r.id);
            const busy = date === today ? mine.find((l) => l.date === date && l.status !== "cancelled" && l.start <= now && now < l.end) : undefined;
            const free = b && b.workingHours.days.includes(weekday) ? freeWindows(mine, date, b.workingHours.start, b.workingHours.end) : [];
            return (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-2.5 sm:border-b">
                <span className="flex items-center justify-between gap-2 text-[13px]"><b className="truncate">{r.name} <span className="font-normal text-muted-foreground">· {r.capacity} o'rin{multiBranch && b ? ` · ${b.name}` : ""}</span></b>
                  {date === today && (busy ? <span className="shrink-0 text-xs font-semibold text-warning">Band {busy.end} gacha</span> : <span className="shrink-0 text-xs font-semibold text-success">Hozir bo'sh</span>)}</span>
                <span className="flex flex-wrap gap-1">{free.length ? free.map(([s, e]) => onPick
                  ? <button key={s} type="button" onClick={() => onPick(r.id, date, s)} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success hover:ring-1 hover:ring-success" aria-label={`${r.name}: ${s}–${e} bo'sh — dars qo'shish`}>{s}–{e}</button>
                  : <span key={s} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{s}–{e}</span>) : <span className="text-xs text-muted-foreground">Bo'sh vaqt yo'q</span>}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function MiniCalendar({ value, onPick }: { value: string; onPick: (iso: string) => void }) {
  const selected = new Date(`${value}T00:00:00`);
  return (
    <Calendar mode="single" weekStartsOn={1} selected={selected} defaultMonth={selected} onSelect={(d) => d && onPick(isoOf(d))}
      formatters={{ formatCaption: (d) => `${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}`, formatWeekdayName: (d) => ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"][d.getDay()] }}
      labels={{ labelPrevious: () => "Oldingi oy", labelNext: () => "Keyingi oy" }}
      classNames={{ day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground", day_today: "bg-gold-soft text-gold-ink font-bold" }} />
  );
}
