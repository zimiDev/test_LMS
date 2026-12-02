/**
 * Add to the timetable in one compact form:
 *  - "Haftalik jadval" (default): group, weekdays, start, end, room. The group's own teacher teaches.
 *    No dates — it applies from tomorrow and regenerates the group's future lessons.
 *  - "Bir martalik dars": the same plus a date (extra or make-up lesson).
 * Editing an existing lesson changes that one lesson. Conflicts (room, teacher, group) are listed in the form.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { Conflict, LessonRow } from "@/api/contracts";
import { api, type GroupInput } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, Field, FilterSelect, Modal, Segmented, Spinner, WEEKDAYS, todayIso, useDebounced } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { uzDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useGroups, useRooms, useTeachers } from "@/features/shared/refs";

const KIND = { teacher: "Ustoz band", room: "Xona band", group: "Guruh band" };
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekdayOf = (iso: string) => ((new Date(`${iso}T00:00:00`).getDay() + 6) % 7) + 1;

/** Conflicts found by the server, each with the lesson it collides with. */
export function ConflictList({ conflicts, loading }: { conflicts: Conflict[] | undefined; loading?: boolean }) {
  if (loading || !conflicts) return null;
  if (!conflicts.length) return <p className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-[13px] font-semibold text-success"><CheckCircle2 className="h-4 w-4" />Xona, ustoz va guruh bo'sh</p>;
  return (
    <div role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">
      <p className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" />Jadval to'qnashuvi</p>
      <ul className="mt-1 space-y-1">{conflicts.slice(0, 5).map((c) => (
        <li key={c.kind + c.lessonId}><b>{KIND[c.kind]}:</b> <span className="text-foreground">{c.date ? `${uzDate.weekdayFirst(c.date)}, ` : ""}{c.label}</span></li>
      ))}</ul>
    </div>
  );
}

export function DayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dars kunlari">
      {WEEKDAYS.map((w, i) => { const on = value.includes(i + 1); return (
        <button key={w} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== i + 1) : [...value, i + 1].sort())}
          className={cn("h-10 w-11 rounded-md border border-input text-[13px] font-semibold pointer-coarse:h-11", on && "border-primary bg-primary text-primary-foreground")}>{w}</button>
      ); })}
    </div>
  );
}

type Mode = "weekly" | "once";
type Draft = { groupId: string; days: number[]; date: string; start: string; end: string; roomId: string; teacherId: string; topic: string };

