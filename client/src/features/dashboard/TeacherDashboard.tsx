import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";
import { EmptyState, ErrorState, Page, PageHeader, Panel, Skeleton, fmt, shiftIso, todayIso } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function LessonCard({ l, highlight }: { l: LessonRow; highlight?: boolean }) {
  const now = new Date().toTimeString().slice(0, 5);
  const started = l.date < todayIso() || l.start <= now;
  const badge = l.status === "cancelled" ? <Badge variant="destructive">Bekor qilindi</Badge>
    : l.attendanceTaken ? <Badge variant="success">Kiritildi</Badge>
    : started ? <Badge variant="warning">Davomat yo'q</Badge> : highlight ? <Badge variant="gold">Keyingi</Badge> : null;
  return (
    <Link href={`/lessons/${l.id}`} className={cn("flex items-center gap-3 rounded-lg border bg-card p-4 hover:border-primary/40", highlight && "border-2 border-gold")}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><b className="num text-[15px]">{l.start}–{l.end}</b>{badge}</div>
        <b className="mt-0.5 block text-base">{l.courseName}</b>
        <span className="text-[13px] text-muted-foreground">{l.groupName} · {l.roomName} · {l.studentCount} o'quvchi</span>
        {l.topic && <span className="mt-1 block truncate text-[13px]">Mavzu: {l.topic}</span>}
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

export default function TeacherDashboard() {
  const { user } = useSession();
  const today = todayIso();
  const lessons = useApi(["lessons", "teacher-week", today], () => api.lessons.list({ from: shiftIso(today, -7), to: shiftIso(today, 7) }));
  const report = useApi(["reports", "teacher"], api.reports.teacher);
  const now = new Date().toTimeString().slice(0, 5);
  const all = lessons.data ?? [];
  const todays = all.filter((l) => l.date === today);
  const next = all.find((l) => l.status === "scheduled" && (l.date > today || (l.date === today && l.start > now)));
  const missing = all.filter((l) => l.status !== "cancelled" && !l.attendanceTaken && (l.date < today || (l.date === today && l.end <= now)));
  const upcoming = all.filter((l) => l.date > today && l.status === "scheduled").slice(0, 5);

  return (
    <Page className="max-w-3xl">
      <PageHeader title={`Salom, ${user.fullName.split(" ")[1] ?? user.fullName}`} subtitle={<span>{fmt.weekdayFirst(today)}</span>} />
      {lessons.error ? <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} /> : lessons.isLoading ? <div className="flex flex-col gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div> : (
        <>
          {missing.length > 0 && (
            <div role="status" className="rounded-md bg-warning-soft px-4 py-3 text-[13px] text-warning"><b>{missing.length} ta dars</b> uchun davomat kiritilmagan: {missing.slice(0, 3).map((l) => <Link key={l.id} href={`/lessons/${l.id}`} className="ml-1 font-semibold underline">{fmt.date(l.date)} {l.groupName}</Link>)}</div>
          )}
          <section aria-label="Bugungi darslar" className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold">Bugungi darslar</h2>
            {todays.length ? todays.map((l) => <LessonCard key={l.id} l={l} highlight={next?.id === l.id} />) : <div className="rounded-lg border bg-card"><EmptyState title="Bugun darsingiz yo'q" text={next ? `Keyingi dars: ${fmt.dayLong(next.date)}, ${next.start} — ${next.groupName}` : undefined} /></div>}
          </section>
          {upcoming.length > 0 && (
            <Panel title="Keyingi kunlar">
              <ul className="divide-y text-[13px]">{upcoming.map((l) => <li key={l.id}><Link href={`/lessons/${l.id}`} className="flex justify-between gap-2 px-4 py-3 hover:bg-muted"><span><b>{l.groupName}</b> · {l.roomName}</span><span className="text-muted-foreground">{fmt.relative(l.date)}, {l.start}</span></Link></li>)}</ul>
            </Panel>
          )}
        </>
      )}
      {report.data && report.data.atRisk.length > 0 && (
        <Panel title="E'tibor talab qiladi" actions={<Link href="/reports" className="text-[13px] font-semibold text-primary">Barchasi</Link>}>
          <ul className="divide-y text-[13px]">{report.data.atRisk.slice(0, 5).map((s) => <li key={s.studentId + s.groupName} className="px-4 py-3"><b>{s.name}</b> · {s.groupName}<br /><span className="text-warning">{s.reason}</span></li>)}</ul>
        </Panel>
      )}
    </Page>
  );
}
