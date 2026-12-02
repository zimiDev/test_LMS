/**
 * Administrator — the daily workspace. Top: the four things done all day (big buttons).
 * Then a one-line status strip, today's lessons, and the payment work split into
 * overdue / due today / upcoming, each with a direct "To'lov" button. No company-wide money analytics.
 */
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertTriangle, CalendarDays, DoorOpen, TrendingDown, UserPlus, Wallet } from "lucide-react";
import type { DebtRow, LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth, useSession } from "@/app/auth";
import { DataTable, EmptyState, ErrorState, Money, Page, Panel, Segmented, Skeleton, StatusBadge, fmt, todayIso, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PaymentDialog, dueText } from "@/features/finance/components";
import { useNames } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

import { tl, tlx } from "@/lib/i18n";
type PayTab = "overdue" | "today" | "upcoming";

function QuickAction({ href, icon: Icon, label, hint, primary, count, onClick }: { href?: string; icon: typeof Wallet; label: string; hint: string; primary?: boolean; count?: number; onClick?: () => void }) {
  const cls = cn("relative flex min-h-[64px] items-center gap-2.5 rounded-lg border px-3 py-3 text-left transition-colors sm:gap-3 sm:px-4", primary ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:border-primary/50 hover:bg-accent/40");
  const body = (<>
    <Icon className={cn("h-6 w-6 shrink-0", !primary && "text-primary")} aria-hidden />
    <span className="min-w-0 flex-1"><b className="block break-words text-[15px] leading-5">{label}</b><span className={cn("line-clamp-2 block text-xs", primary ? "text-primary-foreground/80" : "text-muted-foreground")}>{hint}</span></span>
    {!!count && <span className="num absolute -right-1.5 -top-1.5 rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground shadow-sm">{count}</span>}
  </>);
  return onClick ? <button type="button" onClick={onClick} className={cls}>{body}</button> : <Link href={href!} className={cls}>{body}</Link>;
}

function Counter({ label, value, href, tone }: { label: string; value: React.ReactNode; href: string; tone?: "danger" | "warning" }) {
  return (
    <Link href={href} className="flex min-w-[130px] flex-1 flex-col rounded-md px-3 py-2 hover:bg-muted">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("num text-lg font-bold leading-6", tone === "danger" && "text-destructive", tone === "warning" && "text-warning")}>{value}</span>
    </Link>
  );
}

function PayList({ rows, onPay, empty }: { rows: DebtRow[]; onPay: (id: string) => void; empty: string }) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y text-[13px]">
      {rows.map((r) => (
        <li key={r.studentId} className="flex items-center gap-3 px-4 py-2.5">
          <span className="min-w-0 flex-1">
            <Link href={`/students/${r.studentId}?tab=money`} className="block truncate font-bold hover:text-primary hover:underline">{r.studentName}</Link>
            <span className="block truncate text-xs text-muted-foreground">{r.courses || r.groups} · <span className={r.overdueDays ? "font-semibold text-destructive" : ""}>{dueText(r.oldestDueDate, r.overdueDays)}</span>{r.partial && tl(" · qisman")}</span>
          </span>
          <Money value={r.overdue || r.debt || r.nextDueAmount} tone={r.overdue ? "debt" : undefined} className="text-[13px]" />
          <Button size="sm" onClick={() => onPay(r.studentId)}>{tl("To'lov")}</Button>
        </li>
      ))}
    </ul>
  );
}

