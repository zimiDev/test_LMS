/**
 * Manager: operations across all branches — combined numbers by default, one branch with the filter.
 * No money anywhere on this screen or its API calls.
 */
import { Link, useLocation } from "wouter";
import { AlertTriangle, ClipboardCheck } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, EmptyState, ErrorState, FilterSelect, Kpi, KpiRow, Page, PageHeader, Panel, Skeleton, StatusBadge, fmt, todayIso, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { NetworkTable } from "@/features/reports/views";
import { useBranches } from "@/features/shared/refs";

export default function ManagerDashboard() {
  const [, navigate] = useLocation();
  const [s, set] = useUrlState({ branch: "" });
  const { data: branches = [] } = useBranches();
  const net = useApi(["reports", "network"], () => api.reports.network());
  const ops = useApi(["dashboards", "admin", s.branch], () => api.dashboards.admin({ branchId: s.branch }), { refetchInterval: 60_000 });
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? "";
  const one = s.branch ? net.data?.branches.find((b) => b.branchId === s.branch) : undefined;
  const students = s.branch ? one?.activeStudents : net.data?.totals.activeStudents;
  const attendance = s.branch ? one?.attendanceRate : net.data?.totals.attendanceRate;
  const columns: Column<LessonRow>[] = [
    { key: "t", header: "Vaqt", cell: (l) => <span className="num font-semibold">{l.start}–{l.end}</span> },
    { key: "g", header: "Dars", cell: (l) => <span><b>{l.courseName}</b><br /><span className="text-muted-foreground">{l.groupName}{!s.branch && ` · ${branchName(l.branchId)}`}</span></span> },
    { key: "u", header: "Ustoz", cell: (l) => l.teacherName },
    { key: "r", header: "Xona", cell: (l) => l.roomName },
    { key: "s", header: "Holat", cell: (l) => l.attendanceTaken ? <StatusBadge kind="lesson" value="done" /> : <StatusBadge kind="lesson" value={l.status} /> },
  ];
  return (
    <Page>
      <PageHeader title="Bosh sahifa" subtitle={`${s.branch ? `${branchName(s.branch)} filiali` : "Barcha filiallar"} · ${fmt.dayLong(todayIso())}`}
        actions={<>
          <FilterSelect label="Filial" value={s.branch} onChange={(v) => set({ branch: v })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} />
          <Button asChild variant="outline"><Link href={s.branch ? `/reports?branch=${s.branch}` : "/reports"}>Hisobotlar</Link></Button>
        </>} />
      {net.error ? <ErrorState error={net.error} onRetry={() => net.refetch()} /> : (
        <KpiRow>
          <Kpi label="Faol o'quvchilar" value={students ?? "…"} href={s.branch ? `/students?branch=${s.branch}` : "/students"} />
          <Kpi label="Davomat (30 kun)" value={net.data ? fmt.pct(attendance) : "…"} />
          <Kpi label="Bugungi darslar" value={ops.data?.todayLessons.length ?? "…"} href={s.branch ? `/timetable?branch=${s.branch}` : "/timetable"} />
          <Kpi label="Davomat kiritilmagan" value={ops.data?.missingAttendance.length ?? "…"} tone={ops.data?.missingAttendance.length ? "warning" : undefined} />
        </KpiRow>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Bugungi darslar">
            <DataTable caption="Bugungi darslar" columns={columns} rows={ops.data?.todayLessons} loading={ops.isLoading} rowKey={(l) => l.id} onRowClick={(l) => navigate(`/lessons/${l.id}`)} empty={<EmptyState title="Bugun dars yo'q" />} pageSize={15} />
          </Panel>
          {!s.branch && (
            <Panel title="Filiallar taqqoslash" actions={<span className="text-xs text-muted-foreground">Qatorni bosing — shu filial</span>}>
              {net.data ? <NetworkTable r={net.data} onPick={(id) => set({ branch: id })} /> : <div className="p-4"><Skeleton /></div>}
            </Panel>
          )}
        </div>
        <Panel title="Diqqat talab qiladi">
          {!ops.data ? <div className="flex flex-col gap-3 p-4"><Skeleton /><Skeleton className="w-2/3" /></div> : (
            <ul className="divide-y text-[13px]">
              {ops.data.conflicts.slice(0, 5).map((c) => <li key={c.a.id + c.b.id} className="flex gap-2.5 px-4 py-3"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden /><span><b className="text-destructive">To'qnashuv</b><br />{c.a.groupName} va {c.b.groupName}<br /><span className="text-muted-foreground">{fmt.weekdayFirst(c.a.date)}, {c.a.start}</span></span></li>)}
              {ops.data.missingAttendance.slice(0, 6).map((l) => <li key={l.id}><Link href={`/lessons/${l.id}`} className="flex gap-2.5 px-4 py-3 hover:bg-muted"><ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden /><span><b>Davomat kiritilmagan</b><br />{l.groupName} · {l.teacherName}<br /><span className="text-muted-foreground">{fmt.date(l.date)}, {l.start}</span></span></Link></li>)}
              {!ops.data.conflicts.length && !ops.data.missingAttendance.length && <li><EmptyState title="Hammasi joyida" /></li>}
            </ul>
          )}
        </Panel>
      </div>
    </Page>
  );
}
