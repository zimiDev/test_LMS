/** Hisobotlar — academic and operational reports. Money reports live in /payments, /debts and /accounting. */
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ErrorState, FilterSelect, Page, PageHeader, PageLoading, Panel, Segmented, useUrlState } from "@/components/kit";
import { useBranches } from "@/features/shared/refs";
import { AdminReportView, BranchCharts, BranchDetail, BranchKpis, ExportButton, NetworkTable, TeacherReportView, branchRows } from "./views";

export default function ReportsPage() {
  const { can } = useAuth();
  if (can("reports.network")) return <NetworkReports />;
  if (can("reports.branch")) return <BranchPinnedReports />;
  return <TeacherReports />;
}

/** Administrator: daily operations or the branch's academic indicators. */
function BranchPinnedReports() {
  const [state, setState] = useUrlState({ view: "ops" });
  const toggle = <Segmented label="Hisobot turi" value={state.view as "ops" | "branch"} onChange={(v) => setState({ view: v })} options={[{ value: "ops", label: "Kundalik" }, { value: "branch", label: "Filial ko'rsatkichlari" }]} />;
  return state.view === "branch" ? <BranchReports toggle={toggle} /> : <AdminReports toggle={toggle} />;
}

function AdminReports({ toggle }: { toggle: React.ReactNode }) {
  const [state, setState] = useUrlState({ days: "30" });
  const r = useApi(["reports", "admin", state.days], () => api.reports.admin({ days: state.days }));
  return (
    <Page>
      <PageHeader title="Operatsion hisobotlar" subtitle="Ro'yxatdan o'tish, guruhlar bandligi va davomat"
        actions={<>{toggle}<Segmented label="Davr" value={state.days} onChange={(v) => setState({ days: v })} options={[{ value: "7", label: "7 kun" }, { value: "30", label: "30 kun" }, { value: "90", label: "90 kun" }]} />
          {r.data && <ExportButton file="operatsion-hisobot.xlsx" rows={[["Guruh", "O'quvchilar", "Sig'im", "Davomat %"], ...r.data.groups.map((g) => [g.name, g.enrolled, g.capacity, g.attendanceRate])]} />}</>} />
      {r.error ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : !r.data ? <PageLoading /> : <AdminReportView r={r.data} days={state.days} />}
    </Page>
  );
}

function BranchReports({ toggle }: { toggle: React.ReactNode }) {
  const [state, setState] = useUrlState({ months: "6" });
  const r = useApi(["reports", "branch", { months: state.months }], () => api.reports.branch({ months: state.months }));
  return (
    <Page>
      <PageHeader title="Filial hisobotlari" subtitle={r.data ? `${r.data.branchName} · o'quv va operatsion ko'rsatkichlar` : undefined} actions={<>{toggle}{r.data && <ExportButton file="filial-hisoboti.xlsx" rows={branchRows(r.data)} />}</>} />
      {r.error ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : !r.data ? <PageLoading /> : <><BranchKpis r={r.data} /><BranchCharts r={r.data} months={state.months} onMonths={(m) => setState({ months: m })} /><BranchDetail r={r.data} /></>}
    </Page>
  );
}

function NetworkReports() {
  const [state, setState] = useUrlState({ branch: "", months: "6" });
  const { data: branches = [] } = useBranches();
  const net = useApi(["reports", "network"], () => api.reports.network());
  const branch = useApi(["reports", "branch", { id: state.branch, months: state.months }], () => api.reports.branch({ branchId: state.branch, months: state.months }), { enabled: !!state.branch });
  return (
    <Page>
      <PageHeader title="Umumiy hisobotlar" subtitle="Barcha filiallar bo'yicha o'quv ko'rsatkichlari · davomat va baholar so'nggi 30 kun bo'yicha"
        actions={net.data && <ExportButton file="filiallar-taqqoslash.xlsx" rows={[["Filial", "Faol o'quvchilar", "Guruh bandligi %", "Davomat %", "O'rtacha baho", "Saqlanish %"], ...net.data.branches.map((b) => [b.branchName, b.activeStudents, b.groupOccupancy, b.attendanceRate, b.averageGrade, b.retention])]} />} />
      {net.error ? <ErrorState error={net.error} onRetry={() => net.refetch()} /> : !net.data ? <PageLoading /> : (
        <Panel title="Filiallar taqqoslash" actions={<span className="text-xs text-muted-foreground">Qatorni bosing — filial tafsilotlari</span>}><NetworkTable r={net.data} onPick={(id) => setState({ branch: id })} /></Panel>
      )}
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg">Filial tafsilotlari</h2>
        <FilterSelect label="Filial" value={state.branch} onChange={(v) => setState({ branch: v })} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></div>
      {!state.branch ? <p className="text-muted-foreground">Batafsil ko'rish uchun jadvaldagi filialni bosing yoki ro'yxatdan tanlang.</p> : branch.error ? <ErrorState error={branch.error} /> : !branch.data ? <PageLoading /> : <><BranchKpis r={branch.data} /><BranchCharts r={branch.data} months={state.months} onMonths={(m) => setState({ months: m })} /><BranchDetail r={branch.data} /></>}
    </Page>
  );
}

function TeacherReports() {
  const r = useApi(["reports", "teacher"], api.reports.teacher);
  return (
    <Page className="max-w-4xl">
      <PageHeader title="Natijalar" subtitle="Guruhlaringiz davomati va o'zlashtirishi" />
      {r.error ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : !r.data ? <PageLoading /> : <TeacherReportView r={r.data} />}
    </Page>
  );
}
