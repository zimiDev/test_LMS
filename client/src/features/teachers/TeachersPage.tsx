import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Pencil, Plus } from "lucide-react";
import type { Teacher, TeacherRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Avatar, DataTable, Drawer, Field, FilterSelect, Page, PageHeader, Panel, RateBadge, RowLink, SearchInput, Skeleton, Spinner, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";
import { uzDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches, useGroups, useTeachers } from "@/features/shared/refs";

import { tl, tlx } from "@/lib/i18n";
export default function TeachersPage() {
  const { can, session } = useAuth();
  const [state, setState] = useUrlState({ q: "", id: "", new: "", branch: "" });
  const teachers = useTeachers();
  const { data: branches = [] } = useBranches();
  const q = state.q.toLowerCase();
  const rows = teachers.data?.filter((t) => (!q || `${t.lastName} ${t.firstName} ${t.subjects.join(" ")}`.toLowerCase().includes(q)) && (!state.branch || t.branchId === state.branch));
  const columns: Column<TeacherRow>[] = [
    { key: "n", header: tl("Ustoz"), cell: (t) => <span className="flex items-center gap-2.5"><Avatar name={fmt.name(t)} /><RowLink onClick={() => setState({ id: t.id })}>{fmt.name(t)}</RowLink>{!t.active && <Badge variant="secondary">{tl("Nofaol")}</Badge>}</span>, sortValue: (t) => fmt.name(t) },
    { key: "s", header: tl("Fanlar"), cell: (t) => t.subjects.join(", ") },
    ...(session?.user.branchId ? [] : [{ key: "b", header: tl("Filial"), cell: (t: TeacherRow) => branches.find((b) => b.id === t.branchId)?.name ?? "—" }]),
    { key: "g", header: tl("Guruhlar"), align: "right", cell: (t) => t.groups, sortValue: (t) => t.groups },
    ...(can("attendance.read") ? [{ key: "o", header: tl("Davomat o'z vaqtida"), cell: (t: TeacherRow) => <RateBadge value={t.attendanceOnTime} warnBelow={90} />, sortValue: (t: TeacherRow) => t.attendanceOnTime }] : []),
  ];
  return (
    <Page>
      <PageHeader title={tl("Ustozlar")} subtitle={rows ? tl("{0} ta ustoz", rows.length) : undefined} actions={can("teachers.write") && <Button onClick={() => setState({ new: "1" })}><Plus />{tl("Yangi ustoz")}</Button>} />
      <Toolbar>
        <SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder={tl("Ism yoki fan")} />
        {!session?.user.branchId && <FilterSelect label={tl("Filial")} value={state.branch} onChange={(v) => setState({ branch: v })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
      </Toolbar>
      <Panel><DataTable caption={tl("Ustozlar")} columns={columns} rows={rows} loading={teachers.isLoading} error={teachers.error} onRetry={() => teachers.refetch()} rowKey={(t) => t.id} onRowClick={(t) => setState({ id: t.id })} selectedKey={state.id} /></Panel>
      <TeacherDrawer id={state.new ? null : state.id || null} open={!!state.new || !!state.id} onClose={() => setState({ id: "", new: "" })} />
    </Page>
  );
}

const BLANK = { firstName: "", lastName: "", middleName: "", phone: "", email: "", subjects: [] as string[], maxWeeklyHours: 20, active: true };

/** Monday and Sunday of the current week (YYYY-MM-DD). */
function thisWeek() {
  const d = new Date(); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd);
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const end = new Date(d); end.setDate(d.getDate() + 6);
  return { from: iso(d), to: iso(end) };
}
const isoWeekdayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00`).getDay(); return d === 0 ? 7 : d; };

/**
 * The teacher's week, grouped by weekday and sorted by start time:
 * "Dushanba · 15:00–16:30 · Matematika 7 · 3-xona". Built from this week's lessons (cancelled ones left out).
 */
export function WeekSchedule({ teacherId }: { teacherId: string }) {
  const week = thisWeek();
  const lessons = useApi(["lessons", "teacher-week", teacherId, week.from], () => api.lessons.list({ teacherId, from: week.from, to: week.to }));
  if (lessons.isLoading) return <Skeleton className="h-24" />;
  const seen = new Set<string>();
  const rows = (lessons.data ?? []).filter((l) => l.status !== "cancelled").filter((l) => { const k = `${l.date}|${l.start}|${l.groupId}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const days = [...new Set(rows.map((l) => l.date))].sort();
  if (!days.length) return <p className="rounded-md border px-3 py-3 text-[13px] text-muted-foreground">{tl("Bu hafta darslar yo'q")}</p>;
  return (
    <div className="flex flex-col gap-3">
      {days.map((d) => (
        <div key={d}>
          <h4 className="mb-1 text-[13px] font-bold">{uzDate.weekdayName(isoWeekdayOf(d))}</h4>
          <ul className="divide-y rounded-md border text-[13px]">
            {rows.filter((l) => l.date === d).sort((a, b) => a.start.localeCompare(b.start)).map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                <b className="num w-[92px] shrink-0">{l.start}–{l.end}</b>
                <span className="min-w-0 flex-1 font-semibold">{l.groupName}</span>
                <span className="text-muted-foreground">{l.roomName}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function TeacherDrawer({ id, open, onClose }: { id: string | null; open: boolean; onClose: () => void }) {
  const { can, session } = useAuth();
  const write = can("teachers.write");
  const teacher = useApi(["teachers", id], () => api.teachers.get(id!), { enabled: !!id });
  const groups = useGroups(id ? { teacherId: id } : {});
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState(BLANK);
  const [subjects, setSubjects] = useState("");
  // A new teacher opens the form; an existing one opens a read view first ("Tahrirlash" switches to the form).
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!open) return; const t = teacher.data; setF(id && t ? { ...t } : BLANK); setSubjects(id && t ? t.subjects.join(", ") : ""); }, [open, id, teacher.data]);
  useEffect(() => { setEditing(!id); }, [id, open]);
  const payload = (): Partial<Teacher> => ({ ...f, subjects: subjects.split(",").map((s) => s.trim()).filter(Boolean) });
  const save = useApiMutation(() => (id ? api.teachers.update(id, payload()) : api.teachers.create(payload() as never)), { invalidate: ["teachers"], success: id ? tl("Saqlandi") : tl("Ustoz qo'shildi"), onSuccess: () => { if (!id) onClose(); else setEditing(false); } });
  const set = (p: Partial<typeof BLANK>) => setF((x) => ({ ...x, ...p }));
  const ownGroups = id ? groups.data ?? [] : [];
  const t = teacher.data;
  const form = editing && write;
  return (
    <Drawer open={open} onClose={onClose} title={id ? (t ? fmt.fullName(t) : tl("Ustoz")) : tl("Yangi ustoz")} description={id && t ? t.subjects.join(", ") : tl("Login yaratish — Tizim administratori tomonidan")}
      footer={form ? <><Button variant="outline" onClick={() => (id ? setEditing(false) : onClose())}>{tl("Bekor qilish")}</Button><Button disabled={!f.lastName || !f.firstName || !f.phone || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}{tl("Saqlash")}</Button></>
        : <><Button variant="outline" onClick={onClose}>{tl("Yopish")}</Button>{write && id && <Button onClick={() => setEditing(true)} disabled={!t}><Pencil />{tl("Tahrirlash")}</Button>}</>}>
      {form ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tl("Familiya")} required><Input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} /></Field>
          <Field label={tl("Ism")} required><Input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
          <Field label={tl("Otasining ismi")}><Input value={f.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
          <Field label={tl("Telefon")} required><Input type="tel" inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label={tl("Email")} className="sm:col-span-2"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label={tl("Fanlar")} hint={tl("Vergul bilan ajrating")} className="sm:col-span-2"><Input value={subjects} onChange={(e) => setSubjects(e.target.value)} /></Field>
        </div>
      ) : !t ? <Skeleton className="h-40" /> : (
        <div className="flex flex-col gap-6">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
            <dt className="text-muted-foreground">{tl("Telefon")}</dt><dd><a href={`tel:${t.phone.replace(/\s/g, "")}`} className="font-semibold hover:text-primary hover:underline">{t.phone}</a></dd>
            <dt className="text-muted-foreground">{tl("Email")}</dt><dd className="break-all">{t.email ? <a href={`mailto:${t.email}`} className="hover:text-primary hover:underline">{t.email}</a> : "—"}</dd>
            <dt className="text-muted-foreground">{tl("Fanlar")}</dt><dd>{t.subjects.join(", ") || "—"}</dd>
            {!session?.user.branchId && <><dt className="text-muted-foreground">{tl("Filial")}</dt><dd>{branches.find((b) => b.id === t.branchId)?.name ?? "—"}</dd></>}
            {!t.active && <><dt className="text-muted-foreground">{tl("Holat")}</dt><dd><Badge variant="secondary">{tl("Nofaol")}</Badge></dd></>}
          </dl>
          <section className="flex flex-col gap-2">
            <h3 className="text-[15px] font-bold">{tl("Guruhlar ({0})", ownGroups.length)}</h3>
            <ul className="divide-y rounded-md border text-[13px]">{ownGroups.map((g) => <li key={g.id}><Link href={`/groups/${g.id}`} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 px-3 py-2 hover:bg-muted"><b>{g.name}</b><span className="text-muted-foreground">{tlx("{0} · {1} o'quvchi", g.courseName, g.enrolled)}</span></Link></li>)}
              {ownGroups.length === 0 && <li className="px-3 py-2 text-muted-foreground">{tl("Guruh biriktirilmagan")}</li>}</ul>
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-[15px] font-bold">{tl("Dars jadvali (shu hafta)")}</h3>
            <WeekSchedule teacherId={t.id} />
          </section>
        </div>
      )}
    </Drawer>
  );
}
