import { ErrorState, Kpi, Page, PageHeader, PageLoading, Panel, fmt } from "@/components/kit";
import { AttendanceHistoryTable } from "@/features/attendance/AttendanceHistory";
import { useMyProgress } from "./useMyProgress";

import { tl } from "@/lib/i18n";
export default function MyAttendancePage() {
  const p = useMyProgress();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  const a = p.data.attendance;
  const counted = a.filter((x) => x.mark !== "excused");
  const rate = counted.length ? Math.round((counted.filter((x) => x.mark === "present" || x.mark === "late").length / counted.length) * 100) : null;
  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Davomat tarixi")} />
      <div className="grid grid-cols-3 gap-3"><Kpi label={tl("Davomat")} value={fmt.pct(rate)} /><Kpi label={tl("Kechikishlar")} value={a.filter((x) => x.mark === "late").length} /><Kpi label={tl("Qoldirilgan")} value={a.filter((x) => x.mark === "absent").length} /></div>
      <Panel><AttendanceHistoryTable rows={a} /></Panel>
    </Page>
  );
}
