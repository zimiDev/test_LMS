/**
 * Yozilishlar — every course enrollment and its last change. Lead/application intake is hidden for the pilot
 * (applications stay in the API and data); new students are registered from O'quvchilar, extra courses from the profile.
 */
import { Link } from "wouter";
import type { EnrollmentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, FilterSelect, Page, PageHeader, Panel, SearchInput, StatusBadge, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";

import { tl, tmap } from "@/lib/i18n";
const STATUS_OPTIONS = tmap([{ value: "active", label: "Faol" }, { value: "frozen", label: "Muzlatilgan" }, { value: "terminated", label: "To'xtatilgan" }, { value: "completed", label: "Tugatgan" }], ["label"]);
const ACTION = tmap({ enrolled: "Yozildi", transferred: "Ko'chirildi", frozen: "Muzlatildi", resumed: "Davom ettirildi", terminated: "To'xtatildi", completed: "Tugatdi", billing: "To'lov sharti o'zgardi" }, ["enrolled","transferred","frozen","resumed","terminated","completed","billing"]);

export default function EnrollmentsPage() {
  const [state, setState] = useUrlState({ status: "", q: "" });
  const enrollments = useApi(["enrollments", { status: state.status }], () => api.enrollments.list({ status: state.status }));
  const q = state.q.toLowerCase();
  const columns: Column<EnrollmentRow>[] = [
    { key: "s", header: tl("O'quvchi"), cell: (e) => <Link href={`/students/${e.studentId}?tab=courses`} className="font-semibold hover:text-primary hover:underline">{e.studentName}</Link>, sortValue: (e) => e.studentName },
    { key: "c", header: tl("Kurs / guruh"), cell: (e) => <span>{e.courseName}<span className="block text-xs text-muted-foreground">{e.groupName}</span></span> },
    { key: "d", header: tl("Boshlagan"), cell: (e) => <span className="num">{fmt.date(e.startDate)}</span>, sortValue: (e) => e.startDate },
    { key: "st", header: tl("Holat"), cell: (e) => <StatusBadge kind="enrollment" value={e.status} /> },
    { key: "l", header: tl("Oxirgi o'zgarish"), cell: (e) => { const h = e.history.at(-1)!; return <span className="text-[13px]">{ACTION[h.action]} · {fmt.date(h.at)}{h.note && <span className="block text-xs text-muted-foreground">{h.note}</span>}</span>; }, sortValue: (e) => e.history.at(-1)?.at ?? "" },
  ];
  const rows = enrollments.data?.filter((e) => !q || `${e.studentName} ${e.groupName} ${e.courseName}`.toLowerCase().includes(q));
  return (
    <Page>
      <PageHeader title={tl("Yozilishlar")} subtitle={rows ? tl("{0} ta yozilish · o'quvchi bir nechta kursga yozilishi mumkin", rows.length) : undefined} />
      <Toolbar>
        <SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder={tl("O'quvchi, kurs yoki guruh")} />
        <FilterSelect label={tl("Holat")} value={state.status} onChange={(v) => setState({ status: v })} allLabel={tl("Barcha holatlar")} options={STATUS_OPTIONS} />
      </Toolbar>
      <Panel><DataTable caption={tl("Yozilishlar")} columns={columns} rows={rows} loading={enrollments.isLoading} error={enrollments.error} onRetry={() => enrollments.refetch()} rowKey={(e) => e.id} /></Panel>
    </Page>
  );
}
