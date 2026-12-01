/** Create, edit/reschedule and cancel a single lesson, with a live conflict check. */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { Conflict, LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, Field, FilterSelect, Modal, Spinner, todayIso, useDebounced } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGroups, useRooms, useTeachers } from "@/features/shared/refs";

const KIND = { teacher: "Ustoz band", room: "Xona band", group: "Guruh band" };

export function ConflictList({ conflicts, loading }: { conflicts: Conflict[] | undefined; loading?: boolean }) {
  if (loading || !conflicts) return null;
  if (!conflicts.length) return <p className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-[13px] font-semibold text-success"><CheckCircle2 className="h-4 w-4" />Ustoz, xona va guruh bo'sh</p>;
  return (
    <div role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">
      <p className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" />Jadval to'qnashuvi</p>
      <ul className="mt-1 list-disc pl-6">{conflicts.slice(0, 4).map((c) => <li key={c.kind + c.lessonId}><b>{KIND[c.kind]}:</b> {c.label}</li>)}</ul>
    </div>
  );
}

type Draft = { groupId: string; date: string; start: string; end: string; roomId: string; teacherId: string; topic: string };

export function LessonDialog({ open, onClose, lesson, defaults }: { open: boolean; onClose: () => void; lesson?: LessonRow | null; defaults?: Partial<Draft> }) {
  const { data: groups = [] } = useGroups();
  const { data: rooms = [] } = useRooms();
  const { data: teachers = [] } = useTeachers();
  const blank: Draft = { groupId: "", date: todayIso(), start: "14:00", end: "15:30", roomId: "", teacherId: "", topic: "" };
  const [d, setD] = useState<Draft>(blank);
  const [cancelOpen, setCancelOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    setD(lesson ? { groupId: lesson.groupId, date: lesson.date, start: lesson.start, end: lesson.end, roomId: lesson.roomId, teacherId: lesson.teacherId, topic: lesson.topic } : { ...blank, ...defaults });
  }, [open, lesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const group = groups.find((g) => g.id === d.groupId);
  const set = (p: Partial<Draft>) => setD((x) => {
    const next = { ...x, ...p };
    if (p.groupId) { const g = groups.find((y) => y.id === p.groupId); if (g) { next.roomId = g.roomId; next.teacherId = g.teacherId; next.start = g.startTime; const [h, m] = g.startTime.split(":").map(Number); const t = h * 60 + m + g.durationMinutes; next.end = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; } }
    return next;
  });
  const probe = useDebounced(d, 250);
  const valid = !!probe.groupId && !!probe.date && probe.start < probe.end;
  const check = useApi(["lessons", "check", lesson?.id, probe], () => api.lessons.check({ ...probe, lessonId: lesson?.id }), { enabled: open && valid, staleTime: 0 });
  const save = useApiMutation(() => (lesson ? api.lessons.update(lesson.id, { date: d.date, start: d.start, end: d.end, roomId: d.roomId, teacherId: d.teacherId, topic: d.topic }) : api.lessons.create(d)),
    { invalidate: ["lessons", "groups"], success: lesson ? "Dars yangilandi" : "Dars qo'shildi", onSuccess: onClose });
  const cancel = useApiMutation((reason: string) => api.lessons.cancel(lesson!.id, reason), { invalidate: ["lessons"], success: "Dars bekor qilindi", onSuccess: () => { setCancelOpen(false); onClose(); } });
  const restore = useApiMutation(() => api.lessons.restore(lesson!.id), { invalidate: ["lessons"], success: "Dars tiklandi", onSuccess: onClose });
  const branchRooms = rooms.filter((r) => !group || r.branchId === group.branchId);
  const branchTeachers = teachers.filter((t) => !group || t.branchId === group.branchId);

  return (
    <>
      <Modal open={open && !cancelOpen} onClose={onClose} title={lesson ? "Darsni tahrirlash" : "Yangi dars"} description={lesson ? `${lesson.groupName} · ${lesson.courseName}` : "Qo'shimcha yoki o'rniga o'tiladigan dars"}
        footer={<>
          {lesson && lesson.status !== "cancelled" && <Button variant="ghost" className="mr-auto text-destructive" onClick={() => setCancelOpen(true)}>Darsni bekor qilish</Button>}
          {lesson?.status === "cancelled" && <Button variant="outline" className="mr-auto" onClick={() => restore.mutate(undefined)} disabled={restore.isPending}>Qayta tiklash</Button>}
          <Button variant="outline" onClick={onClose}>Yopish</Button>
          <Button disabled={!valid || save.isPending || !!check.data?.length || lesson?.status === "cancelled"} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}Saqlash</Button>
        </>}>
        {lesson?.status === "cancelled" && <p className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">Bekor qilingan: {lesson.cancelReason}</p>}
        {!lesson && <Field label="Guruh" required><FilterSelect label="Guruh" className="w-full" value={d.groupId} onChange={(v) => set({ groupId: v })} options={groups.map((g) => ({ value: g.id, label: `${g.name} · ${g.courseName}` }))} /></Field>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Sana" required><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Boshlanish" required><Input type="time" value={d.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="Tugash" required error={d.start >= d.end ? "Tugash vaqti boshlanishdan keyin bo'lsin" : null}><Input type="time" value={d.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Xona"><FilterSelect label="Xona" className="w-full" value={d.roomId} onChange={(v) => set({ roomId: v })} options={branchRooms.map((r) => ({ value: r.id, label: `${r.name} (${r.capacity})` }))} /></Field>
          <Field label="Ustoz"><FilterSelect label="Ustoz" className="w-full" value={d.teacherId} onChange={(v) => set({ teacherId: v })} options={branchTeachers.map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName}` }))} /></Field>
        </div>
        <Field label="Mavzu"><Input value={d.topic} onChange={(e) => set({ topic: e.target.value })} /></Field>
        {valid && <ConflictList conflicts={check.data} loading={check.isFetching && !check.data} />}
      </Modal>
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title="Darsni bekor qilish" description={lesson ? `${lesson.groupName}, ${lesson.date} ${lesson.start}` : undefined}
        confirmLabel="Bekor qilish" destructive reason={{ label: "Sabab", placeholder: "Masalan: ustoz kasal, bayram kuni" }} pending={cancel.isPending} onConfirm={(r) => cancel.mutate(r)} />
    </>
  );
}
