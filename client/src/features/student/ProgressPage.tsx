import { ErrorState, Kpi, Page, PageHeader, PageLoading, Panel, StatusBadge, fmt } from "@/components/kit";
import { useMyProgress } from "./useMyProgress";

export default function ProgressPage() {
  const p = useMyProgress();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Baholar va o'zlashtirish" subtitle="12 ballik tizim" />
      {p.data.courses.map((c) => (
        <Panel key={c.enrollment.id} title={c.courseName} actions={<StatusBadge kind="enrollment" value={c.enrollment.status} />}>
          <div className="grid grid-cols-2 gap-3 p-4"><Kpi label="O'rtacha baho" value={fmt.grade(c.averageGrade)} /><Kpi label="Davomat" value={fmt.pct(c.attendanceRate)} /></div>
          <p className="px-4 text-[13px] text-muted-foreground">{c.groupName} · {c.teacherName}</p>
          {c.grades.length ? (
            <table className="mt-2 w-full text-[13px]"><caption className="sr-only">{c.courseName} baholari</caption>
              <thead><tr className="border-t bg-muted text-left text-xs text-muted-foreground"><th className="px-4 py-2">Sana</th><th className="px-4 py-2">Mavzu</th><th className="px-4 py-2 text-right">Baho</th></tr></thead>
              <tbody>{c.grades.map((g) => <tr key={g.date} className="border-t"><td className="num px-4 py-2">{fmt.date(g.date)}</td><td className="px-4 py-2">{g.topic || "—"}</td><td className="num px-4 py-2 text-right font-bold">{g.value}</td></tr>)}</tbody>
            </table>
          ) : <p className="px-4 py-3 text-[13px] text-muted-foreground">Hali baho qo'yilmagan.</p>}
        </Panel>
      ))}
    </Page>
  );
}
