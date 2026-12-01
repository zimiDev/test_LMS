import { Link } from "wouter";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";
import { EmptyState, ErrorState, Kpi, Page, PageHeader, Panel, Skeleton, fmt, shiftIso, todayIso } from "@/components/kit";
import { Badge } from "@/components/ui/badge";

export default function StudentDashboard() {
  const { user } = useSession();
  const today = todayIso();
  const progress = useApi(["students", user.personId, "progress"], () => api.students.progress(user.personId!));
  const lessons = useApi(["lessons", "student-next", today], () => api.lessons.list({ from: today, to: shiftIso(today, 14), status: "scheduled" }));
  const account = useApi(["accounts", "me"], api.finance.myAccount);
  const now = new Date().toTimeString().slice(0, 5);
  const next = lessons.data?.find((l) => l.date > today || l.end > now);
  const p = progress.data;
  const att = p ? p.courses.map((c) => c.attendanceRate).filter((x): x is number => x !== null) : [];
  const grades = p ? p.courses.map((c) => c.averageGrade).filter((x): x is number => x !== null) : [];
  const due = p?.homework.filter((h) => h.due >= today).slice(0, 4) ?? [];

  return (
    <Page className="max-w-3xl">
      <PageHeader title={`Salom, ${user.fullName.split(" ")[1] ?? user.fullName}`} subtitle={<span>{fmt.weekdayFirst(today)}</span>} />
      {progress.error ? <ErrorState error={progress.error} onRetry={() => progress.refetch()} /> : (
        <>
          <section aria-label="Keyingi dars" className="rounded-lg border-2 border-gold bg-card p-4">
            {lessons.isLoading ? <Skeleton className="h-12" /> : next ? (
              <>
                <Badge variant="gold">Keyingi dars · {next.date === today ? "bugun" : fmt.weekday(next.date)}</Badge>
                <b className="mt-2 block text-lg">{next.courseName} — {next.start}</b>
                <span className="text-[13px] text-muted-foreground">{next.roomName} · {next.teacherName}{next.topic ? ` · ${next.topic}` : ""}</span>
              </>
            ) : <span className="text-muted-foreground">Yaqin 2 haftada dars yo'q</span>}
          </section>
          <Link href="/my/payments" className="block rounded-lg border bg-card p-4 hover:border-primary/40" aria-label="To'lovlarim">
            {!account.data ? <Skeleton className="h-10" /> : account.data.debt > 0 ? (
              <span className="flex flex-col gap-1">
                <span className="text-[13px] text-muted-foreground">To'lov</span>
                <b className={account.data.overdue > 0 ? "num text-xl text-destructive" : "num text-xl"}>{fmt.money(account.data.debt)}</b>
                <span className="text-[13px]">{account.data.overdue > 0 ? <span className="font-semibold text-destructive">Muddati {account.data.overdueDays} kun o'tgan</span> : account.data.nextDueDate ? <>To'lash muddati: <b>{fmt.date(account.data.nextDueDate)}</b></> : null}</span>
              </span>
            ) : (
              <span className="flex flex-col gap-1">
                <span className="text-[13px] text-muted-foreground">To'lov</span>
                <b className="text-success">Qarzingiz yo'q{account.data.credit > 0 && ` · avans ${fmt.money(account.data.credit)}`}</b>
                {account.data.nextDueDate && <span className="text-[13px]">Keyingi to'lov: <b>{fmt.date(account.data.nextDueDate)}</b> · <span className="num">{fmt.money(account.data.nextDueAmount)}</span></span>}
              </span>
            )}
          </Link>
          <div className="grid grid-cols-2 gap-3">
            <Kpi label="Davomat" value={p ? fmt.pct(att.length ? Math.round(att.reduce((a, b) => a + b, 0) / att.length) : null) : "…"} href="/my/attendance" />
            <Kpi label="O'rtacha baho" value={p ? fmt.grade(grades.length ? Math.round((grades.reduce((a, b) => a + b, 0) / grades.length) * 10) / 10 : null) : "…"} href="/my/progress" />
          </div>
          <Panel title="Uy vazifalari" actions={<Link href="/my/homework" className="text-[13px] font-semibold text-primary">Barchasi</Link>}>
            {!p ? <div className="p-4"><Skeleton /></div> : due.length ? (
              <ul className="divide-y text-[13px]">{due.map((h) => <li key={h.lessonId} className="px-4 py-3"><b>{h.courseName}</b> · <span className="text-muted-foreground">{fmt.date(h.due)} gacha</span><br />{h.text}</li>)}</ul>
            ) : <EmptyState title="Bajarilishi kerak uy vazifasi yo'q" />}
          </Panel>
          <Panel title="Kurslarim" actions={<Link href="/my/courses" className="text-[13px] font-semibold text-primary">Materiallar</Link>}>
            {!p ? <div className="p-4"><Skeleton /></div> : (
              <ul className="divide-y text-[13px]">{p.courses.filter((c) => c.enrollment.status !== "terminated").map((c) => (
                <li key={c.enrollment.id} className="flex items-center justify-between gap-2 px-4 py-3"><span><b>{c.courseName}</b><br /><span className="text-muted-foreground">{c.groupName} · {c.teacherName}</span></span><span className="num text-right">{fmt.grade(c.averageGrade)}<br /><span className="text-xs text-muted-foreground">{fmt.pct(c.attendanceRate)}</span></span></li>
              ))}</ul>
            )}
          </Panel>
        </>
      )}
    </Page>
  );
}
