import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Download, Plus } from "lucide-react";
import type { LessonRow, StudentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, DataTable, EmptyState, ErrorState, Field, FilterSelect, Kpi, KpiRow, MARK, Modal, Money, MoneyBadge, Page, PageHeader, PageLoading, Panel, RateBadge, SearchInput, StatusBadge, WEEKDAYS, fmt, shiftIso, todayIso, useDebounced, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exportXlsx } from "@/lib/exportXlsx";
import { useRooms, useTeachers } from "@/features/shared/refs";
import { StatusDialog, TransferDialog } from "@/features/students/EnrollmentDialogs";
import { LessonDialog } from "@/features/timetable/LessonDialog";
import { cn } from "@/lib/utils";

type RosterRow = StudentRow & { enrollmentId: string; enrollmentStatus: "active" | "frozen" | "terminated" | "completed" };
const SHORT = { present: "K", late: "Kch", absent: "Y", excused: "S" } as const;

export default function GroupDetailPage({ params }: { params: { id: string } }) {
  const { can, role } = useAuth();
  const id = params.id;
  const group = useApi(["groups", id], () => api.groups.get(id));
  const [tab, setTab] = useState("roster");
  const [transfer, setTransfer] = useState<RosterRow | null>(null);
  const [status, setStatus] = useState<{ id: string; status: "frozen" | "active" | "terminated"; label: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const write = can("enrollments.write");
  const attendance = can("attendance.read");
  const g = group.data;

  if (group.error) return <Page><ErrorState error={group.error} onRetry={() => group.refetch()} /></Page>;
  if (!g) return <PageLoading />;

  const rosterColumns: Column<RosterRow>[] = [
    { key: "n", header: "O'quvchi", cell: (s) => <Link href={`/students/${s.id}`} className="font-semibold hover:text-primary hover:underline">{fmt.name(s)}</Link>, sortValue: (s) => fmt.name(s) },
    { key: "p", header: "Telefon", cell: (s) => <span className="num text-muted-foreground">{s.phone}</span> },
    ...(attendance ? [{ key: "a", header: "Davomat", cell: (s: RosterRow) => <RateBadge value={s.attendanceRate} />, sortValue: (s: RosterRow) => s.attendanceRate }] : []),
    { key: "s", header: "Holat", cell: (s) => <StatusBadge kind="enrollment" value={s.enrollmentStatus} /> },
    ...(can("finance.read") ? [{ key: "m", header: "To'lov", cell: (s: RosterRow) => s.account ? <span className="flex flex-col items-start gap-0.5"><MoneyBadge kind="account" value={s.account.status} />{s.account.debt > 0 && <Money value={s.account.debt} tone="debt" className="text-xs" />}</span> : null, sortValue: (s: RosterRow) => s.account?.debt ?? 0 }] : []),
    ...(write ? [{ key: "x", header: <span className="sr-only">Amallar</span>, align: "right" as const, cell: (s: RosterRow) => (
      <span className="inline-flex gap-1">
        {s.enrollmentStatus === "active" && <Button size="sm" variant="ghost" onClick={() => setTransfer(s)}>Ko'chirish</Button>}
        {s.enrollmentStatus === "active" && <Button size="sm" variant="ghost" onClick={() => setStatus({ id: s.enrollmentId, status: "frozen", label: fmt.name(s) })}>Muzlatish</Button>}
        {s.enrollmentStatus === "frozen" && <Button size="sm" variant="ghost" onClick={() => setStatus({ id: s.enrollmentId, status: "active", label: fmt.name(s) })}>Davom ettirish</Button>}
        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setStatus({ id: s.enrollmentId, status: "terminated", label: fmt.name(s) })}>Chiqarish</Button>
      </span>) }] : []),
  ];

  return (
    <Page>
      <PageHeader back={{ href: "/groups", label: role === "teacher" ? "Guruhlarim" : "Guruhlar" }} title={g.name}
        subtitle={`${g.courseName} · ${g.teacherName} · ${g.roomName} · ${g.days.map((d) => WEEKDAYS[d - 1]).join(", ")} ${g.startTime}`}
        actions={write && g.status === "active" && <Button onClick={() => setAdding(true)}><Plus />O'quvchi qo'shish</Button>} />
      <KpiRow>
        <Kpi label="O'rinlar" value={`${g.enrolled}/${g.capacity}`} tone={g.enrolled >= g.capacity ? "warning" : undefined} />
        {attendance && <Kpi label="Davomat" value={fmt.pct(g.attendanceRate)} />}
        <Kpi label="Holat" value={g.status === "active" ? "Faol" : "Yopilgan"} />
      </KpiRow>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="roster">O'quvchilar ({g.roster.length})</TabsTrigger><TabsTrigger value="schedule">Darslar</TabsTrigger>{attendance && <TabsTrigger value="journal">Davomat jurnali</TabsTrigger>}
          {can("groups.write") && <TabsTrigger value="settings">Sozlamalar</TabsTrigger>}
        </TabsList>
        <TabsContent value="roster"><Panel><DataTable caption="Guruh o'quvchilari" columns={rosterColumns} rows={g.roster} rowKey={(s) => s.enrollmentId} empty={<EmptyState title="Guruhda o'quvchi yo'q" action={write ? <Button size="sm" onClick={() => setAdding(true)}>O'quvchi qo'shish</Button> : undefined} />} /></Panel></TabsContent>
        <TabsContent value="schedule">{tab === "schedule" && <Schedule groupId={g.id} />}</TabsContent>
        {attendance && <TabsContent value="journal">{tab === "journal" && <Journal groupId={g.id} groupName={g.name} />}</TabsContent>}
        {can("groups.write") && <TabsContent value="settings"><Settings group={g} /></TabsContent>}
      </Tabs>
      <TransferDialog open={!!transfer} onClose={() => setTransfer(null)} enrollment={transfer ? { id: transfer.enrollmentId, courseId: g.courseId, groupId: g.id, studentName: fmt.name(transfer) } : null} />
      <StatusDialog target={status} onClose={() => setStatus(null)} />
      <AddStudent open={adding} onClose={() => setAdding(false)} groupId={g.id} exclude={g.roster.map((s) => s.id)} />
    </Page>
  );
}

function Schedule({ groupId }: { groupId: string }) {
  const { can } = useAuth();
  const from = shiftIso(todayIso(), -28), to = shiftIso(todayIso(), 28);
  const lessons = useApi(["lessons", { groupId, from, to }], () => api.lessons.list({ groupId, from, to }));
  const [edit, setEdit] = useState<LessonRow | null | undefined>(undefined);
  const write = can("lessons.write");
  const columns: Column<LessonRow>[] = [
    { key: "d", header: "Sana", cell: (l) => <span className={cn(l.date === todayIso() && "font-bold text-primary")}>{fmt.weekday(l.date)}, {fmt.date(l.date)}</span> },
    { key: "t", header: "Vaqt", cell: (l) => <span className="num">{l.start}–{l.end}</span> },
    { key: "r", header: "Xona", cell: (l) => l.roomName },
    { key: "tp", header: "Mavzu", cell: (l) => l.topic || <span className="text-muted-foreground">—</span> },
    { key: "s", header: "Holat", cell: (l) => <StatusBadge kind="lesson" value={l.status} /> },
    { key: "x", header: <span className="sr-only">Amal</span>, align: "right", cell: (l) => (
      <span className="inline-flex gap-1">{can("attendance.read") && l.date <= todayIso() && l.status !== "cancelled" && <Button asChild size="sm" variant="ghost"><Link href={`/lessons/${l.id}`}>Davomat</Link></Button>}{write && <Button size="sm" variant="ghost" onClick={() => setEdit(l)}>Tahrirlash</Button>}</span>) },
  ];
  return (
    <Panel title="Darslar (±4 hafta)" actions={write && <Button size="sm" onClick={() => setEdit(null)}><Plus />Dars qo'shish</Button>}>
      <DataTable caption="Guruh darslari" columns={columns} rows={lessons.data} loading={lessons.isLoading} error={lessons.error} rowKey={(l) => l.id} pageSize={20} />
      {write && <LessonDialog open={edit !== undefined} onClose={() => setEdit(undefined)} lesson={edit ?? null} defaults={{ groupId }} />}
    </Panel>
  );
}

function Journal({ groupId, groupName }: { groupId: string; groupName: string }) {
  const journal = useApi(["groups", groupId, "journal"], () => api.groups.journal(groupId));
  if (journal.error) return <ErrorState error={journal.error} onRetry={() => journal.refetch()} />;
  if (!journal.data) return <PageLoading />;
  const lessons = journal.data.lessons.slice(-12);
  const cell = (l: string, s: string) => journal.data!.cells[`${l}:${s}`];
  const exportRows = () => exportXlsx([["O'quvchi", ...lessons.map((l) => l.date)], ...journal.data!.students.map((s) => [s.name, ...lessons.map((l) => { const c = cell(l.id, s.id); return c ? MARK[c.mark][0] : ""; })])], `jurnal-${groupName}.xlsx`);
  return (
    <Panel title="Davomat jurnali (oxirgi 12 dars)" actions={<Button size="sm" variant="outline" onClick={exportRows}><Download />Excel</Button>}>
      {lessons.length === 0 ? <EmptyState title="Hali o'tilgan dars yo'q" /> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <caption className="sr-only">Jurnal</caption>
            <thead><tr><th scope="col" className="sticky left-0 bg-muted px-3 py-2 text-left">O'quvchi</th>{lessons.map((l) => <th key={l.id} scope="col" className="whitespace-nowrap bg-muted px-2 py-2 font-semibold text-muted-foreground" title={l.topic}>{fmt.date(l.date).slice(0, 5)}</th>)}</tr></thead>
            <tbody>{journal.data.students.map((s) => (
              <tr key={s.id} className="border-t">
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-3 py-2 text-left font-semibold">{s.name}</th>
                {lessons.map((l) => { const c = cell(l.id, s.id); return (
                  <td key={l.id} className="px-2 py-2 text-center" title={c ? MARK[c.mark][0] : "Kiritilmagan"}>
                    {c ? <span className={cn("font-semibold", c.mark === "absent" && "text-destructive", c.mark === "late" && "text-warning", c.mark === "excused" && "text-muted-foreground")}>{SHORT[c.mark]}</span> : <span className="text-muted-foreground">·</span>}
                  </td>
                ); })}
              </tr>
            ))}</tbody>
          </table>
          <p className="px-4 py-2 text-xs text-muted-foreground">K — keldi, Kch — kechikdi, Y — kelmadi, S — sababli.</p>
        </div>
      )}
    </Panel>
  );
}

function Settings({ group }: { group: { id: string; name: string; teacherId: string; roomId: string; capacity: number; branchId: string; status: string } }) {
  const { data: teachers = [] } = useTeachers();
  const { data: rooms = [] } = useRooms();
  const [f, setF] = useState({ name: group.name, teacherId: group.teacherId, roomId: group.roomId, capacity: group.capacity });
  const [closing, setClosing] = useState(false);
  useEffect(() => setF({ name: group.name, teacherId: group.teacherId, roomId: group.roomId, capacity: group.capacity }), [group]);
  const save = useApiMutation(() => api.groups.update(group.id, f), { invalidate: ["groups", "lessons"], success: "Saqlandi. Kelgusi darslar yangilandi." });
  const close = useApiMutation(() => api.groups.close(group.id), { invalidate: ["groups", "lessons", "enrollments", "students"], success: "Guruh yopildi", onSuccess: () => setClosing(false) });
  return (
    <Panel bodyClassName="flex max-w-2xl flex-col gap-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nomi"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Sig'im"><Input type="number" value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} /></Field>
        <Field label="Ustoz" hint="Kelgusi barcha darslarga qo'llanadi"><FilterSelect label="Ustoz" className="w-full" value={f.teacherId} onChange={(v) => setF({ ...f, teacherId: v })} options={teachers.filter((t) => t.branchId === group.branchId).map((t) => ({ value: t.id, label: `${t.lastName} ${t.firstName}` }))} /></Field>
        <Field label="Xona" hint="Kelgusi barcha darslarga qo'llanadi"><FilterSelect label="Xona" className="w-full" value={f.roomId} onChange={(v) => setF({ ...f, roomId: v })} options={rooms.filter((r) => r.branchId === group.branchId).map((r) => ({ value: r.id, label: r.name }))} /></Field>
      </div>
      <div className="flex flex-wrap gap-2"><Button onClick={() => save.mutate(undefined)} disabled={save.isPending || group.status !== "active"}>Saqlash</Button>
        {group.status === "active" && <Button variant="ghost" className="text-destructive" onClick={() => setClosing(true)}>Guruhni yopish</Button>}</div>
      <ConfirmDialog open={closing} onClose={() => setClosing(false)} title="Guruhni yopish" description="Kelgusi darslar bekor qilinadi, o'quvchilarning yozilishi 'tugatgan' holatiga o'tadi." confirmLabel="Yopish" destructive pending={close.isPending} onConfirm={() => close.mutate(undefined)} />
    </Panel>
  );
}

function AddStudent({ open, onClose, groupId, exclude }: { open: boolean; onClose: () => void; groupId: string; exclude: string[] }) {
  const [q, setQ] = useState("");
  const term = useDebounced(q);
  const list = useApi(["students", "pick", term], () => api.students.list({ q: term, pageSize: 8 }), { enabled: open && term.length >= 2 });
  const add = useApiMutation((studentId: string) => api.enrollments.create(studentId, { groupId, startDate: todayIso() }), { invalidate: ["groups", "students", "enrollments"], success: "Guruhga qo'shildi" });
  return (
    <Modal open={open} onClose={onClose} title="Guruhga o'quvchi qo'shish" description="Mavjud o'quvchini toping. Yangi o'quvchi uchun O'quvchilar sahifasidan ro'yxatga oling."
      footer={<><Button asChild variant="outline"><Link href="/students?new=1">Yangi o'quvchi</Link></Button><Button onClick={onClose}>Tayyor</Button></>}>
      <SearchInput value={q} onChange={setQ} placeholder="Ism, telefon yoki ID" className="sm:w-full" />
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
        {term.length < 2 ? <li className="p-3 text-[13px] text-muted-foreground">Kamida 2 ta harf yozing</li> : list.data?.items.length === 0 ? <li className="p-3 text-[13px] text-muted-foreground">Topilmadi</li> :
          list.data?.items.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2"><span><b>{fmt.name(s)}</b><br /><span className="text-xs text-muted-foreground">{s.code} · {s.groupNames.join(", ") || "Guruhsiz"}</span></span>
              <Button size="sm" variant="outline" disabled={exclude.includes(s.id) || add.isPending} onClick={() => add.mutate(s.id)}>{exclude.includes(s.id) ? "Guruhda" : "Qo'shish"}</Button></li>
          ))}
      </ul>
    </Modal>
  );
}
