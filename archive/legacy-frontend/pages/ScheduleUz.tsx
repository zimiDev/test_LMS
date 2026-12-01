import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, startOfWeek } from "date-fns";
import { uz } from "date-fns/locale";
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, RotateCcw } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import {
  CONFLICT_LABEL, DayAgenda, TimetableLoading, WeekBoard, brand, buildConflictIndex, conflictsFor, fmtDayLong, fmtDayMonth, fmtRange,
  moveLesson, sameDay, startOf, suggestSlots, teacherKey, teacherName, toApiDate, uniqueKinds, type LessonConflict, type TimetableLesson,
} from "@/components/Timetable";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import type { DemoGroup } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

type View = "day" | "week";
type Filters = { branch: string; teacher: string; group: string; room: string };
const NO_FILTERS: Filters = { branch: "all", teacher: "all", group: "all", room: "all" };

const today = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export default function ScheduleUz() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();

  const [view, setView] = useState<View>("day");
  const [day, setDay] = useState<Date>(today);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, TimetableLesson>>({});
  const [conflictCursor, setConflictCursor] = useState(0);

  const { data: groups = [] } = useQuery<DemoGroup[]>({
    queryKey: ["admin-groups"],
    queryFn: async () => (await apiFetch<{ skilled_worker?: DemoGroup[] }>("/api/v1/groups/all")).skilled_worker ?? [],
  });
  // Conflicts depend on every lesson, so the page always loads the full schedule and filters on the client.
  const { data = [], isLoading } = useQuery<TimetableLesson[]>({
    queryKey: ["admin-schedule", "all"],
    queryFn: () => apiFetch<TimetableLesson[]>("/api/v1/schedule/all"),
  });

  const branchByGroup = useMemo(() => new Map(groups.map((g) => [g.group.en, g.branch])), [groups]);
  const branchOf = useMemo(() => (lesson: TimetableLesson) => branchByGroup.get(lesson.group.en) ?? "—", [branchByGroup]);

  const lessons = useMemo(() => data.map((l) => pending[l.lesson_id] ?? l), [data, pending]);
  const conflictIndex = useMemo(() => buildConflictIndex(lessons, branchOf), [lessons, branchOf]);
  const editedIds = useMemo(() => new Set(Object.keys(pending)), [pending]);

  const passes = (l: TimetableLesson) =>
    (filters.branch === "all" || branchOf(l) === filters.branch) &&
    (filters.teacher === "all" || teacherKey(l) === filters.teacher) &&
    (filters.group === "all" || l.group.en === filters.group) &&
    (filters.room === "all" || l.classroom === filters.room);
  const visible = lessons.filter(passes);

  // ---- week & options ------------------------------------------------------
  const weekStart = startOfWeek(day, { weekStartsOn: 1 });
  const sunday = addDays(weekStart, 6);
  const weekDays = Array.from({ length: 6 }, (_, i) => addDays(weekStart, i)).concat(lessons.some((l) => sameDay(startOf(l), sunday)) ? [sunday] : []);
  const inWeek = (l: TimetableLesson) => { const t = startOf(l).getTime(); return t >= weekStart.getTime() && t < addDays(weekStart, 7).getTime(); };

  const branches = useMemo(() => Array.from(new Set(groups.map((g) => g.branch))).sort(), [groups]);
  const teachers = useMemo(() => {
    const map = new Map<string, string>();
    lessons.filter((l) => filters.branch === "all" || branchOf(l) === filters.branch).forEach((l) => map.set(teacherKey(l), teacherName(l)));
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [lessons, filters.branch, branchOf]);
  const groupOptions = groups.filter((g) => filters.branch === "all" || g.branch === filters.branch);
  const roomsOfBranch = (branch: string) => Array.from(new Set(lessons.filter((l) => branch === "all" || branchOf(l) === branch).map((l) => l.classroom))).sort();
  const rooms = useMemo(() => roomsOfBranch(filters.branch), [lessons, filters.branch, branchOf]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- conflicts in the visible week (respecting filters) -------------------
  const weekConflicts = useMemo(() => {
    const seen = new Set<string>();
    const pairs: { a: TimetableLesson; b: TimetableLesson; kinds: string[] }[] = [];
    lessons.filter((l) => inWeek(l) && passes(l)).sort((a, b) => a.event.startAt.localeCompare(b.event.startAt)).forEach((a) => {
      const byOther = new Map<string, LessonConflict[]>();
      (conflictIndex.get(a.lesson_id) ?? []).forEach((c) => byOther.set(c.other.lesson_id, [...(byOther.get(c.other.lesson_id) ?? []), c]));
      byOther.forEach((list, otherId) => {
        const key = [a.lesson_id, otherId].sort().join("|");
        if (seen.has(key)) return;
        seen.add(key);
        pairs.push({ a, b: list[0].other, kinds: uniqueKinds(list).map((k) => CONFLICT_LABEL[k]) });
      });
    });
    return pairs;
  }, [lessons, conflictIndex, filters, weekStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const currentPair = weekConflicts.length ? weekConflicts[conflictCursor % weekConflicts.length] : null;

  const conflictDays = useMemo(() => {
    const days = new Map<string, Date>();
    visible.forEach((l) => { if (conflictIndex.has(l.lesson_id)) { const d = startOf(l); d.setHours(0, 0, 0, 0); days.set(d.toDateString(), d); } });
    return Array.from(days.values());
  }, [visible, conflictIndex]);

  // ---- moving lessons --------------------------------------------------------
  const lessonById = (id: string | null) => (id ? lessons.find((l) => l.lesson_id === id) ?? null : null);
  const original = (id: string) => data.find((l) => l.lesson_id === id);
  const stage = (moved: TimetableLesson) => {
    setPending((prev) => {
      const base = original(moved.lesson_id);
      const next = { ...prev };
      if (base && base.event.startAt === moved.event.startAt && base.event.endAt === moved.event.endAt && base.classroom === moved.classroom) delete next[moved.lesson_id];
      else next[moved.lesson_id] = moved;
      return next;
    });
  };
  const preview = (to: Parameters<typeof moveLesson>[1]) => {
    const lesson = lessonById(draggingId);
    if (!lesson) return null;
    const moved = moveLesson(lesson, to);
    if (moved.event.startAt === lesson.event.startAt && moved.classroom === lesson.classroom) return null;
    return conflictsFor(moved, lessons, branchOf);
  };
  const drop = (to: Parameters<typeof moveLesson>[1]) => {
    const lesson = lessonById(draggingId);
    setDraggingId(null);
    if (!lesson) return;
    stage(moveLesson(lesson, to));
    setSelectedId(lesson.lesson_id);
  };

  const saveMutation = useMutation({
    mutationFn: async (changes: TimetableLesson[]) => {
      const saved: string[] = [];
      try {
        for (const lesson of changes) {
          await apiFetch(`/api/v1/schedule/lessons/${lesson.lesson_id}`, {
            method: "PATCH",
            body: JSON.stringify({ date: toApiDate(startOf(lesson)), event: lesson.event, classroom: lesson.classroom }),
          });
          saved.push(lesson.lesson_id);
        }
      } finally {
        setPending((prev) => { const next = { ...prev }; saved.forEach((id) => delete next[id]); return next; });
      }
      return saved.length;
    },
    onSuccess: (count) => toast({ title: "Saqlandi", description: `${count} ta dars yangilandi.` }),
    onError: (error: Error) => toast({ variant: "destructive", title: "Saqlanmadi", description: error.message || "Darslarni yangilab bo'lmadi." }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin-schedule"] }),
  });

  // ---- navigation ------------------------------------------------------------
  const shift = (direction: 1 | -1) => setDay((d) => addDays(d, direction * (view === "day" ? 1 : 7)));
  const openDay = (d: Date) => { setDay(d); setView("day"); };
  const focusConflict = () => {
    if (!weekConflicts.length) return;
    const pair = weekConflicts[(conflictCursor + (currentPair && selectedId === currentPair.a.lesson_id ? 1 : 0)) % weekConflicts.length];
    setConflictCursor(weekConflicts.indexOf(pair));
    setSelectedId(pair.a.lesson_id);
    const d = startOf(pair.a); d.setHours(0, 0, 0, 0);
    openDay(d);
  };
  const setFilter = (key: keyof Filters, value: string) => setFilters((f) => ({ ...f, [key]: value, ...(key === "branch" ? { group: "all", room: "all", teacher: "all" } : {}) }));
  const activeFilters = (Object.keys(filters) as (keyof Filters)[]).filter((k) => filters[k] !== "all").length;

  const now = new Date();
  const boardProps = {
    lessons: visible, conflictIndex, branchOf, selectedId, draggingId, editedIds,
    onSelect: (id: string) => setSelectedId((cur) => (cur === id ? null : id)),
    onDragStart: (id: string) => setDraggingId(id),
    onDragEnd: () => setDraggingId(null),
  };

  const selected = lessonById(selectedId);
  const weekVisible = visible.filter(inWeek);
  const dayCount = visible.filter((l) => sameDay(startOf(l), day)).length;

  const inspector = (
    <Inspector
      lesson={selected}
      branch={selected ? branchOf(selected) : ""}
      conflicts={selected ? conflictIndex.get(selected.lesson_id) ?? [] : []}
      edited={selected ? editedIds.has(selected.lesson_id) : false}
      suggestions={selected ? suggestSlots(selected, lessons, branchOf, roomsOfBranch(branchOf(selected)), weekDays) : []}
      onApply={(moved) => stage(moved)}
      onRevert={() => selected && setPending((prev) => { const next = { ...prev }; delete next[selected.lesson_id]; return next; })}
      onClose={() => setSelectedId(null)}
      stats={{ lessons: weekVisible.length, hours: Math.round(weekVisible.reduce((sum, l) => sum + (new Date(l.event.endAt).getTime() - startOf(l).getTime()) / 36e5, 0)), conflicts: weekConflicts.length }}
    />
  );

  return (
    <AdminLayout>
      <div className="flex min-h-full w-full flex-col">
        {currentPair && (
          <div role="alert" className={cn("flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm lg:px-8", brand.dangerSolid)}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              <b>{weekConflicts.length} ta to'qnashuv</b> bu haftada. {currentPair.kinds.join(", ")}: {currentPair.a.subject} va {currentPair.b.subject} — {fmtDayLong(startOf(currentPair.a))}, {fmtRange(currentPair.a)}
            </span>
            <Button size="sm" variant="ghost" onClick={focusConflict} className="border border-white/60 text-white hover:bg-white/10 hover:text-white">Keyingisini ko'rish →</Button>
          </div>
        )}

        <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 lg:px-8">
          <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><span className="h-2 w-2 rounded-full bg-[#C99A2E]" aria-hidden />Dars jadvali</p>
              <h1 className="mt-1 text-2xl font-bold capitalize sm:text-3xl">{view === "day" ? fmtDayLong(day) : `${fmtDayMonth(weekStart)} – ${fmtDayMonth(weekDays[weekDays.length - 1])}`}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {view === "day" ? `${dayCount} ta dars · darsni boshqa soatga sudrang` : `${weekVisible.length} ta dars · darsni boshqa kunga sudrang`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="icon" aria-label={view === "day" ? "Oldingi kun" : "Oldingi hafta"} onClick={() => shift(-1)} className="h-10 w-10 border"><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="sm" onClick={() => setDay(today())} className="h-10 border">Bugun</Button>
              <Button variant="outline" size="icon" aria-label={view === "day" ? "Keyingi kun" : "Keyingi hafta"} onClick={() => shift(1)} className="h-10 w-10 border"><ChevronRight className="h-4 w-4" /></Button>
              <Tabs value={view} onValueChange={(v) => setView(v as View)}>
                <TabsList className="h-10">
                  <TabsTrigger value="day" className="px-4 data-[state=active]:text-[#4A1D7A] dark:data-[state=active]:text-[#C9B3E8]">Kun</TabsTrigger>
                  <TabsTrigger value="week" className="px-4 data-[state=active]:text-[#4A1D7A] dark:data-[state=active]:text-[#C9B3E8]">Hafta</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </header>

          <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_320px]">
            {/* Left: calendar + filters */}
            <aside className="flex flex-col gap-4">
              <Card>
                <CardContent className="flex justify-center p-2">
                  <Calendar
                    mode="single"
                    locale={uz}
                    weekStartsOn={1}
                    selected={day}
                    month={day}
                    onMonthChange={(m) => setDay(m)}
                    onSelect={(d) => d && openDay(d)}
                    modifiers={{ conflict: conflictDays }}
                    modifiersClassNames={{ conflict: "relative after:absolute after:bottom-1 after:left-1/2 after:h-1 after:w-1 after:-translate-x-1/2 after:rounded-full after:bg-[#B42318]" }}
                    classNames={{
                      day_selected: "bg-[#4A1D7A] text-white hover:bg-[#4A1D7A] hover:text-white focus:bg-[#4A1D7A] focus:text-white",
                      day_today: cn(brand.goldPill, "font-bold"),
                    }}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold">Filtrlar</h2>
                    {activeFilters > 0 && <Button variant="link" size="sm" className={cn("h-8 px-1", brand.text)} onClick={() => setFilters(NO_FILTERS)}>Tozalash ({activeFilters})</Button>}
                  </div>
                  <div role="group" aria-label="Filial" className="flex flex-wrap gap-1.5">
                    {["all", ...branches].map((b) => (
                      <Button key={b} type="button" variant="outline" size="sm" aria-pressed={filters.branch === b} onClick={() => setFilter("branch", b)}
                        className={cn("h-9 rounded-full border px-3", filters.branch === b && brand.activeChip)}>
                        {b === "all" ? "Barchasi" : b}
                      </Button>
                    ))}
                  </div>
                  <FilterSelect label="Ustoz" value={filters.teacher} onChange={(v) => setFilter("teacher", v)} options={teachers.map((t) => ({ value: t.id, label: t.name }))} />
                  <FilterSelect label="Guruh" value={filters.group} onChange={(v) => setFilter("group", v)} options={groupOptions.map((g) => ({ value: g.group.en, label: g.group.ua }))} />
                  <FilterSelect label="Xona" value={filters.room} onChange={(v) => setFilter("room", v)} options={rooms.map((r) => ({ value: r, label: r }))} />
                </CardContent>
              </Card>
            </aside>

            {/* Center: board */}
            <main className="min-w-0">
              {isLoading ? <TimetableLoading /> : view === "day" ? (
                <DayAgenda
                  {...boardProps}
                  day={day}
                  currentHour={sameDay(day, now) ? now.getHours() : null}
                  previewAt={(hour) => preview({ day, hour })}
                  onDropAt={(hour) => drop({ day, hour })}
                />
              ) : (
                <WeekBoard
                  {...boardProps}
                  days={weekDays}
                  today={now}
                  previewOn={(d) => preview({ day: d })}
                  onDropOn={(d) => drop({ day: d })}
                  onOpenDay={openDay}
                />
              )}
            </main>

            {/* Right: inspector (sheet on phones) */}
            {isMobile ? (
              <Sheet open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
                <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
                  <SheetHeader><SheetTitle className="sr-only">Dars inspektori</SheetTitle></SheetHeader>
                  {inspector}
                </SheetContent>
              </Sheet>
            ) : (
              <Card className="lg:col-span-2 xl:col-span-1 xl:sticky xl:top-4"><CardContent className="p-5">{inspector}</CardContent></Card>
            )}
          </div>
        </div>

        {editedIds.size > 0 && (
          <div role="status" className="sticky bottom-4 z-20 mx-auto mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#1F1F1F] py-2 pl-5 pr-2 text-sm text-white shadow-2xl">
            <span><b className="text-[#E3B341]">{editedIds.size}</b> ta o'zgarish saqlanmagan</span>
            <Button size="sm" variant="ghost" onClick={() => setPending({})} disabled={saveMutation.isPending} className="h-9 border border-white/30 text-white hover:bg-white/10 hover:text-white">
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />Bekor qilish
            </Button>
            <Button size="sm" onClick={() => saveMutation.mutate(Object.values(pending))} disabled={saveMutation.isPending} className="h-9 bg-[#E3B341] font-bold text-[#1F1F1F] shadow-none hover:bg-[#D4A52F] hover:shadow-none">
              {saveMutation.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Saqlash
            </Button>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground">
      {label}
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-10 text-sm font-normal text-foreground"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Barchasi</SelectItem>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
  );
}

type InspectorProps = {
  lesson: TimetableLesson | null;
  branch: string;
  conflicts: LessonConflict[];
  edited: boolean;
  suggestions: ReturnType<typeof suggestSlots>;
  onApply: (moved: TimetableLesson) => void;
  onRevert: () => void;
  onClose: () => void;
  stats: { lessons: number; hours: number; conflicts: number };
};

function Inspector({ lesson, branch, conflicts, edited, suggestions, onApply, onRevert, onClose, stats }: InspectorProps) {
  if (!lesson) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-base font-bold">Inspektor</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">Darsni tanlang — to'qnashuv sababi va bo'sh vaqtlar shu yerda chiqadi. Yuqoridagi qizil chiziqdan to'qnashuvlarni birma-bir ko'rib chiqing.</p>
        <div className="grid grid-cols-3 gap-2">
          <Stat value={stats.lessons} label="dars" />
          <Stat value={stats.hours} label="soat" />
          <Stat value={stats.conflicts} label="to'qnashuv" danger={stats.conflicts > 0} />
        </div>
      </div>
    );
  }
  // One entry per clashing lesson, listing every reason.
  const reasons = Array.from(conflicts.reduce((map, c) => map.set(c.other.lesson_id, [...(map.get(c.other.lesson_id) ?? []), c]), new Map<string, LessonConflict[]>()).values());
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap gap-1.5">
          <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", reasons.length ? brand.dangerSolid : brand.okSolid)}>{reasons.length ? "To'qnashuv" : "Muammo yo'q"}</span>
          {edited && <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", brand.goldPill)}>Saqlanmagan</span>}
        </div>
        <h2 className="mt-1.5 text-xl font-bold">{lesson.subject}</h2>
        <p className="text-sm capitalize text-muted-foreground">{fmtDayLong(startOf(lesson))} · {fmtRange(lesson)}</p>
        {lesson.topic && <p className="text-sm text-muted-foreground">Mavzu: {lesson.topic}</p>}
      </div>
      <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        <Row term="Ustoz">{teacherName(lesson)}</Row>
        <Row term="Guruh">{lesson.group.ua}</Row>
        <Row term="Xona">{lesson.classroom}</Row>
        <Row term="Filial">{branch}</Row>
      </dl>
      {reasons.map((list) => (
        <div key={list[0].other.lesson_id} className={cn("rounded-lg border px-3 py-2.5 text-sm", brand.dangerSoft)}>
          <div className={cn("font-bold", brand.danger)}>{uniqueKinds(list).map((k) => CONFLICT_LABEL[k]).join(" · ")}</div>
          <div className="mt-0.5 text-muted-foreground">{list[0].other.subject} — {teacherName(list[0].other)}, {list[0].other.classroom}, {fmtRange(list[0].other)}</div>
        </div>
      ))}
      <div>
        <h3 className="mb-2 text-sm font-bold">Bo'sh vaqtlar <span className="font-normal text-muted-foreground">(bir bosishda ko'chirish)</span></h3>
        {suggestions.length ? (
          <div className="flex flex-col gap-1.5">
            {suggestions.map((s) => (
              <button key={s.key} type="button" onClick={() => onApply(s.lesson)}
                className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left transition-colors hover:border-[#4A1D7A] hover:bg-[#F8F5FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A1D7A] dark:hover:bg-[#2A1840]">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold capitalize">{s.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{s.note}</span>
                </span>
                <span className={cn("shrink-0 text-xs font-bold", brand.text)}>Ko'chirish</span>
              </button>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">Bu hafta uchun bo'sh vaqt topilmadi.</p>}
      </div>
      <div className="flex gap-2">
        {edited && <Button variant="outline" className="h-10 flex-1 border" onClick={onRevert}><RotateCcw className="mr-1.5 h-4 w-4" />Qaytarish</Button>}
        <Button variant="outline" className="h-10 flex-1 border" onClick={onClose}>Yopish</Button>
      </div>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return <><dt className="text-muted-foreground">{term}</dt><dd className="min-w-0 truncate font-semibold">{children}</dd></>;
}

function Stat({ value, label, danger }: { value: number; label: string; danger?: boolean }) {
  return (
    <div className={cn("rounded-lg p-2.5", danger ? brand.dangerSoft : "bg-muted")}>
      <div className={cn("text-xl font-bold", danger && brand.danger)}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
