import { ErrorState, Kpi, Page, PageHeader, PageLoading, Panel, fmt } from "@/components/kit";
import { AttendanceHistoryTable } from "@/features/attendance/AttendanceHistory";
import { useMyProgress } from "./useMyProgress";

export default function MyAttendancePage() {
  const p = useMyProgress();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  const a = p.data.attendance;
  const counted = a.filter((x) => x.mark !== "excused");
  const rate = counted.length ? Math.round((counted.filter((x) => x.mark === "present" || x.mark === "late").length / counted.length) * 100) : null;
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Davomat tarixi" />
      <div className="grid grid-cols-3 gap-3"><Kpi label="Davomat" value={fmt.pct(rate)} /><Kpi label="Kechikishlar" value={a.filter((x) => x.mark === "late").length} /><Kpi label="Qoldirilgan" value={a.filter((x) => x.mark === "absent").length} /></div>
      <Panel><AttendanceHistoryTable rows={a} /></Panel>
    </Page>
  );
}
