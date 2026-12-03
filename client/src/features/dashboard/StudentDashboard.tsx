import { Link } from "wouter";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";
import { EmptyState, ErrorState, Kpi, Page, PageHeader, Panel, Skeleton, fmt, shiftIso, todayIso } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { accountDueText } from "@/features/finance/components";

import { tl, tlx } from "@/lib/i18n";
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

  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Salom, {0}", user.fullName.split(" ")[1] ?? user.fullName)} subtitle={<span>{fmt.weekdayFirst(today)}</span>} />
      {progress.error ? <ErrorState error={progress.error} onRetry={() => progress.refetch()} /> : (
        <>
          <section aria-label={tl("Keyingi dars")} className="rounded-lg border-2 border-gold bg-card p-4">
            {lessons.isLoading ? <Skeleton className="h-12" /> : next ? (
              <>
                <Badge variant="gold">{tlx("Keyingi dars · {0}", next.date === today ? tl("bugun") : fmt.weekday(next.date))}</Badge>
                <b className="mt-2 block text-lg">{next.courseName} — {next.start}</b>
                <span className="text-[13px] text-muted-foreground">{next.roomName} · {next.teacherName}{next.topic ? ` · ${next.topic}` : ""}</span>
              </>
            ) : <span className="text-muted-foreground">{tl("Yaqin 2 haftada dars yo'q")}</span>}
          </section>
          <Link href="/my/payments" className="block rounded-lg border bg-card p-4 hover:border-primary/40" aria-label={tl("To'lovlarim")}>
            {!account.data ? <Skeleton className="h-10" /> : account.data.debt > 0 ? (
              <span className="flex flex-col gap-1">
                <span className="text-[13px] text-muted-foreground">{tl("To'lov")}</span>
                <b className={account.data.overdue > 0 ? "num text-xl text-destructive" : "num text-xl"}>{fmt.money(account.data.debt)}</b>
                <span className="text-[13px]">{account.data.overdue > 0 ? <span className="font-semibold text-destructive">{accountDueText(account.data)}</span> : account.data.nextDueDate ? <>{tl("To'lash muddati:")}{" "}<b>{fmt.date(account.data.nextDueDate)}</b></> : null}</span>
              </span>
            ) : (
              <span className="flex flex-col gap-1">
                <span className="text-[13px] text-muted-foreground">{tl("To'lov")}</span>
                <b className="text-success">{tlx("Qarzingiz yo'q{0}", account.data.credit > 0 && tl(" · avans {0}", fmt.money(account.data.credit)))}</b>
                {account.data.nextDueDate && <span className="text-[13px]">{tl("Keyingi to'lov:")}{" "}<b>{fmt.date(account.data.nextDueDate)}</b> · <span className="num">{fmt.money(account.data.nextDueAmount)}</span></span>}
              </span>
            )}
          </Link>
          <Kpi label={tl("Davomat")} value={p ? fmt.pct(att.length ? Math.round(att.reduce((a, b) => a + b, 0) / att.length) : null) : "…"} href="/my/attendance" />
          <Panel title={tl("Kurslarim")} actions={<Link href="/my/courses" className="text-[13px] font-semibold text-primary">{tl("Batafsil")}</Link>}>
            {!p ? <div className="p-4"><Skeleton /></div> : (
              <ul className="divide-y text-[13px]">{p.courses.filter((c) => c.enrollment.status !== "terminated").map((c) => (
                <li key={c.enrollment.id} className="flex items-center justify-between gap-2 px-4 py-3"><span><b>{c.courseName}</b><br /><span className="text-muted-foreground">{c.groupName} · {c.teacherName}</span></span><span className="num text-right text-xs text-muted-foreground">{tl("davomat {0}", fmt.pct(c.attendanceRate))}</span></li>
              ))}</ul>
            )}
          </Panel>
        </>
      )}
    </Page>
  );
}
