import { ErrorState, Page, PageHeader, PageLoading, Panel, StatusBadge, fmt } from "@/components/kit";
import { Materials } from "@/features/courses/CoursesPage";
import { useMyProgress } from "./useMyProgress";

import { tl, tlx } from "@/lib/i18n";
export default function MyCoursesPage() {
  const p = useMyProgress();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Kurslarim")} subtitle={tl("Guruh, ustoz va o'quv materiallari")} />
      {p.data.courses.map((c) => (
        <Panel key={c.enrollment.id} title={c.courseName} actions={<StatusBadge kind="enrollment" value={c.enrollment.status} />} bodyClassName="flex flex-col gap-3 p-4">
          <p className="text-[13px] text-muted-foreground">{tlx("{0} · Ustoz: {1} · {2} dan", c.groupName, c.teacherName, fmt.date(c.enrollment.startDate))}</p>
          {c.enrollment.status !== "terminated" && <Materials courseId={c.enrollment.courseId} canAdd={false} />}
        </Panel>
      ))}
    </Page>
  );
}
