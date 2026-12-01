import { useLocation } from "wouter";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, EmptyState, Page, PageHeader, Panel, Segmented, StatusBadge, Toolbar, fmt, shiftIso, todayIso, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Mode = "day" | "missing";

export default function AttendancePage() {
  const [, navigate] = useLocation();
  const [state, setState] = useUrlState({ date: todayIso(), mode: "day" });
  const from = state.mode === "missing" ? shiftIso(todayIso(), -7) : state.date;
  const to = state.mode === "missing" ? todayIso() : state.date;
  const lessons = useApi(["lessons", { from, to }], () => api.lessons.list({ from, to }));
  const now = new Date().toTimeString().slice(0, 5);
  const started = (l: LessonRow) => l.date < todayIso() || (l.date === todayIso() && l.start <= now);
  const rows = (lessons.data ?? []).filter((l) => l.status !== "cancelled" || state.mode === "day").filter((l) => state.mode === "day" || (!l.attendanceTaken && started(l) && l.status !== "cancelled"));
  const columns: Column<LessonRow>[] = [
    ...(state.mode === "missing" ? [{ key: "d", header: "Sana", cell: (l: LessonRow) => fmt.date(l.date) }] : []),
    { key: "t", header: "Vaqt", cell: (l) => <span className="num font-semibold">{l.start}–{l.end}</span> },
    { key: "g", header: "Guruh", cell: (l) => <span><b>{l.groupName}</b><br /><span className="text-xs text-muted-foreground">{l.courseName}</span></span> },
    { key: "te", header: "Ustoz", cell: (l) => l.teacherName },
    { key: "r", header: "Xona", cell: (l) => l.roomName },
    { key: "s", header: "Davomat", cell: (l) => l.status === "cancelled" ? <StatusBadge kind="lesson" value="cancelled" /> : l.attendanceTaken ? <Badge variant="success">Kiritildi</Badge> : started(l) ? <Badge variant="warning">Kiritilmagan</Badge> : <Badge variant="secondary">Dars boshlanmagan</Badge> },
    { key: "x", header: <span className="sr-only">Amal</span>, align: "right", cell: (l) => l.status !== "cancelled" && started(l) ? <Button size="sm" variant={l.attendanceTaken ? "ghost" : "default"} onClick={() => navigate(`/lessons/${l.id}`)}>{l.attendanceTaken ? "Ko'rish" : "Kiritish"}</Button> : null },
  ];
  return (
    <Page>
      <PageHeader title="Davomat" subtitle="Darsni tanlang va davomatni kiriting" />
      <Toolbar>
        <Segmented<Mode> label="Ko'rinish" value={state.mode as Mode} onChange={(v) => setState({ mode: v })} options={[{ value: "day", label: "Kun bo'yicha" }, { value: "missing", label: "Kiritilmaganlar (7 kun)" }]} />
        {state.mode === "day" && <><Button variant="outline" size="sm" onClick={() => setState({ date: shiftIso(state.date, -1) })} aria-label="Oldingi kun">←</Button><Input type="date" value={state.date} onChange={(e) => setState({ date: e.target.value })} className="h-9 w-auto" aria-label="Sana" /><Button variant="outline" size="sm" onClick={() => setState({ date: shiftIso(state.date, 1) })} aria-label="Keyingi kun">→</Button></>}
      </Toolbar>
      <Panel><DataTable caption="Darslar" columns={columns} rows={lessons.data ? rows : undefined} loading={lessons.isLoading} error={lessons.error} onRetry={() => lessons.refetch()} rowKey={(l) => l.id}
        onRowClick={(l) => started(l) && l.status !== "cancelled" && navigate(`/lessons/${l.id}`)} empty={<EmptyState title={state.mode === "missing" ? "Hamma davomat kiritilgan" : "Bu kunda dars yo'q"} />} /></Panel>
    </Page>
  );
}