export default function AdminDashboard() {
  const { user } = useSession();
  const { can } = useAuth();
  const names = useNames();
  const [, navigate] = useLocation();
  const { data, isLoading, error, refetch } = useApi(["dashboards", "admin"], () => api.dashboards.admin(), { refetchInterval: 60_000 });
  const [paying, setPaying] = useState<string | null | undefined>(undefined);
  const [tab, setTab] = useState<PayTab>("overdue");
  const now = new Date().toTimeString().slice(0, 5);
  const fin = data?.finance;
  const attention = data?.conflicts.length ?? 0;

  const lessonColumns: Column<LessonRow>[] = [
    { key: "time", header: tl("Vaqt"), cell: (l) => <span className="num font-semibold">{l.start}–{l.end}</span> },
    { key: "group", header: tl("Guruh"), cell: (l) => <span><b>{l.groupName}</b><span className="block text-xs text-muted-foreground">{l.courseName}</span></span> },
    { key: "teacher", header: tl("Ustoz · xona"), cell: (l) => <span>{l.teacherName}<span className="block text-xs text-muted-foreground">{tlx("{0} · {1} o'quvchi", l.roomName, l.studentCount)}</span></span> },
    { key: "state", header: tl("Holat"), cell: (l) => l.status === "cancelled" ? <StatusBadge kind="lesson" value="cancelled" /> : l.start <= now && now < l.end ? <Badge variant="gold">{tl("Hozir")}</Badge> : l.end <= now ? <Badge variant="secondary">{tl("Tugadi")}</Badge> : <StatusBadge kind="lesson" value="scheduled" /> },
  ];

  return (
    <Page className="gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[13px] font-semibold text-muted-foreground">{tl("{0} filiali", names.branch(user.branchId))}</p><h1 className="text-[22px] leading-8 md:text-[26px]">{tlx("Bugun, {0}", fmt.dayLong(todayIso()))}</h1></div>
      </header>

      <nav aria-label={tl("Tezkor amallar")} className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {can("students.write") && <QuickAction primary href="/students?new=1" icon={UserPlus} label={tl("Yangi o'quvchi")} hint={tl("Ro'yxatga olish va kursga yozish")} />}
        {can("payments.write") && <QuickAction primary onClick={() => setPaying(null)} icon={Wallet} label={tl("To'lov qabul qilish")} hint={tl("O'quvchini toping — 3 qadam")} />}
        <QuickAction href="/timetable" icon={CalendarDays} label={tl("Dars jadvali")} hint={data ? tl("Bugun {0} ta dars", data.todayLessons.length) : "…"} />
        {can("finance.read") && <QuickAction href="/debts" icon={TrendingDown} label={tl("Qarzdorlar")} hint={fin ? tl("{0} kechikkan", fmt.money(fin.overdueDebt)) : "…"} count={fin?.overdueDebtors} />}
      </nav>

      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : (
        <>
          <section aria-label={tl("Bugungi holat")} className="flex flex-wrap divide-x rounded-lg border bg-card">
            {fin && <Counter label={tl("Bugun qabul qilindi")} value={<>{fmt.amount(fin.receivedToday)} <span className="text-xs font-normal text-muted-foreground">{tlx("so'm · {0} ta", fin.paymentsToday)}</span></>} href="/payments?period=today" />}
            {fin && <Counter label={tl("To'lovi kechikkan")} value={fin.overdueDebtors} href="/debts" tone={fin.overdueDebtors ? "danger" : undefined} />}
            {fin && <Counter label={tl("Bugun to'lashi kerak")} value={fin.dueTodayCount} href="/debts?filter=today" tone={fin.dueTodayCount ? "warning" : undefined} />}
            <Counter label={tl("Yangi o'quvchilar (7 kun)")} value={data?.newRegistrations7d ?? "…"} href="/students?filter=new" />
            <Counter label={tl("To'qnashuvlar")} value={data?.conflicts.length ?? "…"} href="/timetable" tone={data?.conflicts.length ? "danger" : undefined} />
          </section>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="flex min-w-0 flex-col gap-4">
              <Panel title={tl("Bugungi darslar{0}", data ? ` (${data.todayLessons.length})` : "")} actions={<Button asChild size="sm" variant="ghost"><Link href="/timetable?view=day">{tl("Kun jadvali")}</Link></Button>}>
                <DataTable caption={tl("Bugungi darslar")} columns={lessonColumns} rows={data?.todayLessons} loading={isLoading} rowKey={(l) => l.id} onRowClick={(l) => navigate(`/timetable?view=day&date=${l.date}&lesson=${l.id}`)} empty={<EmptyState title={tl("Bugun dars yo'q")} />} />
              </Panel>
              {fin && (
                <Panel title={tl("To'lovlar")} actions={<Segmented<PayTab> label={tl("To'lov ro'yxati")} value={tab} onChange={setTab} options={[{ value: "overdue", label: tl("Kechikkan ({0})", fin.overdueDebtors) }, { value: "today", label: tl("Bugun ({0})", fin.dueTodayCount) }, { value: "upcoming", label: tl("Yaqin kunlarda ({0})", fin.dueSoon) }]} />}>
                  {tab === "overdue" && <PayList rows={fin.overdue} onPay={setPaying} empty={tl("Kechikkan to'lov yo'q")} />}
                  {tab === "today" && <PayList rows={fin.dueToday} onPay={setPaying} empty={tl("Bugun to'lashi kerak bo'lgan o'quvchi yo'q")} />}
                  {tab === "upcoming" && <PayList rows={fin.upcoming} onPay={setPaying} empty={tl("Yaqin kunlarda to'lov muddati yo'q")} />}
                  <div className="border-t px-4 py-2 text-right"><Link href={`/debts${tab === "overdue" ? "" : tab === "today" ? "?filter=today" : "?filter=due_soon"}`} className="text-[13px] font-semibold text-primary">{tl("Barchasini ko'rish")}</Link></div>
                </Panel>
              )}
            </div>

            <aside className="flex min-w-0 flex-col gap-4">
              <Panel title={tl("Jadval to'qnashuvlari{0}", attention ? ` (${attention})` : "")}>
                {isLoading ? <div className="flex flex-col gap-3 p-4"><Skeleton /><Skeleton className="w-2/3" /></div> : (
                  <ul className="divide-y text-[13px]">
                    {data!.conflicts.slice(0, 3).map((c) => (
                      <li key={c.a.id + c.b.id}><button type="button" onClick={() => navigate(`/timetable?date=${c.a.date}&lesson=${c.a.id}`)} className="flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-muted"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                        <span><b className="text-destructive">{tl("Jadval to'qnashuvi")}</b> · {tl("{0} va {1}", c.a.groupName, c.b.groupName)}<span className="block text-xs text-muted-foreground">{fmt.weekdayFirst(c.a.date)}, {c.a.start}</span></span></button></li>
                    ))}
                    {!attention && <li><EmptyState title={tl("To'qnashuv yo'q")} /></li>}
                  </ul>
                )}
              </Panel>
              <Panel title={tl("Yangi o'quvchilar")} actions={<Link href="/students?filter=new" className="text-[13px] font-semibold text-primary">{tl("Barchasi")}</Link>}>
                {isLoading ? <div className="p-4"><Skeleton /></div> : data!.newStudents.length ? (
                  <ul className="divide-y text-[13px]">{data!.newStudents.slice(0, 5).map((s) => (
                    <li key={s.id}><Link href={`/students/${s.id}`} className="flex w-full justify-between gap-2 px-4 py-2 text-left hover:bg-muted"><span className="min-w-0"><b className="block truncate">{s.name}</b><span className="block truncate text-xs text-muted-foreground">{s.code} · {s.groups || tl("Guruhsiz")}</span></span><span className="shrink-0 text-xs text-muted-foreground">{fmt.relative(s.registeredAt)}</span></Link></li>
                  ))}</ul>
                ) : <EmptyState title={tl("7 kunda yangi o'quvchi yo'q")} />}
              </Panel>
              <Panel title={tl("Hozir bo'sh xonalar")} actions={<Button asChild size="sm" variant="ghost"><Link href="/rooms">{tl("Xonalar jadvali")}</Link></Button>}>
                {isLoading ? <div className="p-4"><Skeleton /></div> : data!.freeRoomsNow.length ? (
                  <ul className="divide-y text-[13px]">{data!.freeRoomsNow.map((r) => <li key={r.id}><Link href={`/rooms?id=${r.id}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-muted"><DoorOpen className="h-4 w-4 text-muted-foreground" aria-hidden /><b>{r.name}</b><span className="ml-auto text-muted-foreground">{r.freeUntil === "kun oxirigacha" ? tl("kun oxirigacha bo'sh") : tl("{0} gacha bo'sh", r.freeUntil)}</span></Link></li>)}</ul>
                ) : <EmptyState title={tl("Hozir bo'sh xona yo'q")} />}
              </Panel>
            </aside>
          </div>
        </>
      )}
      {can("payments.write") && <PaymentDialog open={paying !== undefined} studentId={paying ?? null} onClose={() => setPaying(undefined)} />}
    </Page>
  );
}
