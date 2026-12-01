import { useState } from "react";
import type { Application, EnrollmentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, DataTable, EmptyState, Field, FilterSelect, Modal, Page, PageHeader, Panel, SearchInput, StatusBadge, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCourses } from "@/features/shared/refs";
import { RegisterDrawer } from "@/features/students/RegisterDrawer";
import { StudentDrawer } from "@/features/students/StudentDrawer";

const STATUS_OPTIONS = [{ value: "active", label: "Faol" }, { value: "frozen", label: "Muzlatilgan" }, { value: "terminated", label: "To'xtatilgan" }, { value: "completed", label: "Tugatgan" }];
const ACTION = { enrolled: "Yozildi", transferred: "Ko'chirildi", frozen: "Muzlatildi", resumed: "Davom ettirildi", terminated: "To'xtatildi", completed: "Tugatdi", billing: "To'lov sharti o'zgardi" };

export default function EnrollmentsPage() {
  const [state, setState] = useUrlState({ tab: "queue", status: "", q: "", student: "" });
  const { data: courses = [] } = useCourses();
  const apps = useApi(["applications"], () => api.applications.list());
  const enrollments = useApi(["enrollments", { status: state.status }], () => api.enrollments.list({ status: state.status }), { enabled: state.tab === "history" });
  const [placing, setPlacing] = useState<Application | null>(null);
  const [rejecting, setRejecting] = useState<Application | null>(null);
  const [adding, setAdding] = useState(false);
  const reject = useApiMutation((id: string) => api.applications.reject(id), { invalidate: ["applications"], success: "Ariza yopildi", onSuccess: () => setRejecting(null) });
  const course = (id: string) => courses.find((c) => c.id === id)?.name ?? "—";
  const days = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));

  const appColumns: Column<Application>[] = [
    { key: "n", header: "Ariza beruvchi", cell: (a) => <span><b>{a.fullName}</b><br /><span className="num text-xs text-muted-foreground">{a.phone}</span></span>, sortValue: (a) => a.fullName },
    { key: "c", header: "Kurs", cell: (a) => course(a.courseId) },
    { key: "t", header: "Qulay vaqt", cell: (a) => a.preferredTime || "—" },
    { key: "s", header: "Manba", cell: (a) => a.source || "—" },
    { key: "w", header: "Kutmoqda", cell: (a) => <Badge variant={days(a.createdAt) > 7 ? "warning" : "secondary"}>{days(a.createdAt)} kun</Badge>, sortValue: (a) => a.createdAt },
    { key: "x", header: <span className="sr-only">Amallar</span>, align: "right", cell: (a) => <span className="inline-flex gap-1"><Button size="sm" variant="ghost" onClick={() => setRejecting(a)}>Yopish</Button><Button size="sm" onClick={() => setPlacing(a)}>Guruhga joylash</Button></span> },
  ];
  const q = state.q.toLowerCase();
  const enrollColumns: Column<EnrollmentRow>[] = [
    { key: "s", header: "O'quvchi", cell: (e) => <button type="button" className="font-semibold hover:text-primary hover:underline" onClick={() => setState({ student: e.studentId })}>{e.studentName}</button>, sortValue: (e) => e.studentName },
    { key: "c", header: "Kurs / guruh", cell: (e) => <span>{e.courseName}<br /><span className="text-xs text-muted-foreground">{e.groupName}</span></span> },
    { key: "st", header: "Holat", cell: (e) => <StatusBadge kind="enrollment" value={e.status} /> },
    { key: "l", header: "Oxirgi o'zgarish", cell: (e) => { const h = e.history.at(-1)!; return <span className="text-[13px]">{ACTION[h.action]} · {fmt.date(h.at)}{h.note && <span className="block text-xs text-muted-foreground">{h.note}</span>}</span>; }, sortValue: (e) => e.history.at(-1)?.at ?? "" },
  ];
  const [first, ...rest] = (placing?.fullName ?? "").split(" ");

  return (
    <Page>
      <PageHeader title="Qabul va yozilishlar" subtitle="Arizalarni guruhlarga joylang, yozilishlar tarixini kuzating" actions={<Button onClick={() => setAdding(true)}>+ Ariza</Button>} />
      <Tabs value={state.tab} onValueChange={(v) => setState({ tab: v })}>
        <TabsList><TabsTrigger value="queue">Qabul navbati {apps.data ? `(${apps.data.length})` : ""}</TabsTrigger><TabsTrigger value="history">Yozilishlar</TabsTrigger></TabsList>
        <TabsContent value="queue">
          <Panel><DataTable caption="Qabul navbati" columns={appColumns} rows={apps.data} loading={apps.isLoading} error={apps.error} onRetry={() => apps.refetch()} rowKey={(a) => a.id}
            empty={<EmptyState title="Navbat bo'sh" text="Barcha arizalar guruhlarga joylangan." />} /></Panel>
        </TabsContent>
        <TabsContent value="history" className="flex flex-col gap-3">
          <Toolbar><SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder="O'quvchi yoki guruh" /><FilterSelect label="Holat" value={state.status} onChange={(v) => setState({ status: v })} allLabel="Barcha holatlar" options={STATUS_OPTIONS} /></Toolbar>
          <Panel><DataTable caption="Yozilishlar" columns={enrollColumns} rows={enrollments.data?.filter((e) => !q || `${e.studentName} ${e.groupName}`.toLowerCase().includes(q))} loading={enrollments.isLoading} error={enrollments.error} rowKey={(e) => e.id} /></Panel>
        </TabsContent>
      </Tabs>
      {placing && <RegisterDrawer key={placing.id} open onClose={() => setPlacing(null)} onOpenStudent={(id) => { setPlacing(null); setState({ student: id }); }}
        prefill={{ lastName: first ?? "", firstName: rest.join(" "), phone: placing.phone, courseId: placing.courseId, applicationId: placing.id }} />}
      <ConfirmDialog open={!!rejecting} onClose={() => setRejecting(null)} title="Arizani yopish" description={`${rejecting?.fullName} arizasi navbatdan olib tashlanadi.`} confirmLabel="Yopish" pending={reject.isPending} onConfirm={() => reject.mutate(rejecting!.id)} />
      <NewApplication open={adding} onClose={() => setAdding(false)} />
      <StudentDrawer id={state.student || null} onClose={() => setState({ student: "" })} />
    </Page>
  );
}

