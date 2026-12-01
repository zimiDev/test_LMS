/**
 * Xonalar — pick a room, see its week on the same time grid as the timetable (same API, same data),
 * with free periods listed per day. Hover a free period to add a lesson there (room, date and time prefilled);
 * drag a lesson to move it. Conflicts are checked by the server.
 */
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { LessonRow, Room } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Field, FilterSelect, Modal, Page, PageHeader, Panel, Skeleton, WEEKDAYS, shiftIso, todayIso, useUrlState } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { uzDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBranches, useCourses, useRooms } from "@/features/shared/refs";
import { LessonDialog } from "@/features/timetable/LessonDialog";
import { COURSE_TONES, clashIndex, toMin, toTime } from "@/features/timetable/schedule";
import { TimeGrid } from "@/features/timetable/TimeGrid";

const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00`); return shiftIso(iso, -((d.getDay() + 6) % 7)); };

/** Free windows of at least `min` minutes inside working hours. */
function freeWindows(lessons: LessonRow[], date: string, open: string, close: string, min = 60) {
  const busy = lessons.filter((l) => l.date === date && l.status !== "cancelled").map((l) => [toMin(l.start), toMin(l.end)]).sort((a, b) => a[0] - b[0]);
  const out: [string, string][] = [];
  let cursor = toMin(open);
  const nowMin = date === todayIso() ? new Date().getHours() * 60 + new Date().getMinutes() : 0;
  cursor = Math.max(cursor, Math.ceil(nowMin / 30) * 30);
  for (const [s, e] of busy) { if (s - cursor >= min) out.push([toTime(cursor), toTime(s)]); cursor = Math.max(cursor, e); }
  if (toMin(close) - cursor >= min) out.push([toTime(cursor), close]);
  return out;
}

export default function RoomsPage() {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const [state, setState] = useUrlState({ id: "", branch: "", week: mondayOf(todayIso()) });
  const rooms = useRooms();
  const { data: branches = [] } = useBranches();
  const { data: courses = [] } = useCourses();
  const monday = state.week;
  const dates = Array.from({ length: 6 }, (_, i) => shiftIso(monday, i));
  const query = { from: monday, to: shiftIso(monday, 6), branchId: state.branch };
  const lessons = useApi(["lessons", query], () => api.lessons.list(query));
  const [edit, setEdit] = useState<Room | null | undefined>(undefined);
  const [newLesson, setNewLesson] = useState<{ date: string; start: string } | null>(null);
  const list = (rooms.data ?? []).filter((r) => (!state.branch || r.branchId === state.branch) && r.active);
  const selected = list.find((r) => r.id === state.id) ?? list.find((r) => !r.online) ?? null;
  useEffect(() => { if (selected && !state.id) setState({ id: selected.id }); }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = lessons.data ?? [];
  const mine = all.filter((l) => l.roomId === selected?.id);
  const online = useMemo(() => new Set((rooms.data ?? []).filter((r) => r.online).map((r) => r.id)), [rooms.data]);
  const index = useMemo(() => clashIndex(all, online), [all, online]);
  const order = useMemo(() => [...courses].sort((a, b) => a.id.localeCompare(b.id)).map((c) => c.id), [courses]);
  const toneOf = (l: LessonRow) => COURSE_TONES[Math.max(0, order.indexOf(l.courseId)) % COURSE_TONES.length];
  const branch = branches.find((b) => b.id === selected?.branchId);
  const now = new Date().toTimeString().slice(0, 5);
  const busyNow = (roomId: string) => all.find((l) => l.roomId === roomId && l.date === todayIso() && l.status !== "cancelled" && l.start <= now && now < l.end);
  const hoursUsed = (roomId: string) => all.filter((l) => l.roomId === roomId && l.status !== "cancelled").reduce((t, l) => t + (toMin(l.end) - toMin(l.start)) / 60, 0);
  const move = useApiMutation((v: { l: LessonRow; to: { date: string; start: string; end: string } }) => api.lessons.update(v.l.id, v.to), { invalidate: ["lessons"], success: (_r, v) => `Dars ko'chirildi: ${uzDate.weekdayFirst(v.to.date)}, ${v.to.start}` });
  const editable = can("lessons.write");

  return (
    <Page>
      <PageHeader title="Xonalar" subtitle="Xonani tanlang — haftalik bandligi va bo'sh vaqtlari. Bo'sh joyga sichqonchani olib boring — shu xonaga dars qo'shiladi."
        actions={can("rooms.write") && <Button variant="outline" onClick={() => setEdit(null)}><Plus />Yangi xona</Button>} />
      <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Panel title="Xonalar" actions={!session?.user.branchId ? <FilterSelect label="Filial" className="h-8 min-w-[120px]" value={state.branch} onChange={(v) => setState({ branch: v, id: "" })} allLabel="Hammasi" options={branches.map((b) => ({ value: b.id, label: b.name }))} /> : undefined}>
          {rooms.isLoading ? <div className="p-4"><Skeleton /></div> : (
            <ul className="divide-y text-[13px]" role="listbox" aria-label="Xonani tanlang">
              {list.map((r) => { const busy = busyNow(r.id); return (
                <li key={r.id}>
                  <button type="button" role="option" aria-selected={selected?.id === r.id} onClick={() => setState({ id: r.id })} className={cn("flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-muted", selected?.id === r.id && "bg-accent shadow-[inset_3px_0_0_hsl(var(--primary))]")}>
                    <span className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="block truncate text-xs text-muted-foreground">{r.capacity} o'rin · {r.online ? "onlayn" : `${Math.round(hoursUsed(r.id))} soat band`}</span></span>
                    {!r.online && (busy ? <Badge variant="warning">Band {busy.end} gacha</Badge> : <Badge variant="success">Hozir bo'sh</Badge>)}
                  </button>
                </li>
              ); })}
            </ul>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          {selected && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-lg">{selected.name} <span className="text-[13px] font-normal text-muted-foreground">· {uzDate.range(dates[0], dates[5])} · {selected.equipment}</span></h2>
                <Button variant="outline" size="sm" disabled={monday === mondayOf(todayIso())} onClick={() => setState({ week: mondayOf(todayIso()) })}>Shu hafta</Button>
                <Button variant="ghost" size="icon" aria-label="Oldingi hafta" onClick={() => setState({ week: shiftIso(monday, -7) })}><ChevronLeft /></Button>
                <Button variant="ghost" size="icon" aria-label="Keyingi hafta" onClick={() => setState({ week: shiftIso(monday, 7) })}><ChevronRight /></Button>
                {can("rooms.write") && <Button variant="ghost" size="sm" onClick={() => setEdit(selected)}>Xonani tahrirlash</Button>}
              </div>
              {lessons.isLoading ? <Skeleton className="h-64" /> : (
                <TimeGrid dates={dates} lessons={mine} all={all} clashIndex={index} toneOf={toneOf} selectedId={null} compact={false} onlineRooms={online}
                  hoursRange={branch ? [Math.floor(toMin(branch.workingHours.start) / 60), Math.ceil(toMin(branch.workingHours.end) / 60)] : undefined}
                  onSelect={(l) => navigate(`/timetable?date=${l.date}&lesson=${l.id}&room=${l.roomId}`)}
                  onOpenDay={(d) => navigate(`/timetable?view=day&date=${d}&room=${selected.id}`)}
                  onMove={editable ? (l, to) => move.mutate({ l, to }) : undefined}
                  onCreateAt={editable ? (date, start) => setNewLesson({ date, start }) : undefined} />
              )}
              {branch && !selected.online && (
                <Panel title="Bo'sh vaqtlar (kamida 1 soat)">
                  <div className="grid gap-x-4 gap-y-2 p-3 text-[13px] sm:grid-cols-2 xl:grid-cols-3">
                    {dates.filter((d) => d >= todayIso() && branch.workingHours.days.includes(((new Date(`${d}T00:00:00`).getDay() + 6) % 7) + 1)).map((d) => {
                      const free = freeWindows(mine, d, branch.workingHours.start, branch.workingHours.end);
                      return (
                        <div key={d}><b>{WEEKDAYS[(new Date(`${d}T00:00:00`).getDay() + 6) % 7]}, {uzDate.dayMonth(d)}</b>
                          <div className="mt-1 flex flex-wrap gap-1">{free.length ? free.map(([s, e]) => editable
                            ? <button key={s} type="button" onClick={() => setNewLesson({ date: d, start: s })} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success hover:ring-1 hover:ring-success" aria-label={`${uzDate.dayLong(d)} ${s}–${e} bo'sh — dars qo'shish`}>{s}–{e}</button>
                            : <span key={s} className="num rounded-sm bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{s}–{e}</span>) : <span className="text-xs text-muted-foreground">Bo'sh vaqt yo'q</span>}</div>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>
      <RoomForm room={edit} onClose={() => setEdit(undefined)} />
      {editable && <LessonDialog open={!!newLesson} onClose={() => setNewLesson(null)} defaults={newLesson ? { date: newLesson.date, start: newLesson.start, end: toTime(toMin(newLesson.start) + 90), roomId: selected?.id } : undefined} />}
    </Page>
  );
}

function RoomForm({ room, onClose }: { room: Room | null | undefined; onClose: () => void }) {
  const { session } = useAuth();
  const { data: branches = [] } = useBranches();
  const open = room !== undefined;
  const [f, setF] = useState({ name: "", capacity: 12, equipment: "", online: false, active: true, branchId: "" });
  useEffect(() => { if (open) setF(room ? { name: room.name, capacity: room.capacity, equipment: room.equipment, online: room.online, active: room.active, branchId: room.branchId } : { name: "", capacity: 12, equipment: "", online: false, active: true, branchId: session?.user.branchId ?? "" }); }, [open, room]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useApiMutation(() => (room ? api.rooms.update(room.id, f) : api.rooms.create(f)), { invalidate: ["rooms"], success: "Saqlandi", onSuccess: onClose });
  return (
    <Modal open={open} onClose={onClose} title={room ? room.name : "Yangi xona"} footer={<><Button variant="outline" onClick={onClose}>Bekor qilish</Button><Button disabled={!f.name || f.capacity < 1 || !f.branchId || save.isPending} onClick={() => save.mutate(undefined)}>Saqlash</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nomi" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Sig'im" required><Input type="number" min={1} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} /></Field>
        {!session?.user.branchId && !room && <Field label="Filial" required><FilterSelect label="Filial" className="w-full" value={f.branchId} onChange={(v) => setF({ ...f, branchId: v })} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>}
      </div>
      <Field label="Jihozlar"><Input value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} /></Field>
      <label className="flex items-center gap-3 text-[13px] font-semibold"><Switch checked={f.online} onCheckedChange={(v) => setF({ ...f, online: v })} />Onlayn xona (to'qnashuv tekshirilmaydi)</label>
      <label className="flex items-center gap-3 text-[13px] font-semibold"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />Faol</label>
    </Modal>
  );
}
