import { DataTable, ErrorState, Kpi, Page, PageHeader, PageLoading, Panel, StatusBadge, fmt } from "@/components/kit";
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
      <Panel><DataTable caption="Davomat tarixi" rows={a} rowKey={(x) => x.date + x.courseName} pageSize={20} columns={[
        { key: "d", header: "Sana", cell: (x) => fmt.date(x.date) }, { key: "c", header: "Kurs", cell: (x) => x.courseName }, { key: "t", header: "Mavzu", cell: (x) => x.topic || "—" }, { key: "m", header: "Holat", cell: (x) => <StatusBadge kind="mark" value={x.mark} /> },
      ]} /></Panel>
    </Page>
  );
}
