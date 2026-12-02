import { Fragment, useEffect, useState } from "react";
import { Link } from "wouter";
import { Plus } from "lucide-react";
import type { Teacher, TeacherRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Avatar, DataTable, Drawer, Field, FilterSelect, Meter, Page, PageHeader, Panel, RateBadge, RowLink, SearchInput, Spinner, Toolbar, WEEKDAYS, fmt, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches, useGroups, useTeachers } from "@/features/shared/refs";

export default function TeachersPage() {
  const { can, session } = useAuth();
  const [state, setState] = useUrlState({ q: "", id: "", new: "", branch: "" });
  const teachers = useTeachers();
  const { data: branches = [] } = useBranches();
  const q = state.q.toLowerCase();
  const rows = teachers.data?.filter((t) => (!q || `${t.lastName} ${t.firstName} ${t.subjects.join(" ")}`.toLowerCase().includes(q)) && (!state.branch || t.branchId === state.branch));
  const columns: Column<TeacherRow>[] = [
    { key: "n", header: "Ustoz", cell: (t) => <span className="flex items-center gap-2.5"><Avatar name={fmt.name(t)} /><RowLink onClick={() => setState({ id: t.id })}>{fmt.name(t)}</RowLink>{!t.active && <Badge variant="secondary">Nofaol</Badge>}</span>, sortValue: (t) => fmt.name(t) },
    { key: "s", header: "Fanlar", cell: (t) => t.subjects.join(", ") },
    ...(session?.user.branchId ? [] : [{ key: "b", header: "Filial", cell: (t: TeacherRow) => branches.find((b) => b.id === t.branchId)?.name ?? "—" }]),
    { key: "g", header: "Guruhlar", align: "right", cell: (t) => t.groups, sortValue: (t) => t.groups },
    { key: "h", header: "Haftalik yuklama", cell: (t) => <Meter value={t.weeklyHours} max={t.maxWeeklyHours} tone={t.weeklyHours > t.maxWeeklyHours ? "warning" : undefined} label={`${fmt.grade(t.weeklyHours)}/${t.maxWeeklyHours} soat`} />, sortValue: (t) => t.weeklyHours },
    ...(can("attendance.read") ? [{ key: "o", header: "Davomat o'z vaqtida", cell: (t: TeacherRow) => <RateBadge value={t.attendanceOnTime} warnBelow={90} />, sortValue: (t: TeacherRow) => t.attendanceOnTime }] : []),
  ];
  return (
    <Page>
      <PageHeader title="Ustozlar" subtitle={rows ? `${rows.length} ta ustoz` : undefined} actions={can("teachers.write") && <Button onClick={() => setState({ new: "1" })}><Plus />Yangi ustoz</Button>} />
      <Toolbar>
        <SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder="Ism yoki fan" />
        {!session?.user.branchId && <FilterSelect label="Filial" value={state.branch} onChange={(v) => setState({ branch: v })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
      </Toolbar>
      <Panel><DataTable caption="Ustozlar" columns={columns} rows={rows} loading={teachers.isLoading} error={teachers.error} onRetry={() => teachers.refetch()} rowKey={(t) => t.id} onRowClick={(t) => setState({ id: t.id })} selectedKey={state.id} /></Panel>
      <TeacherDrawer id={state.new ? null : state.id || null} open={!!state.new || !!state.id} onClose={() => setState({ id: "", new: "" })} />
    </Page>
  );
}

const BLANK = { firstName: "", lastName: "", middleName: "", phone: "", email: "", subjects: [] as string[], maxWeeklyHours: 20, active: true };

function TeacherDrawer({ id, open, onClose }: { id: string | null; open: boolean; onClose: () => void }) {
  const { can } = useAuth();
  const write = can("teachers.write");
  const teacher = useApi(["teachers", id], () => api.teachers.get(id!), { enabled: !!id });
  const groups = useGroups(id ? { teacherId: id } : {});
  const [f, setF] = useState(BLANK);
  const [subjects, setSubjects] = useState("");
  useEffect(() => { if (!open) return; const t = teacher.data; setF(id && t ? { ...t } : BLANK); setSubjects(id && t ? t.subjects.join(", ") : ""); }, [open, id, teacher.data]);
  const payload = (): Partial<Teacher> => ({ ...f, subjects: subjects.split(",").map((s) => s.trim()).filter(Boolean) });
  const save = useApiMutation(() => (id ? api.teachers.update(id, payload()) : api.teachers.create(payload() as never)), { invalidate: ["teachers"], success: id ? "Saqlandi" : "Ustoz qo'shildi", onSuccess: () => { if (!id) onClose(); } });
  const set = (p: Partial<typeof BLANK>) => setF((x) => ({ ...x, ...p }));
  const ownGroups = id ? groups.data ?? [] : [];
  const busy = new Set(ownGroups.flatMap((g) => g.days.map((d) => `${d}-${Number(g.startTime.slice(0, 2))}`)));
  return (
    <Drawer open={open} onClose={onClose} title={id ? (teacher.data ? fmt.fullName(teacher.data) : "Ustoz") : "Yangi ustoz"} description={id && teacher.data ? `${teacher.data.subjects.join(", ")}` : "Login yaratish — Tizim administratori tomonidan"}
      footer={write ? <><Button variant="outline" onClick={onClose}>Yopish</Button><Button disabled={!f.lastName || !f.firstName || !f.phone || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}Saqlash</Button></> : undefined}>
      <div className="flex flex-col gap-5">
        <fieldset disabled={!write} className="grid gap-3 sm:grid-cols-2">
          <Field label="Familiya" required><Input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} /></Field>
          <Field label="Ism" required><Input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
          <Field label="Otasining ismi"><Input value={f.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
          <Field label="Telefon" required><Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="Maksimal yuklama (soat/hafta)"><Input type="number" value={f.maxWeeklyHours} onChange={(e) => set({ maxWeeklyHours: Number(e.target.value) })} /></Field>
          <Field label="Fanlar" hint="Vergul bilan ajrating" className="sm:col-span-2"><Input value={subjects} onChange={(e) => setSubjects(e.target.value)} /></Field>
        </fieldset>
        {id && (
          <>
            <section>
              <h3 className="mb-2 text-[15px] font-bold">Haftalik band vaqtlar</h3>
              <div className="grid grid-cols-[36px_repeat(6,minmax(0,1fr))] gap-[3px] text-[11px]">
                <span />{WEEKDAYS.slice(0, 6).map((w) => <span key={w} className="text-center font-bold text-muted-foreground">{w}</span>)}
                {[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((h) => (
                  <Fragment key={h}><span className="num self-center text-muted-foreground">{h}:00</span>
                    {[1, 2, 3, 4, 5, 6].map((d) => <span key={d} title={busy.has(`${d}-${h}`) ? "Dars" : "Bo'sh"} className={busy.has(`${d}-${h}`) ? "h-4 rounded-sm bg-primary" : "h-4 rounded-sm bg-muted"} />)}</Fragment>
                ))}
              </div>
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-[15px] font-bold">Guruhlar</h3>
              <ul className="divide-y rounded-md border text-[13px]">{ownGroups.map((g) => <li key={g.id}><Link href={`/groups/${g.id}`} className="flex justify-between gap-2 px-3 py-2 hover:bg-muted"><b>{g.name}</b><span className="text-muted-foreground">{g.days.map((d) => WEEKDAYS[d - 1]).join(", ")} {g.startTime} · {g.enrolled} o'quvchi</span></Link></li>)}
                {ownGroups.length === 0 && <li className="px-3 py-2 text-muted-foreground">Guruh biriktirilmagan</li>}</ul>
            </section>
          </>
        )}
      </div>
    </Drawer>
  );
}
