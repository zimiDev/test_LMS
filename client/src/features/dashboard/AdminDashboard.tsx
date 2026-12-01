/**
 * Administrator — the daily workspace. Top: the four things done all day (big buttons).
 * Then a one-line status strip, today's lessons, and the payment work split into
 * overdue / due today / upcoming, each with a direct "To'lov" button. No company-wide money analytics.
 */
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertTriangle, CalendarDays, ClipboardCheck, DoorOpen, TrendingDown, UserPlus, Users, Wallet } from "lucide-react";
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

type PayTab = "overdue" | "today" | "upcoming";

function QuickAction({ href, icon: Icon, label, hint, primary, count, onClick }: { href?: string; icon: typeof Wallet; label: string; hint: string; primary?: boolean; count?: number; onClick?: () => void }) {
  const cls = cn("flex min-h-[64px] items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors", primary ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:border-primary/50 hover:bg-accent/40");
  const body = (<>
    <Icon className={cn("h-6 w-6 shrink-0", !primary && "text-primary")} aria-hidden />
    <span className="min-w-0 flex-1"><b className="block text-[15px]">{label}</b><span className={cn("block truncate text-xs", primary ? "text-primary-foreground/80" : "text-muted-foreground")}>{hint}</span></span>
    {!!count && <span className="num rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">{count}</span>}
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
  const [, navigate] = useLocation();
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y text-[13px]">
      {rows.map((r) => (
        <li key={r.studentId} className="flex items-center gap-3 px-4 py-2.5">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`/students/${r.studentId}?tab=money`)}>
            <b className="block truncate hover:text-primary">{r.studentName}</b>
            <span className="block truncate text-xs text-muted-foreground">{r.courses || r.groups} · <span className={r.overdueDays ? "font-semibold text-destructive" : ""}>{dueText(r.oldestDueDate, r.overdueDays)}</span>{r.partial && " · qisman"}</span>
          </button>
          <Money value={r.overdue || r.debt || r.nextDueAmount} tone={r.overdue ? "debt" : undefined} className="text-[13px]" />
          <Button size="sm" onClick={() => onPay(r.studentId)}>To'lov</Button>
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
  const attention = (data?.missingAttendance.length ?? 0) + (data?.conflicts.length ?? 0) + (data?.atRisk.length ?? 0) + (data?.newApplications ? 1 : 0);

  const lessonColumns: Column<LessonRow>[] = [
    { key: "time", header: "Vaqt", cell: (l) => <span className="num font-semibold">{l.start}–{l.end}</span> },
    { key: "group", header: "Guruh", cell: (l) => <span><b>{l.groupName}</b><span className="block text-xs text-muted-foreground">{l.courseName}</span></span> },
    { key: "teacher", header: "Ustoz · xona", cell: (l) => <span>{l.teacherName}<span className="block text-xs text-muted-foreground">{l.roomName} · {l.studentCount} o'quvchi</span></span> },
    { key: "state", header: "Holat", cell: (l) => l.attendanceTaken ? <Badge variant="success">Davomat bor</Badge> : l.start <= now && now < l.end ? <Badge variant="gold">Hozir</Badge> : l.end <= now ? <Badge variant="warning">Davomat kerak</Badge> : <StatusBadge kind="lesson" value={l.status} /> },
    { key: "act", header: <span className="sr-only">Amal</span>, align: "right", cell: (l) => l.start <= now ? <Button asChild size="sm" variant={l.attendanceTaken ? "ghost" : "default"}><Link href={`/lessons/${l.id}`}>{l.attendanceTaken ? "Ko'rish" : "Davomat"}</Link></Button> : null },
  ];

  return (
    <Page className="gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[13px] font-semibold text-muted-foreground">{names.branch(user.branchId)} filiali</p><h1 className="text-[22px] leading-8 md:text-[26px]">Bugun, {fmt.dayLong(todayIso())}</h1></div>
      </header>

      <nav aria-label="Tezkor amallar" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {can("students.write") && <QuickAction primary href="/students?new=1" icon={UserPlus} label="Yangi o'quvchi" hint="Ro'yxatga olish va kursga yozish" />}
        {can("payments.write") && <QuickAction primary onClick={() => setPaying(null)} icon={Wallet} label="To'lov qabul qilish" hint="O'quvchini toping — 3 qadam" />}
        <QuickAction href="/timetable" icon={CalendarDays} label="Dars jadvali" hint={data ? `Bugun ${data.todayLessons.length} ta dars` : "…"} />
        {can("finance.read") && <QuickAction href="/debts" icon={TrendingDown} label="Qarzdorlar" hint={fin ? `${fmt.money(fin.overdueDebt)} kechikkan` : "…"} count={fin?.overdueDebtors} />}
      </nav>

      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : (
        <>
          <section aria-label="Bugungi holat" className="flex flex-wrap divide-x rounded-lg border bg-card">
            {fin && <Counter label="Bugun qabul qilindi" value={<>{fmt.amount(fin.receivedToday)} <span className="text-xs font-normal text-muted-foreground">so'm · {fin.paymentsToday} ta</span></>} href="/payments?period=today" />}
            {fin && <Counter label="To'lovi kechikkan" value={fin.overdueDebtors} href="/debts" tone={fin.overdueDebtors ? "danger" : undefined} />}
            {fin && <Counter label="Bugun to'lashi kerak" value={fin.dueTodayCount} href="/debts?filter=today" tone={fin.dueTodayCount ? "warning" : undefined} />}
            <Counter label="Davomat kiritilmagan" value={data?.missingAttendance.length ?? "…"} href="/attendance" tone={data?.missingAttendance.length ? "warning" : undefined} />
            <Counter label="Yangi o'quvchilar (7 kun)" value={data?.newRegistrations7d ?? "…"} href="/students?filter=new" />
            <Counter label="To'qnashuvlar" value={data?.conflicts.length ?? "…"} href="/timetable" tone={data?.conflicts.length ? "danger" : undefined} />
          </section>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="flex min-w-0 flex-col gap-4">
              <Panel title={`Bugungi darslar${data ? ` (${data.todayLessons.length})` : ""}`} actions={<Button asChild size="sm" variant="ghost"><Link href="/timetable?view=day">Kun jadvali</Link></Button>}>
                <DataTable caption="Bugungi darslar" columns={lessonColumns} rows={data?.todayLessons} loading={isLoading} rowKey={(l) => l.id} empty={<EmptyState title="Bugun dars yo'q" />} />
              </Panel>
              {fin && (
                <Panel title="To'lovlar" actions={<Segmented<PayTab> label="To'lov ro'yxati" value={tab} onChange={setTab} options={[{ value: "overdue", label: `Kechikkan (${fin.overdueDebtors})` }, { value: "today", label: `Bugun (${fin.dueTodayCount})` }, { value: "upcoming", label: `Yaqin kunlarda (${fin.dueSoon})` }]} />}>
                  {tab === "overdue" && <PayList rows={fin.overdue} onPay={setPaying} empty="Kechikkan to'lov yo'q" />}
                  {tab === "today" && <PayList rows={fin.dueToday} onPay={setPaying} empty="Bugun to'lashi kerak bo'lgan o'quvchi yo'q" />}
                  {tab === "upcoming" && <PayList rows={fin.upcoming} onPay={setPaying} empty="Yaqin kunlarda to'lov muddati yo'q" />}
                  <div className="border-t px-4 py-2 text-right"><Link href={`/debts${tab === "overdue" ? "" : tab === "today" ? "?filter=today" : "?filter=due_soon"}`} className="text-[13px] font-semibold text-primary">Barchasini ko'rish</Link></div>
                </Panel>
              )}
            </div>

            <aside className="flex min-w-0 flex-col gap-4">
              <Panel title={`E'tibor kerak${attention ? ` (${attention})` : ""}`}>
                {isLoading ? <div className="flex flex-col gap-3 p-4"><Skeleton /><Skeleton className="w-2/3" /></div> : (
                  <ul className="divide-y text-[13px]">
                    {data!.missingAttendance.slice(0, 4).map((l) => (
                      <li key={l.id}><Link href={`/lessons/${l.id}`} className="flex gap-2.5 px-4 py-2.5 hover:bg-muted"><ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                        <span className="min-w-0 flex-1"><b>Davomat kiritilmagan</b> · {l.groupName}<span className="block text-xs text-muted-foreground">{l.teacherName} · {fmt.relative(l.date)}, {l.start}</span></span></Link></li>
                    ))}
                    {data!.conflicts.slice(0, 3).map((c) => (
                      <li key={c.a.id + c.b.id}><button type="button" onClick={() => navigate(`/timetable?date=${c.a.date}&lesson=${c.a.id}`)} className="flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-muted"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                        <span><b className="text-destructive">Jadval to'qnashuvi</b> · {c.a.groupName} va {c.b.groupName}<span className="block text-xs text-muted-foreground">{fmt.weekdayFirst(c.a.date)}, {c.a.start}</span></span></button></li>
                    ))}
                    {data!.atRisk.slice(0, 4).map((s) => (
                      <li key={s.studentId + s.groupName}><button type="button" onClick={() => navigate(`/students/${s.studentId}`)} className="flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-muted"><Users className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                        <span><b>{s.name}</b> · davomat {s.attendanceRate}%<span className="block text-xs text-muted-foreground">{s.groupName} · so'nggi 30 kun</span></span></button></li>
                    ))}
                    {data!.newApplications > 0 && <li><Link href="/enrollments" className="flex gap-2.5 px-4 py-2.5 hover:bg-muted"><UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span><b>{data!.newApplications} ta yangi ariza</b><span className="block text-xs text-muted-foreground">Guruhga joylashtirilmagan</span></span></Link></li>}
                    {!attention && <li><EmptyState title="Hammasi joyida" /></li>}
                  </ul>
                )}
              </Panel>
              <Panel title="Yangi o'quvchilar" actions={<Link href="/students?filter=new" className="text-[13px] font-semibold text-primary">Barchasi</Link>}>
                {isLoading ? <div className="p-4"><Skeleton /></div> : data!.newStudents.length ? (
                  <ul className="divide-y text-[13px]">{data!.newStudents.slice(0, 5).map((s) => (
                    <li key={s.id}><button type="button" onClick={() => navigate(`/students/${s.id}`)} className="flex w-full justify-between gap-2 px-4 py-2 text-left hover:bg-muted"><span className="min-w-0"><b className="block truncate">{s.name}</b><span className="block truncate text-xs text-muted-foreground">{s.code} · {s.groups || "Guruhsiz"}</span></span><span className="shrink-0 text-xs text-muted-foreground">{fmt.relative(s.registeredAt)}</span></button></li>
                  ))}</ul>
                ) : <EmptyState title="7 kunda yangi o'quvchi yo'q" />}
              </Panel>
              <Panel title="Hozir bo'sh xonalar" actions={<Button asChild size="sm" variant="ghost"><Link href="/rooms">Xonalar jadvali</Link></Button>}>
                {isLoading ? <div className="p-4"><Skeleton /></div> : data!.freeRoomsNow.length ? (
                  <ul className="divide-y text-[13px]">{data!.freeRoomsNow.map((r) => <li key={r.id}><Link href={`/rooms?id=${r.id}`} className="flex items-center gap-2.5 px-4 py-2 hover:bg-muted"><DoorOpen className="h-4 w-4 text-muted-foreground" aria-hidden /><b>{r.name}</b><span className="ml-auto text-muted-foreground">{r.freeUntil === "kun oxirigacha" ? "kun oxirigacha bo'sh" : `${r.freeUntil} gacha bo'sh`}</span></Link></li>)}</ul>
                ) : <EmptyState title="Hozir bo'sh xona yo'q" />}
              </Panel>
            </aside>
          </div>
        </>
      )}
      {can("payments.write") && <PaymentDialog open={paying !== undefined} studentId={paying ?? null} onClose={() => setPaying(undefined)} />}
    </Page>
  );
}
