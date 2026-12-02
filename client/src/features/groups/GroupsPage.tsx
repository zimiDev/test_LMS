import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Plus } from "lucide-react";
import type { GroupRow } from "@/api/contracts";
import { api, type GroupInput } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, Drawer, Field, FilterSelect, Meter, Page, PageHeader, Panel, RateBadge, RowLink, SearchInput, Spinner, Toolbar, WEEKDAYS, todayIso, useDebounced, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches, useCourses, useGroups, useRooms, useTeachers } from "@/features/shared/refs";
import { ConflictList } from "@/features/timetable/LessonDialog";
import { cn } from "@/lib/utils";

export default function GroupsPage() {
  const { can, role, session } = useAuth();
  const [, navigate] = useLocation();
  const [state, setState] = useUrlState({ q: "", course: "", teacher: "", status: "active", branch: "", new: "" });
  const { data: courses = [] } = useCourses();
  const { data: branches = [] } = useBranches();
  const teachers = useTeachers(can("academic.read"));
  const query = { q: state.q, courseId: state.course, teacherId: state.teacher, status: state.status, branchId: state.branch };
  const groups = useGroups(query);
  const mine = role === "teacher";

  const columns: Column<GroupRow>[] = [
    { key: "n", header: "Guruh", cell: (g) => <span><RowLink onClick={() => navigate(`/groups/${g.id}`)}>{g.name}</RowLink><span className="block text-xs text-muted-foreground">{g.courseName}</span></span>, sortValue: (g) => g.name },
    { key: "s", header: "Jadval", cell: (g) => <span className="num">{g.days.map((d) => WEEKDAYS[d - 1]).join(", ")} · {g.startTime}</span> },
    ...(mine ? [] : [{ key: "t", header: "Ustoz", cell: (g: GroupRow) => g.teacherName, sortValue: (g: GroupRow) => g.teacherName }]),
    { key: "r", header: "Xona", cell: (g) => g.roomName },
    { key: "o", header: "O'rinlar", cell: (g) => <Meter value={g.enrolled} max={g.capacity} tone={g.enrolled >= g.capacity ? "warning" : undefined} label={`${g.enrolled}/${g.capacity}`} />, sortValue: (g) => g.enrolled / g.capacity },
    ...(can("attendance.read") ? [{ key: "a", header: "Davomat", cell: (g: GroupRow) => <RateBadge value={g.attendanceRate} />, sortValue: (g: GroupRow) => g.attendanceRate }] : []),
  ];

  return (
    <Page>
      <PageHeader title={mine ? "Guruhlarim" : "Guruhlar"} subtitle={groups.data ? `${groups.data.length} ta guruh` : undefined}
        actions={can("groups.write") && <Button onClick={() => setState({ new: "1" })}><Plus />Yangi guruh</Button>} />
      {!mine && (
        <Toolbar>
          <SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder="Guruh nomi" />
          {!session?.user.branchId && <FilterSelect label="Filial" value={state.branch} onChange={(v) => setState({ branch: v })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
          <FilterSelect label="Kurs" value={state.course} onChange={(v) => setState({ course: v })} allLabel="Barcha kurslar" options={courses.map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect label="Ustoz" value={state.teacher} onChange={(v) => setState({ teacher: v })} allLabel="Barcha ustozlar" options={(teachers.data ?? []).map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName}` }))} />
          <FilterSelect label="Holat" value={state.status} onChange={(v) => setState({ status: v || "active" })} options={[{ value: "active", label: "Faol" }, { value: "closed", label: "Yopilgan" }]} />
        </Toolbar>
      )}
      <Panel><DataTable caption="Guruhlar" columns={columns} rows={groups.data} loading={groups.isLoading} error={groups.error} onRetry={() => groups.refetch()} rowKey={(g) => g.id} onRowClick={(g) => navigate(`/groups/${g.id}`)} /></Panel>
      {can("groups.write") && <GroupFormDrawer open={state.new === "1"} onClose={() => setState({ new: "" })} onCreated={(id) => navigate(`/groups/${id}`)} />}
    </Page>
  );
}

function GroupFormDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { data: courses = [] } = useCourses();
  const { data: teachers = [] } = useTeachers();
  const { data: rooms = [] } = useRooms();
  const blank: GroupInput = { name: "", courseId: "", teacherId: "", roomId: "", capacity: 12, days: [], startTime: "14:00", durationMinutes: 90, startDate: todayIso() };
  const [f, setF] = useState<GroupInput>(blank);
  useEffect(() => { if (open) setF(blank); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<GroupInput>) => setF((x) => ({ ...x, ...p }));
  const probe = useDebounced(f, 300);
  const ready = !!probe.teacherId && !!probe.roomId && probe.days.length > 0;
  const check = useApi(["groups", "check", probe], () => api.groups.checkSchedule(probe), { enabled: open && ready, staleTime: 0 });
  const complete = !!f.name && !!f.courseId && ready;
  const m = useApiMutation(() => api.groups.create(f), { invalidate: ["groups", "lessons", "courses"], success: (r) => `Guruh yaratildi: ${r.lessonsCreated} ta dars jadvalga qo'yildi`, onSuccess: (r) => { onClose(); onCreated(r.group.id); } });
  const room = rooms.find((r) => r.id === f.roomId);
  return (
    <Drawer open={open} onClose={onClose} title="Yangi guruh" description="Jadval shu yerda belgilanadi — 12 haftalik darslar avtomatik yaratiladi."
      footer={<><Button variant="outline" onClick={onClose}>Bekor qilish</Button><Button disabled={!complete || m.isPending || !!check.data?.length} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}Guruhni yaratish</Button></>}>
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kurs" required><FilterSelect label="Kurs" className="w-full" value={f.courseId} onChange={(v) => { const c = courses.find((x) => x.id === v); set({ courseId: v, durationMinutes: c?.lessonMinutes ?? 90, name: f.name || c?.name || "" }); }} options={courses.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} /></Field>
          <Field label="Guruh nomi" required><Input value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Ustoz" required><FilterSelect label="Ustoz" className="w-full" value={f.teacherId} onChange={(v) => set({ teacherId: v })} options={teachers.filter((t) => t.active).map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName} · ${t.weeklyHours}/${t.maxWeeklyHours} soat` }))} /></Field>
          <Field label="Xona" required><FilterSelect label="Xona" className="w-full" value={f.roomId} onChange={(v) => set({ roomId: v, capacity: Math.min(f.capacity, rooms.find((r) => r.id === v)?.capacity ?? f.capacity) })} options={rooms.filter((r) => r.active).map((r) => ({ value: r.id, label: `${r.name} (${r.capacity} o'rin)` }))} /></Field>
        </div>
        <Field label="Dars kunlari" required>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dars kunlari">
            {WEEKDAYS.map((w, i) => { const on = f.days.includes(i + 1); return (
              <button key={w} type="button" aria-pressed={on} onClick={() => set({ days: on ? f.days.filter((x) => x !== i + 1) : [...f.days, i + 1].sort() })}
                className={cn("h-9 w-11 rounded-md border border-input text-[13px] font-semibold pointer-coarse:h-11", on && "border-primary bg-primary text-primary-foreground")}>{w}</button>
            ); })}
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Boshlanish vaqti" required><Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
          <Field label="Davomiyligi (daqiqa)"><Input type="number" min={30} step={15} value={f.durationMinutes} onChange={(e) => set({ durationMinutes: Number(e.target.value) })} /></Field>
          <Field label="Boshlanish sanasi" required><Input type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
          <Field label="Sig'im" hint={room ? `Xona sig'imi: ${room.capacity}` : undefined} error={room && f.capacity > room.capacity ? "Xona sig'imidan oshmasin" : null}><Input type="number" min={1} value={f.capacity} onChange={(e) => set({ capacity: Number(e.target.value) })} /></Field>
        </div>
        {ready && <ConflictList conflicts={check.data} loading={check.isFetching && !check.data} />}
      </div>
    </Drawer>
  );
}
