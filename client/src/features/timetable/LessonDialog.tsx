/**
 * Add or edit timetable lessons in one compact form.
 *  - Add → "Har hafta" (weekly recurring: weekday(s), start, end, group, teacher, room; from the next occurrence, 12 weeks)
 *          or "Bir martalik" (the same with a required calendar date).
 *  - Edit → date, time, teacher, room; a lesson of a weekly series asks "Faqat shu dars" / "Shu va keyingi haftalar".
 *    Earlier lessons and lessons with attendance are never changed.
 * Before saving, the server checks the whole plan and the form shows what is booked plus free rooms/teachers to switch to.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { Conflict, EditScope, LessonRow, PlanCheck } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, Field, FilterSelect, Modal, Segmented, Spinner, WEEKDAYS, todayIso, useDebounced } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { uzDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBranches, useGroups, useRooms, useTeachers } from "@/features/shared/refs";
import { openWeekdays } from "./schedule";

import { tl, tlx, tmap } from "@/lib/i18n";
const KIND = tmap({ teacher: "Ustoz band", room: "Xona band", group: "Guruhning boshqa darsi bor" }, ["teacher","room","group"]);
const TIME_OK = /^\d{2}:\d{2}$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const weekdayOf = (iso: string) => ((new Date(`${iso}T00:00:00`).getDay() + 6) % 7) + 1;

/** Conflicts listed one by one (with date and the other lesson). Kept for the group form. */
export function ConflictList({ conflicts, loading }: { conflicts: Conflict[] | undefined; loading?: boolean }) {
  return <ConflictBox plan={conflicts ? { conflicts, lessons: 1, freeRooms: [], freeTeachers: [] } : undefined} loading={loading} />;
}

/** What is booked and what to do about it: switch to a free room or teacher, or change the time. */
export function ConflictBox({ plan, loading, onRoom, onTeacher }: { plan: PlanCheck | undefined; loading?: boolean; onRoom?: (id: string) => void; onTeacher?: (id: string) => void }) {
  if (loading || !plan) return null;
  if (!plan.conflicts.length) {
    return <p role="status" className="flex items-center gap-2 rounded-md bg-success-soft px-3 py-2 text-[13px] font-semibold text-success"><CheckCircle2 className="h-4 w-4" />{tl("Xona, ustoz va guruh bo'sh")}{plan.lessons > 1 ? tl(" · {0} ta dars", plan.lessons) : ""}</p>;
  }
  const kinds = new Set(plan.conflicts.map((c) => c.kind));
  const dates = new Set(plan.conflicts.map((c) => c.date)).size;
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-md bg-danger-soft px-3 py-2 text-[13px]">
      <p className="flex items-center gap-2 font-bold text-destructive"><AlertTriangle className="h-4 w-4 shrink-0" />{tl("Jadval to'qnashuvi")}{plan.lessons > 1 ? tl(" · {0} ta darsdan {1} kunida", plan.lessons, dates) : ""}</p>
      <ul className="space-y-1">{plan.conflicts.slice(0, 4).map((c) => (
        <li key={c.kind + c.lessonId}><b className="text-destructive">{KIND[c.kind]}:</b> <span>{uzDate.weekdayFirst(c.date)}, {c.label}</span></li>
      ))}{plan.conflicts.length > 4 && <li className="text-muted-foreground">{tlx("va yana {0} ta", plan.conflicts.length - 4)}</li>}</ul>
      {kinds.has("room") && onRoom && (
        plan.freeRooms.length ? <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{tl("Bo'sh xonaga o'tkazish:")}</span>{plan.freeRooms.slice(0, 5).map((r) => (
          <Button key={r.id} type="button" size="sm" variant="outline" className="h-8 bg-card" onClick={() => onRoom(r.id)}>{r.name} ({r.capacity})</Button>
        ))}</div> : <p>{tl("Bu vaqtda filialda bo'sh xona yo'q — vaqtni o'zgartiring.")}</p>
      )}
      {kinds.has("teacher") && onTeacher && (
        plan.freeTeachers.length ? <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{tl("Bo'sh ustoz:")}</span>{plan.freeTeachers.slice(0, 4).map((t) => (
          <Button key={t.id} type="button" size="sm" variant="outline" className="h-8 bg-card" onClick={() => onTeacher(t.id)}>{t.name}</Button>
        ))}</div> : <p>{tl("Bu vaqtda boshqa bo'sh ustoz yo'q — vaqtni o'zgartiring.")}</p>
      )}
      {kinds.has("group") && <p>{tl("Guruh bu vaqtda boshqa darsda — boshqa vaqt yoki kunni tanlang.")}</p>}
    </div>
  );
}

