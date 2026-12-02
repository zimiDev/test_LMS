/**
 * Yozilishlar — every course enrollment and its last change. Lead/application intake is hidden for the pilot
 * (applications stay in the API and data); new students are registered from O'quvchilar, extra courses from the profile.
 */
import { Link } from "wouter";
import type { EnrollmentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, FilterSelect, Page, PageHeader, Panel, SearchInput, StatusBadge, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";

const STATUS_OPTIONS = [{ value: "active", label: "Faol" }, { value: "frozen", label: "Muzlatilgan" }, { value: "terminated", label: "To'xtatilgan" }, { value: "completed", label: "Tugatgan" }];
const ACTION = { enrolled: "Yozildi", transferred: "Ko'chirildi", frozen: "Muzlatildi", resumed: "Davom ettirildi", terminated: "To'xtatildi", completed: "Tugatdi", billing: "To'lov sharti o'zgardi" };

export default function EnrollmentsPage() {
  const [state, setState] = useUrlState({ status: "", q: "" });
  const enrollments = useApi(["enrollments", { status: state.status }], () => api.enrollments.list({ status: state.status }));
  const q = state.q.toLowerCase();
  const columns: Column<EnrollmentRow>[] = [
    { key: "s", header: "O'quvchi", cell: (e) => <Link href={`/students/${e.studentId}?tab=courses`} className="font-semibold hover:text-primary hover:underline">{e.studentName}</Link>, sortValue: (e) => e.studentName },
    { key: "c", header: "Kurs / guruh", cell: (e) => <span>{e.courseName}<span className="block text-xs text-muted-foreground">{e.groupName}</span></span> },
    { key: "d", header: "Boshlagan", cell: (e) => <span className="num">{fmt.date(e.startDate)}</span>, sortValue: (e) => e.startDate },
    { key: "st", header: "Holat", cell: (e) => <StatusBadge kind="enrollment" value={e.status} /> },
    { key: "l", header: "Oxirgi o'zgarish", cell: (e) => { const h = e.history.at(-1)!; return <span className="text-[13px]">{ACTION[h.action]} · {fmt.date(h.at)}{h.note && <span className="block text-xs text-muted-foreground">{h.note}</span>}</span>; }, sortValue: (e) => e.history.at(-1)?.at ?? "" },
  ];
  const rows = enrollments.data?.filter((e) => !q || `${e.studentName} ${e.groupName} ${e.courseName}`.toLowerCase().includes(q));
  return (
    <Page>
      <PageHeader title="Yozilishlar" subtitle={rows ? `${rows.length} ta yozilish · o'quvchi bir nechta kursga yozilishi mumkin` : undefined} />
      <Toolbar>
        <SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder="O'quvchi, kurs yoki guruh" />
        <FilterSelect label="Holat" value={state.status} onChange={(v) => setState({ status: v })} allLabel="Barcha holatlar" options={STATUS_OPTIONS} />
      </Toolbar>
      <Panel><DataTable caption="Yozilishlar" columns={columns} rows={rows} loading={enrollments.isLoading} error={enrollments.error} onRetry={() => enrollments.refetch()} rowKey={(e) => e.id} /></Panel>
    </Page>
  );
}
