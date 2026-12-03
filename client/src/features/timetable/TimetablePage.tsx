/**
 * Dars jadvali — calendar with a time axis (day and week views), filters,
 * colour legend, conflict alerts, drag-and-drop with confirmation/undo, and a
 * lesson panel. Editing needs `lessons.write`; others get the same view read-only.
 */
import { useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, ErrorState, FilterSelect, Modal, Segmented, Skeleton, Spinner, useUrlState } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { MONTHS, uzDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBranches, useCourses, useRooms } from "@/features/shared/refs";
import { ConflictBox, LessonDialog, ScopeChoice } from "./LessonDialog";
import type { EditScope } from "@/api/contracts";
import { LessonPanel } from "./LessonPanel";
import { COURSE_TONES, KIND_LABEL, clashIndex as buildClashIndex, freeWindows, isoOf, isoWeekdayOf, openWeekdays, shownWeekDates, suggestions as findSuggestions, type Clash } from "./schedule";
import { TimeGrid } from "./TimeGrid";

import { tl, tlx, useLang } from "@/lib/i18n";
type View = "day" | "week";
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };
const endOf = (start: string, minutes = 90) => { const m = Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + minutes; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return addDays(iso, -((d.getDay() + 6) % 7)); };

export default function TimetablePage() {
  const { can, session } = useAuth();
  const lang = useLang();
  const role = session!.user.role;
  const editable = can("lessons.write");
  const isMobile = useIsMobile();
  const wide = useSyncExternalStore((cb) => { const m = window.matchMedia("(min-width: 1280px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia("(min-width: 1280px)").matches, () => true);
  const [state, setState] = useUrlState({ view: "", date: isoOf(new Date()), branch: "", teacher: "", group: "", room: "", lesson: "" });
  const view: View = (state.view || (isMobile ? "day" : "week")) as View;
  const monday = mondayOf(state.date);
  // Both views load the whole week: the day view then steps over the same days the week view shows.
  const range = { from: monday, to: addDays(monday, 6) };
  // Conflicts need every lesson in the range, so filters are applied on the client.
  const query = { ...range, branchId: state.branch };
  const lessons = useApi(["lessons", query], () => api.lessons.list(query));
  const { data: branches = [] } = useBranches();
  const { data: rooms = [] } = useRooms();
  const { data: courses = [] } = useCourses();
  const [dialog, setDialog] = useState<{ lesson: LessonRow | null; at?: { date: string; start: string; roomId?: string } } | null>(null);
  const [cancelling, setCancelling] = useState<LessonRow | null>(null);
  const [pendingMove, setPendingMove] = useState<{ lesson: LessonRow; to: { date: string; start: string; end: string }; clashes: Clash[] } | null>(null);

  const week = lessons.data ?? [];
  const open = openWeekdays(branches, state.branch || session?.user.branchId);
  const weekDates = shownWeekDates(monday, open, week.map((l) => l.date), addDays);
  const all = useMemo(() => (view === "day" ? week.filter((l) => l.date === state.date) : week), [week, view, state.date]);
  const dates = view === "day" ? [state.date] : weekDates;
  const dayOff = view === "day" && !open.includes(isoWeekdayOf(state.date));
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
  }, [visible, index, lang]);

  const options = useMemo(() => {
    const uniq = (pairs: [string, string][]) => [...new Map(pairs)].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return { teachers: uniq(all.map((l) => [l.teacherId, l.teacherName])), groups: uniq(all.map((l) => [l.groupId, l.groupName])), rooms: uniq(all.map((l) => [l.roomId, l.roomName])) };
  }, [all]);
  const activeFilters = [state.teacher, state.group, state.room].filter(Boolean).length;
  /** Phones: every filter sits under one "Filtrlar" button; the count shows how many are on. */
  const [filtersOpen, setFiltersOpen] = useState(false);
  const mobileActive = activeFilters + (state.branch && !session?.user.branchId ? 1 : 0);

  const move = useApiMutation((v: { lesson: LessonRow; to: { date: string; start: string; end: string; roomId?: string }; force?: boolean; undo?: boolean; scope?: EditScope }) =>
    api.lessons.update(v.lesson.id, { ...v.to, ignoreConflicts: v.force, scope: v.scope }), {
    invalidate: ["lessons"],
    onSuccess: (r, v) => {
      setPendingMove(null);
      if (v.undo) { toast({ title: tl("O'zgarish bekor qilindi") }); return; }
      const closed = r.holidays ? ` ${tl("{0} ta sana bayram — o'sha kuni dars o'tmaydi, qolgan haftalar ko'chirildi.", r.holidays)}` : "";
      if (r.changed > 1) { toast({ title: tl("{0} ta dars ko'chirildi", r.changed), description: tl("{0}: shu va keyingi haftalar", v.lesson.groupName) + closed }); return; }
      if (closed) { toast({ title: tl("Dars ko'chirildi"), description: closed.trim() }); return; }
      const before = { date: v.lesson.date, start: v.lesson.start, end: v.lesson.end, roomId: v.lesson.roomId };
      toast({ title: tl("Dars ko'chirildi"), description: `${v.lesson.groupName}: ${uzDate.weekdayFirst(v.to.date)}, ${v.to.start}–${v.to.end}`,
        action: <ToastAction altText={tl("Qaytarish")} onClick={() => move.mutate({ lesson: { ...v.lesson, ...v.to }, to: before, force: true, undo: true })}>{tl("Qaytarish")}</ToastAction> });
    },
  });
  const cancel = useApiMutation((v: { id: string; reason: string }) => api.lessons.cancel(v.id, v.reason), { invalidate: ["lessons"], success: tl("Dars bekor qilindi"), onSuccess: () => setCancelling(null) });
  // A weekly lesson always asks "only this / this and following weeks"; a one-time lesson asks only when something is booked.
  const onMove = (lesson: LessonRow, to: { date: string; start: string; end: string }, clashes: Clash[]) => {
    if (clashes.length || lesson.seriesId) setPendingMove({ lesson, to, clashes }); else move.mutate({ lesson, to });
  };

  /** Day view: the next shown day (open, or with lessons this week); week view: ±7 days. */
  const shift = (dir: 1 | -1) => {
    if (view !== "day") return setState({ date: addDays(state.date, dir * 7), lesson: "" });
    let d = addDays(state.date, dir);
    for (let i = 0; i < 7 && !open.includes(isoWeekdayOf(d)) && !(mondayOf(d) === monday && weekDates.includes(d)); i += 1) d = addDays(d, dir);
    setState({ date: d, lesson: "" });
  };
  const title = view === "day" ? uzDate.weekdayFirst(state.date) : `${uzDate.range(dates[0], dates[dates.length - 1])}, ${state.date.slice(0, 4)}`;
  const heading = role === "student" ? tl("Mening jadvalim") : role === "teacher" ? tl("Jadvalim") : tl("Dars jadvali");

  const panel = selected && (
    <LessonPanel lesson={selected} clashes={index.get(selected.id) ?? []} applying={move.isPending}
      suggestions={editable ? findSuggestions(selected, all, rooms, weekDates, onlineRooms) : []}
      onApply={(s) => (selected.seriesId ? setPendingMove({ lesson: selected, to: s.patch, clashes: [] }) : move.mutate({ lesson: selected, to: s.patch }))} onEdit={() => setDialog({ lesson: selected })}
      onCancel={() => setCancelling(selected)} onClose={() => setState({ lesson: "" })} />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 pb-8 pt-4 md:px-6">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 basis-full sm:mr-auto sm:basis-auto">
          <p className="text-[13px] font-semibold text-muted-foreground">{heading}</p>
          <h1 className="truncate text-[20px] leading-7 md:text-[22px]">{title}</h1>
        </div>
        <Button variant="outline" disabled={view === "day" ? state.date === isoOf(new Date()) : monday === mondayOf(isoOf(new Date()))} onClick={() => setState({ date: isoOf(new Date()), lesson: "" })}>{tl("Bugun")}</Button>
        <div className="flex">
          <Button variant="ghost" size="icon" onClick={() => shift(-1)} aria-label={view === "day" ? tl("Oldingi kun") : tl("Oldingi hafta")}><ChevronLeft /></Button>
          <Button variant="ghost" size="icon" onClick={() => shift(1)} aria-label={view === "day" ? tl("Keyingi kun") : tl("Keyingi hafta")}><ChevronRight /></Button>
        </div>
        <Popover>
          <PopoverTrigger asChild><Button variant="outline" size="icon" aria-label={tl("Sanani tanlash")}><CalendarDays /></Button></PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-2">
            <MiniCalendar value={state.date} onPick={(d) => setState({ date: d, lesson: "" })} />
          </PopoverContent>
        </Popover>
        <Segmented<View> label={tl("Ko'rinish")} value={view} onChange={(v) => setState({ view: v, lesson: "" })} options={[{ value: "day", label: tl("Kun") }, { value: "week", label: tl("Hafta") }]} />
        {editable && <Button onClick={() => setDialog({ lesson: null })} className="ml-auto sm:ml-0" aria-label={tl("Dars qo'shish")}><Plus /><span className="hidden sm:inline">{tl("Dars qo'shish")}</span></Button>}
      </header>

      {role !== "student" && isMobile && (
        <div role="search" className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setFiltersOpen(true)} aria-label={mobileActive ? tl("Filtrlar: {0} ta yoqilgan", mobileActive) : tl("Filtrlar")}>
            <SlidersHorizontal />{tl("Filtrlar")}
            {mobileActive > 0 && <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground" aria-hidden>{mobileActive}</span>}
          </Button>
          {mobileActive > 0 && <Button variant="ghost" size="sm" onClick={() => setState({ branch: session?.user.branchId ? state.branch : "", teacher: "", group: "", room: "" })}>{tl("Tozalash")}</Button>}
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="max-h-[88vh] overflow-y-auto p-5">
              <SheetTitle>{tl("Filtrlar")}</SheetTitle><SheetDescription className="sr-only">{tl("Jadvalni filial, ustoz, guruh yoki xona bo'yicha saralash")}</SheetDescription>
              <div className="mt-4 flex flex-col gap-3">
          {!session!.user.branchId && <FilterSelect label={tl("Filial")} className={"w-full"} value={state.branch} onChange={(v) => setState({ branch: v, teacher: "", group: "", room: "" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
          {role !== "teacher" && <FilterSelect label={tl("Ustoz")} className={"w-full"} value={state.teacher} onChange={(v) => setState({ teacher: v })} allLabel={tl("Barcha ustozlar")} options={options.teachers} />}
          <FilterSelect label={tl("Guruh")} className={"w-full"} value={state.group} onChange={(v) => setState({ group: v })} allLabel={tl("Barcha guruhlar")} options={options.groups} />
          <FilterSelect label={tl("Xona")} className={"w-full"} value={state.room} onChange={(v) => setState({ room: v })} allLabel={tl("Barcha xonalar")} options={options.rooms} />
              </div>
              <div className="mt-5 flex gap-2">
                <Button variant="outline" className="flex-1" disabled={!mobileActive} onClick={() => setState({ branch: session?.user.branchId ? state.branch : "", teacher: "", group: "", room: "" })}>{tl("Tozalash")}</Button>
                <Button className="flex-1" onClick={() => setFiltersOpen(false)}>{tl("Ko'rsatish")}</Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}
      {role !== "student" && !isMobile && (
        <div role="search" className="flex flex-wrap items-center gap-2">
          {!session!.user.branchId && <FilterSelect label={tl("Filial")} className={undefined} value={state.branch} onChange={(v) => setState({ branch: v, teacher: "", group: "", room: "" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
          {role !== "teacher" && <FilterSelect label={tl("Ustoz")} className={undefined} value={state.teacher} onChange={(v) => setState({ teacher: v })} allLabel={tl("Barcha ustozlar")} options={options.teachers} />}
          <FilterSelect label={tl("Guruh")} className={undefined} value={state.group} onChange={(v) => setState({ group: v })} allLabel={tl("Barcha guruhlar")} options={options.groups} />
          <FilterSelect label={tl("Xona")} className={undefined} value={state.room} onChange={(v) => setState({ room: v })} allLabel={tl("Barcha xonalar")} options={options.rooms} />
          {activeFilters > 0 && <Button variant="ghost" size="sm" onClick={() => setState({ teacher: "", group: "", room: "" })}>{tlx("Filtrlarni tozalash ({0})", activeFilters)}</Button>}
          {editable && <span className="ml-auto hidden text-xs text-muted-foreground lg:inline">{tl("Darsni sudrab ko'chiring · bo'sh joyga sichqonchani olib boring — dars qo'shish")}</span>}
        </div>
      )}

      {dayOff && (
        <p role="status" className="rounded-md border bg-muted/50 px-3 py-2 text-[13px] text-muted-foreground">
          {all.length ? tl("Dam olish kuni: filial bu kuni ishlamaydi. Bu darslar oldin qo'yilgan — ko'chiring yoki bekor qiling.") : tl("Dam olish kuni: filial bu kuni ishlamaydi.")}
        </p>
      )}
            {conflictPairs.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-[13px] text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <b>{tlx("{0} ta to'qnashuv:", conflictPairs.length)}</b>
          <span className="min-w-0 flex-1 text-foreground">{conflictPairs[0].kinds.join(", ")} — {tl("{0} va {1}", conflictPairs[0].a.groupName, conflictPairs[0].b.groupName)}, {uzDate.weekdayFirst(conflictPairs[0].a.date)}, {conflictPairs[0].a.start}</span>
          <Button size="sm" variant="outline" className="border-destructive/40 bg-card text-destructive" onClick={() => setState({ lesson: conflictPairs[0].a.id, date: conflictPairs[0].a.date })}>{tl("Ko'rish va hal qilish")}</Button>
        </div>
      )}

      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          {lessons.error ? <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} /> : lessons.isLoading ? <div className="flex flex-col gap-2 rounded-lg border bg-card p-4"><Skeleton className="h-6" /><Skeleton className="h-64" /></div> : isMobile ? (
            <Agenda closedDates={dates.filter((d) => !open.includes(isoWeekdayOf(d)))} dates={dates} lessons={visible} clashIndex={index} toneOf={toneOf} onSelect={(l) => setState({ lesson: l.id })} onAdd={editable ? (date) => setDialog({ lesson: null, at: { date, start: "" } }) : undefined} />
          ) : (
            <TimeGrid closedDates={dates.filter((d) => !open.includes(isoWeekdayOf(d)))} dates={dates} lessons={visible} all={all} clashIndex={index} toneOf={toneOf} selectedId={state.lesson || null} onCreateAt={editable ? (date, start) => setDialog({ lesson: null, at: { date, start } }) : undefined}
              onSelect={(l) => setState({ lesson: l.id })} onOpenDay={(d) => setState({ date: d, view: "day" })} onMove={editable ? onMove : undefined} onlineRooms={onlineRooms} compact={view === "week"} />
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label={tl("Belgilar")}>
            {legend.map(([id, name]) => <span key={id} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${COURSE_TONES[Math.max(0, courseOrder.indexOf(id)) % COURSE_TONES.length].dot}`} />{name}</span>)}
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border-2 border-destructive" />{tl("To'qnashuv")}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-3.5 rounded-sm border border-dashed border-foreground/50" />{tl("Bekor qilingan")}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-destructive" />{tl("Hozirgi vaqt")}</span>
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
        <SheetContent side={isMobile ? "bottom" : "right"} className="max-h-[88vh] overflow-y-auto p-5 sm:max-w-[400px] [&>button:last-child]:hidden">
          <SheetTitle className="sr-only">{tl("Dars tafsilotlari")}</SheetTitle><SheetDescription className="sr-only">{tl("Dars haqida ma'lumot va amallar")}</SheetDescription>
          {panel}
        </SheetContent>
      </Sheet>

      {editable && <LessonDialog open={!!dialog} onClose={() => setDialog(null)} lesson={dialog?.lesson ?? null}
        defaults={{ ...(dialog?.at ? { date: dialog.at.date, ...(dialog.at.start ? { start: dialog.at.start, end: endOf(dialog.at.start) } : {}) } : { date: state.date < isoOf(new Date()) ? isoOf(new Date()) : state.date }), ...(dialog?.at?.roomId || state.room ? { roomId: dialog?.at?.roomId || state.room } : {}), ...(state.group ? { groupId: state.group } : {}), ...(state.teacher ? { teacherId: state.teacher } : {}) }} />}
      <ConfirmDialog open={!!cancelling} onClose={() => setCancelling(null)} title={tl("Darsni bekor qilish")} description={cancelling ? `${cancelling.groupName}, ${uzDate.weekdayFirst(cancelling.date)}, ${cancelling.start}` : undefined}
        confirmLabel={tl("Darsni bekor qilish")} destructive reason={{ label: tl("Sabab"), placeholder: tl("Masalan: ustoz kasal, bayram kuni") }} pending={cancel.isPending} onConfirm={(reason) => cancel.mutate({ id: cancelling!.id, reason })} />
      <MoveDialog move={pendingMove} pending={move.isPending} error={move.error?.message} onClose={() => { setPendingMove(null); move.reset(); }}
        onConfirm={(v) => move.mutate({ lesson: pendingMove!.lesson, to: { ...pendingMove!.to, ...(v.roomId ? { roomId: v.roomId } : {}) }, scope: v.scope, force: v.force })} />
    </div>
  );
}

/** Confirms a drag-and-drop or one-click move: scope for weekly lessons, live conflict check with free rooms, and an explicit override. */
function MoveDialog({ move, pending, error, onClose, onConfirm }: { move: { lesson: LessonRow; to: { date: string; start: string; end: string }; clashes: Clash[] } | null; pending: boolean; error?: string; onClose: () => void; onConfirm: (v: { scope: EditScope; roomId?: string; force?: boolean }) => void }) {
  const [scope, setScope] = useState<EditScope>("one");
  const [roomId, setRoomId] = useState<string | undefined>();
  const key = move ? `${move.lesson.id}|${move.to.date}|${move.to.start}` : "";
  const [shownFor, setShownFor] = useState("");
  if (key !== shownFor) { setShownFor(key); setScope("one"); setRoomId(undefined); }
  const plan = useApi(["lessons", "plan", "move", key, scope, roomId], () => api.lessons.plan({ lessonId: move!.lesson.id, ...move!.to, roomId: roomId ?? move!.lesson.roomId, scope }), { enabled: !!move, staleTime: 0 });
  const conflicts = plan.data?.conflicts.length ?? 0;
  return (
    <Modal open={!!move} onClose={onClose} title={conflicts ? tl("Bu vaqtda to'qnashuv bor") : tl("Darsni ko'chirish")}
      description={move ? `${move.lesson.groupName}: ${uzDate.weekdayFirst(move.lesson.date)}, ${move.lesson.start} → ${uzDate.weekdayFirst(move.to.date)}, ${move.to.start}–${move.to.end}` : undefined}
      footer={<>
        <Button variant="outline" onClick={onClose}>{tl("Ko'chirmaslik")}</Button>
        {conflicts > 0 && <Button variant="destructive" disabled={pending} onClick={() => onConfirm({ scope, roomId, force: true })}>{tl("Baribir ko'chirish")}</Button>}
        <Button disabled={pending || plan.isFetching || conflicts > 0} onClick={() => onConfirm({ scope, roomId })}>{pending && <Spinner />}{tl("Ko'chirish")}</Button>
      </>}>
      {move?.lesson.seriesId && <ScopeChoice value={scope} onChange={setScope} />}
      <ConflictBox plan={plan.data} loading={plan.isFetching && !plan.data} onRoom={setRoomId} />
      {roomId && <p className="text-[13px]">{tl("Yangi xona tanlandi.")}</p>}
      {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">{error}</p>}
    </Modal>
  );
}

/** Phone view: lessons as a day-by-day list. Tapping a lesson opens its details (with "Vaqtni o'zgartirish"). */
function Agenda({ dates, lessons, clashIndex, toneOf, onSelect, onAdd, closedDates = [] }: { closedDates?: string[]; dates: string[]; lessons: LessonRow[]; clashIndex: Map<string, Clash[]>; toneOf: (l: LessonRow) => { block: string; dot: string }; onSelect: (l: LessonRow) => void; onAdd?: (date: string) => void }) {
  const today = isoOf(new Date());
  return (
    <div className="flex flex-col gap-4">
      {dates.map((d) => {
        const list = lessons.filter((l) => l.date === d);
        return (
          <section key={d} aria-labelledby={`ag-${d}`} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 id={`ag-${d}`} className={cn("text-[15px] font-bold", d === today && "text-primary")}>{uzDate.weekdayFirst(d)}{d === today && tl(" · bugun")}{closedDates.includes(d) && <span className="font-semibold text-warning">{tl(" · dam olish kuni")}</span>}</h2>
              {onAdd && !closedDates.includes(d) && <Button size="sm" variant="ghost" onClick={() => onAdd(d)} aria-label={tl("{0}: dars qo'shish", uzDate.weekdayFirst(d))}><Plus />{tl("Qo'shish")}</Button>}
            </div>
            {list.length ? list.map((l) => {
              const cancelled = l.status === "cancelled"; const clash = clashIndex.get(l.id);
              return (
                <button key={l.id} type="button" onClick={() => onSelect(l)} className={cn("flex min-h-[64px] w-full items-stretch gap-3 rounded-lg border bg-card p-3 text-left hover:border-primary/50", clash && !cancelled && "border-2 border-destructive", cancelled && "opacity-60")}
                  aria-label={tl("{0}–{1}, {2}, {3}, {4}{5}{6}. Tafsilotlar", l.start, l.end, l.groupName, l.roomName, l.teacherName, cancelled ? tl(", bekor qilingan") : "", clash ? tl(", to'qnashuv") : "")}>
                  <span className={cn("w-1.5 shrink-0 rounded-full", toneOf(l).dot)} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2"><b className={cn("num text-[15px]", cancelled && "line-through")}>{l.start}–{l.end}</b>{clash && !cancelled && <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden />}</span>
                    <b className="block truncate">{l.groupName}{l.courseName !== l.groupName && <span className="font-normal text-muted-foreground"> · {l.courseName}</span>}</b>
                    <span className="block truncate text-[13px] text-muted-foreground">{l.roomName} · {l.teacherName}</span>
                  </span>
                </button>
              );
            }) : <p className="rounded-lg border border-dashed px-3 py-3 text-[13px] text-muted-foreground">{tl("Dars yo'q")}</p>}
          </section>
        );
      })}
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
        <h2 id="rooms-h" className="text-[15px] font-bold">{tlx("Xonalar bandligi · {0}", uzDate.weekdayFirst(date))}</h2>
        <a href="/rooms" className="text-[13px] font-semibold text-primary hover:underline">{tl("Xonalar va ularning ma'lumotlari")}</a>
      </div>
      {rooms.length === 0 ? <p className="px-4 py-3 text-[13px] text-muted-foreground">{tl("Xona yo'q.")}</p> : (
        <ul className="grid divide-y sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-3">
          {rooms.map((r) => {
            const b = branches.find((x) => x.id === r.branchId);
            const mine = lessons.filter((l) => l.roomId === r.id);
            const busy = date === today ? mine.find((l) => l.date === date && l.status !== "cancelled" && l.start <= now && now < l.end) : undefined;
            const free = b && b.workingHours.days.includes(weekday) ? freeWindows(mine, date, b.workingHours.start, b.workingHours.end) : [];
            return (
              <li key={r.id} className="flex flex-col gap-1 px-4 py-2.5 sm:border-b">
                <span className="flex items-center justify-between gap-2 text-[13px]"><b className="truncate">{r.name} <span className="font-normal text-muted-foreground">{tlx("· {0} o'rin{1}", r.capacity, multiBranch && b ? ` · ${b.name}` : "")}</span></b>
                  {date === today && (busy ? <span className="shrink-0 text-xs font-semibold text-warning">{tlx("Band {0} gacha", busy.end)}</span> : <span className="shrink-0 text-xs font-semibold text-success">{tl("Hozir bo'sh")}</span>)}</span>
                <span className="flex flex-wrap gap-1">{free.length ? free.map(([s, e]) => onPick
                  ? <button key={s} type="button" onClick={() => onPick(r.id, date, s)} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success hover:ring-1 hover:ring-success" aria-label={tl("{0}: {1}–{2} bo'sh — dars qo'shish", r.name, s, e)}>{s}–{e}</button>
                  : <span key={s} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{s}–{e}</span>) : <span className="text-xs text-muted-foreground">{tl("Bo'sh vaqt yo'q")}</span>}</span>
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
      formatters={{ formatCaption: (d) => `${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}`, formatWeekdayName: (d) => [tl("Ya"), tl("Du"), tl("Se"), tl("Ch"), tl("Pa"), tl("Ju"), tl("Sh")][d.getDay()] }}
      labels={{ labelPrevious: () => tl("Oldingi oy"), labelNext: () => tl("Keyingi oy") }}
      classNames={{ day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground", day_today: "bg-gold-soft text-gold-ink font-bold" }} />
  );
}