/** Weekday chips. `allowed` = the branch working days (openWeekdays); a closed day is disabled unless already chosen, so it can be removed. */
export function DayPicker({ value, onChange, label = tl("Hafta kunlari"), allowed }: { value: number[]; onChange: (days: number[]) => void; label?: string; allowed?: number[] }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {WEEKDAYS.map((w, i) => { const on = value.includes(i + 1); const closed = !!allowed && !allowed.includes(i + 1); return (
        <button key={w} type="button" aria-pressed={on} disabled={closed && !on} title={closed ? tl("Filial bu kuni ishlamaydi") : undefined}
          aria-label={closed ? tl("{0} — filial ishlamaydi", uzDate.weekdayName(i + 1)) : uzDate.weekdayName(i + 1)} onClick={() => onChange(on ? value.filter((x) => x !== i + 1) : [...value, i + 1].sort())}
          className={cn("h-10 w-11 rounded-md border border-input text-[13px] font-semibold pointer-coarse:h-11 disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through", on && "border-primary bg-primary text-primary-foreground", closed && on && "border-destructive bg-destructive")}>{w}</button>
      ); })}
    </div>
  );
}

/** "Faqat shu dars" / "Shu va keyingi haftalar" for a lesson of a weekly series. */
export function ScopeChoice({ value, onChange }: { value: EditScope; onChange: (v: EditScope) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-[13px] font-semibold">{tl("Bu dars har hafta takrorlanadi. Nimani o'zgartiramiz?")}</legend>
      {([["one", "Faqat shu dars", "Boshqa haftalar o'zgarmaydi"], ["following", "Shu va keyingi haftalar", "Oldingi darslar va ularning davomati saqlanadi"]] as const).map(([v, label, hint]) => (
        <label key={v} className={cn("flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2", value === v && "border-2 border-primary bg-accent")}>
          <input type="radio" name="scope" className="mt-1 accent-[hsl(var(--primary))]" checked={value === v} onChange={() => onChange(v)} />
          <span><b className="block text-[13px]">{label}</b><span className="text-xs text-muted-foreground">{hint}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

type Mode = "weekly" | "once";
type Draft = { groupId: string; days: number[]; date: string; start: string; end: string; roomId: string; teacherId: string };
export type LessonDefaults = Partial<Omit<Draft, "days">> & { weekday?: number };

export function LessonDialog({ open, onClose, lesson, defaults }: { open: boolean; onClose: () => void; lesson?: LessonRow | null; defaults?: LessonDefaults }) {
  const { data: groups = [] } = useGroups();
  const { data: rooms = [] } = useRooms();
  const { data: teachers = [] } = useTeachers();
  const blank: Draft = { groupId: "", days: [], date: todayIso(), start: "14:00", end: "15:30", roomId: "", teacherId: "" };
  const [mode, setMode] = useState<Mode>("weekly");
  const [scope, setScope] = useState<EditScope>("one");
  const [d, setD] = useState<Draft>(blank);
  const [cancelOpen, setCancelOpen] = useState(false);
  const applyGroup = (x: Draft, groupId: string): Draft => {
    const g = groups.find((y) => y.id === groupId);
    if (!g) return { ...x, groupId };
    // Start from the group's usual teacher, room and length; a slot picked on the calendar keeps its time.
    const start = defaults?.start ?? g.startTime;
    return { ...x, groupId, teacherId: g.teacherId, roomId: defaults?.roomId || g.roomId, start, end: defaults?.start ? (defaults.end ?? toTime(toMin(start) + g.durationMinutes)) : toTime(toMin(g.startTime) + g.durationMinutes) };
  };
  useEffect(() => {
    if (!open) return;
    setMode("weekly"); setScope("one");
    if (lesson) { setD({ ...blank, groupId: lesson.groupId, date: lesson.date, start: lesson.start, end: lesson.end, roomId: lesson.roomId, teacherId: lesson.teacherId }); return; }
    const weekday = defaults?.weekday ?? (defaults?.date ? weekdayOf(defaults.date) : undefined);
    const base: Draft = { ...blank, ...defaults, days: weekday ? [weekday] : [] };
    setD(defaults?.groupId ? applyGroup(base, defaults.groupId) : base);
  }, [open, lesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<Draft>) => setD((x) => {
    if (p.groupId && p.groupId !== x.groupId) return applyGroup({ ...x, ...p }, p.groupId);
    // Moving the start keeps the lesson length; the end can still be changed on its own.
    if (p.start && TIME_OK.test(p.start) && p.end === undefined && x.start < x.end) return { ...x, ...p, end: toTime(Math.min(23 * 60 + 59, toMin(p.start) + toMin(x.end) - toMin(x.start))) };
    return { ...x, ...p };
  });
  const group = groups.find((g) => g.id === d.groupId);
  const { data: branches = [] } = useBranches();
  const weekly = !lesson && mode === "weekly";
  const series = !!lesson?.seriesId;
  const probe = useDebounced({ d, weekly, scope }, 250);
  const timesOk = d.start < d.end;
  const ready = !!probe.d.groupId && probe.d.start < probe.d.end && !!probe.d.roomId && (probe.weekly ? probe.d.days.length > 0 : !!probe.d.date);
  const check = useApi(["lessons", "plan", lesson?.id, probe], () => api.lessons.plan(lesson
    ? { lessonId: lesson.id, date: probe.d.date, start: probe.d.start, end: probe.d.end, roomId: probe.d.roomId, teacherId: probe.d.teacherId, scope: probe.scope }
    : { groupId: probe.d.groupId, start: probe.d.start, end: probe.d.end, roomId: probe.d.roomId, teacherId: probe.d.teacherId, ...(probe.weekly ? { weekdays: probe.d.days } : { date: probe.d.date }) }),
  { enabled: open && ready, staleTime: 0 });
  const save = useApiMutation((): Promise<unknown> => (lesson ? api.lessons.update(lesson.id, { date: d.date, start: d.start, end: d.end, roomId: d.roomId, teacherId: d.teacherId, scope })
    : weekly ? api.lessons.createSeries({ groupId: d.groupId, weekdays: d.days, start: d.start, end: d.end, teacherId: d.teacherId, roomId: d.roomId })
    : api.lessons.create({ groupId: d.groupId, date: d.date, start: d.start, end: d.end, roomId: d.roomId, teacherId: d.teacherId, topic: "" })),
  { invalidate: ["lessons", "groups"], onSuccess: onClose,
    success: (r) => (lesson ? ((r as { changed: number }).changed > 1 ? tl("{0} ta dars yangilandi", (r as { changed: number }).changed) : tl("Dars yangilandi")) : weekly ? tl("Haftalik dars qo'shildi: {0} ta dars", (r as { lessonsCreated: number }).lessonsCreated) : tl("Dars qo'shildi")) });
  const cancel = useApiMutation((reason: string) => api.lessons.cancel(lesson!.id, reason), { invalidate: ["lessons"], success: tl("Dars bekor qilindi"), onSuccess: () => { setCancelOpen(false); onClose(); } });
  const restore = useApiMutation(() => api.lessons.restore(lesson!.id), { invalidate: ["lessons"], success: tl("Dars tiklandi"), onSuccess: onClose });
  const branchRooms = rooms.filter((r) => r.active && (!group || r.branchId === group.branchId));
  const branchTeachers = teachers.filter((t) => t.active !== false && (!group || t.branchId === group.branchId));
  const blocked = !!check.data?.conflicts.length;
  const canSave = !!d.groupId && timesOk && !!d.roomId && !!d.teacherId && (weekly ? d.days.length > 0 : !!d.date) && !blocked && !check.isFetching && lesson?.status !== "cancelled";

  return (
    <>
      <Modal open={open && !cancelOpen} onClose={onClose} title={lesson ? tl("Darsni tahrirlash") : tl("Dars qo'shish")}
        description={lesson ? `${lesson.groupName} · ${uzDate.weekdayFirst(lesson.date)}, ${lesson.start}` : weekly ? tl("Har hafta shu kun va vaqtda takrorlanadi (12 hafta).") : tl("Bitta sana uchun qo'shimcha yoki o'rniga o'tiladigan dars.")}
        footer={<>
          {lesson && lesson.status !== "cancelled" && <Button variant="ghost" className="mr-auto text-destructive" onClick={() => setCancelOpen(true)}>{tl("Darsni bekor qilish")}</Button>}
          {lesson?.status === "cancelled" && <Button variant="outline" className="mr-auto" onClick={() => restore.mutate(undefined)} disabled={restore.isPending}>{tl("Qayta tiklash")}</Button>}
          <Button variant="outline" onClick={onClose}>{tl("Yopish")}</Button>
          <Button disabled={!canSave || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}{tl("Saqlash")}</Button>
        </>}>
        {!lesson && <Segmented<Mode> label={tl("Dars turi")} value={mode} onChange={setMode} options={[{ value: "weekly", label: tl("Har hafta") }, { value: "once", label: tl("Bir martalik") }]} />}
        {lesson?.status === "cancelled" && <p className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">{tlx("Bekor qilingan: {0}", lesson.cancelReason)}</p>}
        {series && lesson?.status !== "cancelled" && <ScopeChoice value={scope} onChange={setScope} />}
        {!lesson && <Field label={tl("Guruh")} required><FilterSelect label={tl("Guruh")} className="w-full" value={d.groupId} onChange={(v) => set({ groupId: v })} options={groups.filter((g) => g.status === "active").map((x) => ({ value: x.id, label: x.name === x.courseName ? x.name : `${x.name} · ${x.courseName}` }))} /></Field>}
        {weekly && <Field label={tl("Hafta kuni")} required group><DayPicker value={d.days} onChange={(days) => set({ days })} label={tl("Hafta kuni")} allowed={openWeekdays(branches, group?.branchId)} /></Field>}
        <div className={cn("grid gap-3", weekly ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
          {!weekly && <Field label={lesson && scope === "following" ? tl("Sana (keyingi haftalar shunga suriladi)") : tl("Sana")} required className="col-span-2 sm:col-span-1"><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>}
          <Field label={tl("Boshlanish")} required><Input type="time" value={d.start} step={300} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label={tl("Tugash")} required error={!timesOk ? tl("Boshlanishdan keyin bo'lsin") : null}><Input type="time" value={d.end} step={300} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tl("Ustoz")} required hint={group && d.teacherId === group.teacherId ? tl("Guruh ustozi") : undefined}><FilterSelect label={tl("Ustoz")} className="w-full" value={d.teacherId} onChange={(v) => set({ teacherId: v })} options={branchTeachers.map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName}` }))} /></Field>
          <Field label={tl("Xona")} required><FilterSelect label={tl("Xona")} className="w-full" value={d.roomId} onChange={(v) => set({ roomId: v })} options={branchRooms.map((r) => ({ value: r.id, label: tl("{0} ({1} o'rin)", r.name, r.capacity) }))} /></Field>
        </div>
        {ready && <ConflictBox plan={check.data} loading={check.isFetching && !check.data} onRoom={(roomId) => set({ roomId })} onTeacher={(teacherId) => set({ teacherId })} />}
        {save.error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive">{save.error.message}</p>}
      </Modal>
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={tl("Darsni bekor qilish")} description={lesson ? `${lesson.groupName}, ${uzDate.weekdayFirst(lesson.date)} ${lesson.start}` : undefined}
        confirmLabel={tl("Bekor qilish")} destructive reason={{ label: tl("Sabab"), placeholder: tl("Masalan: ustoz kasal, bayram kuni") }} pending={cancel.isPending} onConfirm={(r) => cancel.mutate(r)} />
    </>
  );
}
