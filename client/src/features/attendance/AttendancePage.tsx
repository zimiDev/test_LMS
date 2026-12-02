/**
 * Davomat — the teacher's whole workspace in the pilot.
 * Today's lessons and lessons still missing attendance, nothing else: pick a lesson, mark, save.
 * The API returns only lessons assigned to the signed-in teacher.
 */
import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";
import { EmptyState, ErrorState, Page, PageHeader, Skeleton, fmt, shiftIso, todayIso } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { tl, tlx } from "@/lib/i18n";
const nowHm = () => new Date().toTimeString().slice(0, 5);

function LessonCard({ l, showDate }: { l: LessonRow; showDate?: boolean }) {
  const today = todayIso();
  const started = l.date < today || l.start <= nowHm();
  const cancelled = l.status === "cancelled";
  const badge = cancelled ? <Badge variant="destructive">{tl("Bekor qilingan")}</Badge>
    : l.attendanceTaken ? <Badge variant="success">{tl("Saqlangan")}</Badge>
    : started ? <Badge variant="warning">{tl("Kiritilmagan")}</Badge> : <Badge variant="secondary">{tlx("{0} da boshlanadi", l.start)}</Badge>;
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><b className="num text-[15px]">{showDate && `${fmt.relative(l.date)}, `}{l.start}–{l.end}</b>{badge}</div>
        <b className="mt-0.5 block truncate text-base">{l.groupName}</b>
        <span className="line-clamp-2 block text-[13px] text-muted-foreground">{tlx("{0} · {1} · {2} o'quvchi", l.courseName, l.roomName, l.studentCount)}</span>
      </div>
      {started && !cancelled && <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-primary">{l.attendanceTaken ? tl("Ochish") : tl("Davomat")}<ChevronRight className="h-5 w-5" aria-hidden /></span>}
    </>
  );
  const cls = "flex min-h-[76px] items-center gap-3 rounded-lg border bg-card p-4";
  return started && !cancelled
    ? <Link href={`/lessons/${l.id}`} className={cn(cls, "hover:border-primary/50", !l.attendanceTaken && "border-warning/60")}>{body}</Link>
    : <div className={cn(cls, "opacity-75")} aria-disabled>{body}</div>;
}

export default function AttendancePage() {
  const { user } = useSession();
  const today = todayIso();
  const from = shiftIso(today, -7);
  const lessons = useApi(["lessons", "teacher", from, today], () => api.lessons.list({ from, to: today, teacherId: user.personId ?? "" }), { refetchInterval: 60_000 });
  const all = lessons.data ?? [];
  const todays = all.filter((l) => l.date === today);
  const missing = all.filter((l) => l.date < today && l.status !== "cancelled" && !l.attendanceTaken).reverse();
  const recent = all.filter((l) => l.date < today && l.attendanceTaken).reverse().slice(0, 5);

  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Davomat")} subtitle={fmt.weekdayFirst(today)} />
      {lessons.error ? <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} /> : lessons.isLoading ? <div className="flex flex-col gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /></div> : (
        <>
          <section aria-labelledby="today-h" className="flex flex-col gap-2">
            <h2 id="today-h" className="text-[15px] font-bold">{tl("Bugungi darslar")}</h2>
            {todays.length ? todays.map((l) => <LessonCard key={l.id} l={l} />) : <div className="rounded-lg border bg-card"><EmptyState title={tl("Bugun darsingiz yo'q")} /></div>}
          </section>
          {missing.length > 0 && (
            <section aria-labelledby="missing-h" className="flex flex-col gap-2">
              <h2 id="missing-h" className="text-[15px] font-bold text-warning">{tlx("Davomat kiritilmagan ({0})", missing.length)}</h2>
              {missing.map((l) => <LessonCard key={l.id} l={l} showDate />)}
            </section>
          )}
          {recent.length > 0 && (
            <section aria-labelledby="recent-h" className="flex flex-col gap-2">
              <h2 id="recent-h" className="text-[15px] font-bold text-muted-foreground">{tl("Yaqinda saqlangan")}</h2>
              {recent.map((l) => <LessonCard key={l.id} l={l} showDate />)}
            </section>
          )}
        </>
      )}
    </Page>
  );
}