export function LessonDialog({ open, onClose, lesson, defaults }: { open: boolean; onClose: () => void; lesson?: LessonRow | null; defaults?: Partial<Omit<Draft, "days">> }) {
  const { data: groups = [] } = useGroups();
  const { data: rooms = [] } = useRooms();
  const { data: teachers = [] } = useTeachers();
  const blank: Draft = { groupId: "", days: [], date: todayIso(), start: "14:00", end: "15:30", roomId: "", teacherId: "", topic: "" };
  const [mode, setMode] = useState<Mode>("weekly");
  const [d, setD] = useState<Draft>(blank);
  const [cancelOpen, setCancelOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMode("weekly");
    setD(lesson ? { ...blank, groupId: lesson.groupId, date: lesson.date, start: lesson.start, end: lesson.end, roomId: lesson.roomId, teacherId: lesson.teacherId, topic: lesson.topic }
      : { ...blank, ...defaults, days: defaults?.date ? [weekdayOf(defaults.date)] : [] });
    if (!lesson && defaults?.groupId) set({ groupId: defaults.groupId });
  }, [open, lesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const group = groups.find((g) => g.id === d.groupId);
  const set = (p: Partial<Draft>) => setD((x) => {
    const next = { ...x, ...p };
    if (p.groupId) {
      const g = groups.find((y) => y.id === p.groupId);
      // Start from the group's current pattern; a slot picked on the grid keeps its time.
      if (g) Object.assign(next, { roomId: defaults?.roomId || g.roomId, teacherId: g.teacherId, start: defaults?.start ?? g.startTime, end: defaults?.start ? (defaults.end ?? toTime(toMin(defaults.start) + g.durationMinutes)) : toTime(toMin(g.startTime) + g.durationMinutes), days: x.days.length ? x.days : g.days });
    }
    return next;
  });
  const weekly = !lesson && mode === "weekly";
  const probe = useDebounced({ d, weekly }, 250);
  const timesOk = d.start < d.end;
  const ready = !!probe.d.groupId && probe.d.start < probe.d.end && !!probe.d.roomId && (probe.weekly ? probe.d.days.length > 0 : !!probe.d.date);
  const g = groups.find((x) => x.id === probe.d.groupId);
  const check = useApi(["lessons", "check", lesson?.id, probe], () => (probe.weekly
    ? api.groups.checkSchedule({ teacherId: g?.teacherId ?? "", roomId: probe.d.roomId, days: probe.d.days, startTime: probe.d.start, durationMinutes: toMin(probe.d.end) - toMin(probe.d.start), excludeGroupId: probe.d.groupId } as GroupInput & { excludeGroupId: string })
    : api.lessons.check({ groupId: probe.d.groupId, date: probe.d.date, start: probe.d.start, end: probe.d.end, roomId: probe.d.roomId, teacherId: probe.d.teacherId, lessonId: lesson?.id })), { enabled: open && ready, staleTime: 0 });
  const save = useApiMutation((): Promise<unknown> => (lesson ? api.lessons.update(lesson.id, { date: d.date, start: d.start, end: d.end, roomId: d.roomId, teacherId: d.teacherId, topic: d.topic })
    : weekly ? api.groups.setSchedule(d.groupId, { days: d.days, startTime: d.start, endTime: d.end, roomId: d.roomId })
    : api.lessons.create({ groupId: d.groupId, date: d.date, start: d.start, end: d.end, roomId: d.roomId, teacherId: d.teacherId, topic: d.topic })),
    { invalidate: ["lessons", "groups"], success: (r) => (lesson ? "Dars yangilandi" : weekly ? `Haftalik jadval saqlandi: ${(r as { lessonsCreated: number }).lessonsCreated} ta dars` : "Dars qo'shildi"), onSuccess: onClose });
  const cancel = useApiMutation((reason: string) => api.lessons.cancel(lesson!.id, reason), { invalidate: ["lessons"], success: "Dars bekor qilindi", onSuccess: () => { setCancelOpen(false); onClose(); } });
  const restore = useApiMutation(() => api.lessons.restore(lesson!.id), { invalidate: ["lessons"], success: "Dars tiklandi", onSuccess: onClose });
  const branchRooms = rooms.filter((r) => r.active && (!group || r.branchId === group.branchId));
  const branchTeachers = teachers.filter((t) => !group || t.branchId === group.branchId);
  const blocked = !!check.data?.length;
  const canSave = !!d.groupId && timesOk && !!d.roomId && (weekly ? d.days.length > 0 : !!d.date) && !blocked && lesson?.status !== "cancelled";

  return (
    <>
      <Modal open={open && !cancelOpen} onClose={onClose} title={lesson ? "Darsni tahrirlash" : weekly ? "Haftalik jadval" : "Bir martalik dars"}
        description={lesson ? `${lesson.groupName} · ${lesson.courseName}` : weekly ? "Har hafta takrorlanadi. Ertadan boshlab guruhning kelgusi darslari shu jadval bo'yicha yaratiladi." : "Qo'shimcha yoki o'rniga o'tiladigan bitta dars"}
        footer={<>
          {lesson && lesson.status !== "cancelled" && <Button variant="ghost" className="mr-auto text-destructive" onClick={() => setCancelOpen(true)}>Darsni bekor qilish</Button>}
          {lesson?.status === "cancelled" && <Button variant="outline" className="mr-auto" onClick={() => restore.mutate(undefined)} disabled={restore.isPending}>Qayta tiklash</Button>}
          <Button variant="outline" onClick={onClose}>Yopish</Button>
          <Button disabled={!canSave || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}Saqlash</Button>
        </>}>
        {!lesson && <Segmented<Mode> label="Dars turi" value={mode} onChange={setMode} options={[{ value: "weekly", label: "Haftalik jadval" }, { value: "once", label: "Bir martalik dars" }]} />}
        {lesson?.status === "cancelled" && <p className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">Bekor qilingan: {lesson.cancelReason}</p>}
        {!lesson && <Field label="Guruh" required><FilterSelect label="Guruh" className="w-full" value={d.groupId} onChange={(v) => set({ groupId: v })} options={groups.map((x) => ({ value: x.id, label: `${x.name} · ${x.courseName}` }))} /></Field>}
        {weekly && <Field label="Hafta kunlari" required group><DayPicker value={d.days} onChange={(days) => set({ days })} /></Field>}
        <div className={cn("grid gap-3", weekly ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
          {!weekly && <Field label="Sana" required className="col-span-2 sm:col-span-1"><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>}
          <Field label="Boshlanish" required><Input type="time" value={d.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Tugash" required error={!timesOk ? "Boshlanishdan keyin bo'lsin" : null}><Input type="time" value={d.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
        <Field label="Xona" required><FilterSelect label="Xona" className="w-full" value={d.roomId} onChange={(v) => set({ roomId: v })} options={branchRooms.map((r) => ({ value: r.id, label: `${r.name} (${r.capacity} o'rin)` }))} /></Field>
        {weekly ? (group && <p className="text-[13px] text-muted-foreground">Ustoz: <b className="text-foreground">{group.teacherName}</b> (guruh ustozi)</p>) : (
          <Field label="Ustoz"><FilterSelect label="Ustoz" className="w-full" value={d.teacherId} onChange={(v) => set({ teacherId: v })} options={branchTeachers.map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName}` }))} /></Field>
        )}
        {ready && <ConflictList conflicts={check.data} loading={check.isFetching && !check.data} />}
      </Modal>
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title="Darsni bekor qilish" description={lesson ? `${lesson.groupName}, ${uzDate.weekdayFirst(lesson.date)} ${lesson.start}` : undefined}
        confirmLabel="Bekor qilish" destructive reason={{ label: "Sabab", placeholder: "Masalan: ustoz kasal, bayram kuni" }} pending={cancel.isPending} onConfirm={(r) => cancel.mutate(r)} />
    </>
  );
}
