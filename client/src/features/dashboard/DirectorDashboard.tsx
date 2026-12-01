/** Director: money and academics across all branches, and the few things that need a decision. */
import { Link, useLocation } from "wouter";
import { AlertTriangle, ClipboardCheck, FileSpreadsheet, Wallet } from "lucide-react";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, EmptyState, ErrorState, Money, Page, PageHeader, Panel, Skeleton, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Stat } from "@/features/finance/components";

export default function DirectorDashboard() {
  const [, navigate] = useLocation();
  const fin = useApi(["finance", "summary"], () => api.finance.summary());
  const net = useApi(["reports", "network"], () => api.reports.network());
  const ops = useApi(["dashboards", "admin", "all"], () => api.dashboards.admin());
  const reports = useApi(["accounting"], () => api.accounting.list());
  const f = fin.data;
  const draft = reports.data?.find((r) => r.status === "draft" && r.month < todayIso().slice(0, 7));
  const rows = (net.data?.branches ?? []).map((b) => ({ ...b, money: f?.byBranch.find((x) => x.branchId === b.branchId) }));

  return (
    <Page>
      <PageHeader title="Bosh sahifa" subtitle={`Barcha filiallar · ${fmt.dayLong(todayIso())}`}
        actions={<><Button asChild variant="outline"><Link href="/accounting"><FileSpreadsheet />Oylik hisobot</Link></Button><Button asChild><Link href="/payments"><Wallet />To'lovlar</Link></Button></>} />
      {fin.error ? <ErrorState error={fin.error} onRetry={() => fin.refetch()} /> : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={`Tushum · ${f ? fmt.month(f.month) : ""}`}>{f ? fmt.amount(f.received) : "…"}</Stat>
          <Stat label="Bugun qabul qilindi">{f ? fmt.amount(f.receivedToday) : "…"}</Stat>
          <Stat label={`Qarz · ${f?.debtors ?? "…"} o'quvchi`} tone="danger">{f ? fmt.amount(f.totalDebt) : "…"}</Stat>
          <Stat label="Faol o'quvchilar">{net.data?.totals.activeStudents ?? "…"}</Stat>
        </div>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Filiallar" actions={<span className="text-xs text-muted-foreground">Qatorni bosing — filial hisoboti</span>}>
          <DataTable caption="Filiallar bo'yicha" rows={net.data ? rows : undefined} loading={net.isLoading} error={net.error} rowKey={(r) => r.branchId} onRowClick={(r) => navigate(`/reports?branch=${r.branchId}`)}
            columns={[
              { key: "n", header: "Filial", cell: (r) => <b>{r.branchName}</b> },
              { key: "s", header: "O'quvchilar", align: "right", cell: (r) => <span className="num">{r.activeStudents}</span>, sortValue: (r) => r.activeStudents },
              { key: "a", header: "Davomat", align: "right", cell: (r) => <span className="num">{fmt.pct(r.attendanceRate)}</span>, sortValue: (r) => r.attendanceRate ?? 0 },
              { key: "r", header: "Shu oy tushum", align: "right", cell: (r) => <Money value={r.money?.received ?? 0} />, sortValue: (r) => r.money?.received ?? 0 },
              { key: "d", header: "Qarz", align: "right", cell: (r) => <Money value={r.money?.debt ?? 0} tone="debt" />, sortValue: (r) => r.money?.debt ?? 0 },
              { key: "q", header: "Qarzdorlar", align: "right", cell: (r) => <span className="num">{r.money?.debtors ?? 0}</span> },
            ]} />
        </Panel>
        <Panel title="Diqqat talab qiladi">
          {!ops.data || !f ? <div className="flex flex-col gap-3 p-4"><Skeleton /><Skeleton className="w-2/3" /></div> : (
            <ul className="divide-y text-[13px]">
              {draft && <li><Link href={`/accounting/${draft.id}`} className="flex gap-2.5 px-4 py-3 hover:bg-muted"><FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span><b>{fmt.month(draft.month)} hisoboti tasdiqlanmagan</b><br /><span className="text-muted-foreground">{draft.checksOk ? "Tekshiruvlar mos — tasdiqlash mumkin" : "Tekshiruvlarda farq bor"}</span></span></Link></li>}
              {f.overdueDebtors > 0 && <li><Link href="/debts" className="flex gap-2.5 px-4 py-3 hover:bg-muted"><Wallet className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden /><span><b>{f.overdueDebtors} ta o'quvchining to'lovi kechikkan</b><br /><span className="text-muted-foreground">Muddati o'tgan: {fmt.money(f.overdueDebt)}</span></span></Link></li>}
              {ops.data.missingAttendance.length > 0 && <li className="flex gap-2.5 px-4 py-3"><ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden /><span><b>{ops.data.missingAttendance.length} ta darsda davomat kiritilmagan</b><br /><span className="text-muted-foreground">{[...new Set(ops.data.missingAttendance.map((l) => l.teacherName))].slice(0, 3).join(", ")}</span></span></li>}
              {ops.data.conflicts.length > 0 && <li><Link href="/timetable" className="flex gap-2.5 px-4 py-3 hover:bg-muted"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden /><span><b>{ops.data.conflicts.length} ta jadval to'qnashuvi</b><br /><span className="text-muted-foreground">Yaqin 14 kunda</span></span></Link></li>}
              {!draft && !f.overdueDebtors && !ops.data.missingAttendance.length && !ops.data.conflicts.length && <li><EmptyState title="Hammasi joyida" /></li>}
            </ul>
          )}
        </Panel>
      </div>
    </Page>
  );
}
