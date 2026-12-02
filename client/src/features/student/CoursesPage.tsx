import { Link } from "wouter";
import { CalendarDays } from "lucide-react";
import { ErrorState, Page, PageHeader, PageLoading, Panel, StatusBadge, WEEKDAYS, fmt } from "@/components/kit";
import { useMyProgress } from "./useMyProgress";

import { tl, tlx } from "@/lib/i18n";
/** Kurslarim: each course with its group, teacher, start date and weekly schedule (read-only). */
export default function MyCoursesPage() {
  const p = useMyProgress();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Kurslarim")} subtitle={tl("Guruh, ustoz va dars jadvali")} />
      {p.data.courses.map((c) => (
        <Panel key={c.enrollment.id} title={c.courseName} actions={<StatusBadge kind="enrollment" value={c.enrollment.status} />} bodyClassName="flex flex-col gap-3 p-4">
          <p className="text-[13px] text-muted-foreground">{tlx("{0} · Ustoz: {1} · {2} dan", c.groupName, c.teacherName, fmt.date(c.enrollment.startDate))}</p>
          {c.schedule && c.enrollment.status !== "terminated" && c.enrollment.status !== "completed" && (
            <Link href="/timetable" className="flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-[14px] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="num flex-1">{c.schedule.days.map((d) => WEEKDAYS[d - 1]).join(", ")} · {c.schedule.start}–{c.schedule.end} · {c.schedule.roomName}</span>
              <span className="text-[13px] font-medium text-primary">{tl("Dars jadvali")}</span>
            </Link>
          )}
        </Panel>
      ))}
    </Page>
  );
}