function NewApplication({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: courses = [] } = useCourses();
  const [f, setF] = useState({ fullName: "", phone: "", courseId: "", preferredTime: "", source: "" });
  const m = useApiMutation(() => api.applications.create(f), { invalidate: ["applications"], success: "Ariza qo'shildi", onSuccess: () => { setF({ fullName: "", phone: "", courseId: "", preferredTime: "", source: "" }); onClose(); } });
  return (
    <Modal open={open} onClose={onClose} title="Yangi ariza" description="Hozircha mos guruh yo'q bo'lsa, ariza navbatga qo'yiladi."
      footer={<><Button variant="outline" onClick={onClose}>Bekor qilish</Button><Button disabled={!f.fullName || !f.phone || !f.courseId || m.isPending} onClick={() => m.mutate(undefined)}>Qo'shish</Button></>}>
      <Field label="F.I.Sh." required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label="Telefon" required><Input value={f.phone} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Kurs" required><FilterSelect label="Kurs" className="w-full" value={f.courseId} onChange={(v) => setF({ ...f, courseId: v })} options={courses.map((c) => ({ value: c.id, label: c.name }))} /></Field>
      <div className="grid gap-3 sm:grid-cols-2"><Field label="Qulay vaqt"><Input value={f.preferredTime} onChange={(e) => setF({ ...f, preferredTime: e.target.value })} /></Field><Field label="Manba"><Input value={f.source} placeholder="Instagram, tavsiya…" onChange={(e) => setF({ ...f, source: e.target.value })} /></Field></div>
    </Modal>
  );
}
