/**
 * Hisobotlar → Oylik hisobot: the monthly accounting workflow.
 *
 *  1. Filters: month, branch (when the role may pick one) and one primary action, "Excel yuklab olish".
 *  2. The selected month and scope as a heading, then four totals — charges, received, expenses, closing debt.
 *     Each total is a link to the records behind that exact number (same month and branch, `detail=`).
 *  3. Director only, when relevant: prepare / refresh / approve.
 *  4. Details folded: the month's roll-forward, the reconciliation checks, and every worksheet.
 *
 * Loading: GET /accounting/monthly?summary=1 first (totals, checks, sheet headers). A worksheet's rows load
 * only when it is opened (GET /accounting/monthly/{code}); the full workbook is fetched only on export.
 */
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, Download, FileCheck2, History, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import type { MonthlyReport, ReportSheet, SheetRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, DataTable, EmptyState, ErrorState, FilterSelect, MoneyBadge, Skeleton, Spinner, fmt, reportStatusLabel, reportStatusMeaning, todayIso, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { SheetPreview } from "@/features/accounting/ReportPage";
import { useBranches } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

import { tl } from "@/lib/i18n";

/** The last 12 months, newest first (YYYY-MM). */
function recentMonths() {
  const out: string[] = []; const d = new Date(); d.setDate(1);
  for (let i = 0; i < 12; i += 1) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); d.setMonth(d.getMonth() - 1); }
  return out;
}
export const lastMonth = () => recentMonths()[1];

export type Detail = "charges" | "payments" | "expenses" | "debts";
/** Which worksheet holds the records behind each total, and which of its rows add up to it. */
const DETAIL: Record<Detail, { code: string; total: (r: MonthlyReport) => number | null; rows: (rows: SheetRow[]) => SheetRow[]; sum: string }> = {
  charges: { code: "02", total: (r) => r.totals.charged, rows: (x) => x, sum: "net" },
  payments: { code: "03", total: (r) => r.totals.net, rows: (x) => x, sum: "amount" },
  expenses: { code: "06", total: (r) => r.totals.expenses, rows: (x) => x, sum: "amount" },
  debts: { code: "04", total: (r) => r.totals.debt, rows: (x) => x.filter((r) => Number(r.closing) !== 0).sort((a, b) => Number(b.closing) - Number(a.closing)), sum: "closing" },
};
const detailLabel = (d: Detail) => ({ charges: tl("Hisoblangan"), payments: tl("Tushum"), expenses: tl("Xarajatlar"), debts: tl("Oy yakunidagi qarz") })[d];

type Props = { month: string; branch: string; detail: string; onChange: (p: { month?: string; branch?: string }) => void };

/** Scope shared by the summary and the detail view. */
function useScope(branch: string) {
  const { session } = useAuth();
  const pinned = session?.user.role === "admin";
  const { data: branches = [] } = useBranches();
  const branchId = pinned ? session?.user.branchId ?? "" : branch;
  const scopeName = branchId ? tl("{0} filiali", branches.find((b) => b.id === branchId)?.name ?? "…") : tl("Barcha filiallar");
  return { pinned, branches, branchId, scopeName };
}

export function AccountingSection(props: Props) {
  return props.detail && props.detail in DETAIL ? <DetailView {...props} detail={props.detail as Detail} /> : <Summary {...props} />;
}

const hrefFor = (month: string, branch: string, detail?: Detail) => {
  const p = new URLSearchParams({ section: "accounting", month });
  if (branch) p.set("branch", branch);
  if (detail) p.set("detail", detail);
  return `/reports?${p.toString()}`;
};

function Filters({ month, branch, onChange, onExport, exporting, scope }: Props & { onExport: () => void; exporting: boolean; scope: ReturnType<typeof useScope> }) {
  return (
    <div role="search" aria-label={tl("Hisobot filtrlari")}
      className="sticky top-14 z-10 -mx-3 grid grid-cols-2 gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur sm:static sm:mx-0 sm:flex sm:flex-wrap sm:items-end sm:border-0 sm:bg-transparent sm:p-0">
      <FilterSelect label={tl("Oy")} className={cn("w-full sm:w-[180px]", scope.pinned && "col-span-2")} value={month} onChange={(v) => onChange({ month: v || lastMonth() })} options={recentMonths().map((m) => ({ value: m, label: fmt.month(m) }))} />
      {!scope.pinned && <FilterSelect label={tl("Filial")} className="w-full sm:w-[200px]" value={branch} onChange={(v) => onChange({ branch: v })} allLabel={tl("Barcha filiallar")} options={scope.branches.map((b) => ({ value: b.id, label: b.name }))} />}
      <div className="hidden flex-1 sm:block" />
      <Button size="lg" onClick={onExport} disabled={exporting} className="col-span-2 w-full sm:w-auto">{exporting ? <Spinner /> : <Download />}{tl("Excel yuklab olish")}</Button>
    </div>
  );
}

/** Excel: the full report (all six sheets, rows included) is fetched only now. */
function useExport(month: string, branchId: string, scopeName: string) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const [{ report }, { downloadAccountingWorkbook }] = await Promise.all([api.accounting.monthly(month, branchId || undefined), import("@/lib/accountingExcel")]);
      await downloadAccountingWorkbook(report, scopeName, branchId || "ALL");
      toast({ title: tl("Excel fayl yuklab olindi") });
    } catch (e) { toast({ variant: "destructive", title: tl("Excel yaratilmadi"), description: e instanceof Error ? e.message : "" }); }
    finally { setBusy(false); }
  };
  return { busy, run };
}

function Summary({ month, branch, detail, onChange }: Props) {
  const { can } = useAuth();
  const director = can("accounting.approve");
  const scope = useScope(branch);
  const { branchId, scopeName } = scope;
  const q = useApi(["accounting", "monthly", "summary", month, branchId], () => api.accounting.monthlySummary(month, branchId || undefined));
  const [confirm, setConfirm] = useState(false);
  const xls = useExport(month, branchId, scopeName);
  const prepare = useApiMutation(() => api.accounting.generate(month, branchId || null), { invalidate: ["accounting", "audit"], success: (r) => tl("Hisobot tayyorlandi: v{0}", r.version) });
  const approve = useApiMutation((id: string) => api.accounting.approve(id), { invalidate: ["accounting", "audit"], success: tl("Hisobot tasdiqlandi — oy yopildi"), onSuccess: () => setConfirm(false) });
  const r = q.data?.report;
  const finished = month < todayIso().slice(0, 7);
  const approvalRelevant = director && r && (r.status === "live" || r.status === "draft");

  return (
    <div className="flex flex-col gap-6">
      <Filters month={month} branch={branch} detail={detail} onChange={onChange} onExport={xls.run} exporting={xls.busy} scope={scope} />

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">{fmt.month(month)} <span className="text-muted-foreground">· {scopeName}</span></h2>
          {r ? <span aria-label={tl("Hujjat holati: {0}", reportStatusLabel(r.status))} className="inline-flex items-center gap-1.5 text-[15px]"><span className="text-muted-foreground">{tl("Holati:")}</span><MoneyBadge kind="report" value={r.status} /></span> : <Skeleton className="h-6 w-28" />}
        </div>
        {r && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <span className={cn(r.status === "approved" ? "text-success" : r.status === "draft" || r.status === "live" ? "text-warning" : undefined)}>{reportStatusMeaning(r.status)}</span>
            {r.version > 0 && <span>{tl("Versiya {0}", r.version)}</span>}
            {r.approvedAt && <span>{tl("Tasdiqladi {0}, {1}", r.approvedByName, fmt.dateTime(r.approvedAt))}</span>}
          </p>
        )}
        {!finished && <p className="text-[13px] text-warning">{tl("Oy hali tugamagan — bu oraliq ko'rinish.")}</p>}
      </header>

      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <section aria-label={tl("Oy yakunlari")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(["charges", "payments", "expenses", "debts"] as Detail[]).map((d) => {
            const value = r ? DETAIL[d].total(r) : undefined;
            return (
              <Link key={d} href={hrefFor(month, branch, d)} aria-label={tl("{0}: tafsilotlarni ochish", detailLabel(d))}
                className="group flex min-h-[112px] flex-col justify-between gap-3 rounded-xl border bg-card p-4 outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring sm:p-5">
                <span className="flex items-center justify-between text-[13px] font-medium text-muted-foreground">{detailLabel(d)}<ChevronRight className="h-4 w-4 opacity-40 transition-opacity group-hover:opacity-100" aria-hidden /></span>
                {value === undefined ? <Skeleton className="h-8 w-3/4" />
                  : value === null ? <span className="flex flex-col gap-0.5"><span className="text-[15px] font-semibold text-muted-foreground">{tl("Manba yo'q")}</span><span className="text-[12px] text-muted-foreground">{tl("Xarajat ma'lumoti ulanmagan — bu 0 emas")}</span></span>
                  : <span className="flex flex-col gap-1 sm:flex-row sm:items-baseline"><span className={cn("num whitespace-nowrap text-[20px] font-semibold leading-none tracking-tight sm:text-[26px]", d === "debts" && value > 0 && "text-destructive")}>{fmt.amount(value)}</span><span className="text-[12px] font-medium text-muted-foreground sm:ml-1 sm:text-[13px]">{tl("so'm")}</span></span>}
              </Link>
            );
          })}
        </section>
      )}

      {approvalRelevant && (
        <section aria-label={tl("Tasdiqlash")} className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-[13px] text-muted-foreground">
            {r!.status === "live" ? tl("Hisobot hali tayyorlanmagan. Tayyorlang, tekshiruvlar o'tsa tasdiqlang — oy yopiladi.") : !finished ? tl("Oy tugagach tasdiqlanadi") : r!.checksOk ? tl("Tekshiruvlar o'tdi — tasdiqlash mumkin.") : tl("Tekshiruvlar o'tmagan")}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => prepare.mutate(undefined)} disabled={prepare.isPending}>{prepare.isPending ? <Spinner /> : r!.status === "live" ? <FileCheck2 /> : <RefreshCw />}{r!.status === "live" ? tl("Hisobotni tayyorlash") : tl("Yangilash")}</Button>
            {r!.status === "draft" && <Button onClick={() => setConfirm(true)} disabled={!r!.checksOk || !finished}><ShieldCheck />{tl("Tasdiqlash")}</Button>}
          </div>
        </section>
      )}

      {r && (
        <section aria-label={tl("Moslik tekshiruvi")} className={cn("flex items-start gap-3 rounded-xl border p-4 text-[13px]", r.checksOk ? "bg-card" : "border-destructive/40 bg-danger-soft")}>
          {r.checksOk ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />}
          <span className="flex flex-col gap-0.5">
            <b className="text-[14px]">{r.checksOk ? tl("Moslik tekshiruvi: {0} ta tekshiruv mos", r.checks.length) : tl("Moslik tekshiruvi: {0} ta farq topildi", r.checks.filter((c) => !c.ok).length)}</b>
            <span className="text-muted-foreground">{r.status === "approved" || r.status === "archived" ? tl("Hujjat tasdiqlangan.") : tl("Bu faqat raqamlar mosligi. Hujjat tasdiqlanmagan — holati: {0}.", reportStatusLabel(r.status))}</span>
          </span>
        </section>
      )}

      {r ? (
        <div className="flex flex-col divide-y rounded-xl border bg-card">
          <Fold title={tl("Oy hisob-kitobi")} hint={tl("Boshlang'ich qoldiqdan yakuniy qoldiqqacha")} wideHint><RollForward r={r} /></Fold>
          <Fold title={tl("Moslik tekshiruvi tafsilotlari")} hint={tl("{0} ta", r.checks.length)}
            icon={r.checksOk ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden />}>
            <ul className="divide-y text-[13px]">
              {r.checks.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label={tl("Mos")} /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-label={tl("Farq")} />}
                  <span className="min-w-0 flex-1">{c.label}</span>
                  <span className="num text-muted-foreground">{fmt.amount(c.expected)} / {fmt.amount(c.actual)}</span>
                </li>
              ))}
            </ul>
          </Fold>
          {r.sheets.map((s) => (
            <Fold key={`${s.code}-${month}-${branchId}`} title={s.name} hint={tl("{0} qator", s.rowCount ?? s.rows.length)}>
              <LazySheet month={month} branchId={branchId} sheet={s} />
            </Fold>
          ))}
          {q.data!.versions.length > 0 && (
            <Link href={`/accounting/${q.data!.versions[0].id}`} className="flex items-center gap-2 px-4 py-3.5 text-[14px] font-medium hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <History className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="flex-1">{tl("Versiyalar ({0})", q.data!.versions.length)}</span><ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
            </Link>
          )}
        </div>
      ) : !q.error && <Skeleton className="h-48 rounded-xl" />}

      {r && <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={tl("{0} hisobotini tasdiqlash", fmt.month(month))} confirmLabel={tl("Tasdiqlash")} pending={approve.isPending} onConfirm={() => approve.mutate(r.id)}
        description={tl("Tasdiqlangach oy yopiladi: shu oy sanasi bilan to'lov qo'shib, bekor qilib yoki o'zgartirib bo'lmaydi. Kerak bo'lsa keyin tuzatish versiyasi ochiladi.")} />}
    </div>
  );
}

/** A folded section; children render (and load) only once it is opened. */
function Fold({ title, hint, icon, children, wideHint }: { title: string; hint?: string; icon?: React.ReactNode; children: React.ReactNode; /** Hide the hint on phones (long text). */ wideHint?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open}
        className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {icon}
        <span className="min-w-0 flex-1 text-[15px] font-medium">{title}</span>
        {hint && <span className={cn("shrink-0 text-[13px] text-muted-foreground", wideHint && "hidden sm:inline")}>{hint}</span>}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="min-w-0 px-4 pb-4">{children}</div>}
    </section>
  );
}

function LazySheet({ month, branchId, sheet }: { month: string; branchId: string; sheet: ReportSheet }) {
  const q = useApi(["accounting", "monthly", "sheet", month, branchId, sheet.code], () => api.accounting.monthlySheet(month, sheet.code, branchId || undefined));
  return (
    <div className="flex flex-col gap-2">
      {sheet.note && <p className="text-[13px] text-muted-foreground">{sheet.note}</p>}
      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-32" /> : <SheetPreview sheet={q.data} />}
    </div>
  );
}

function RollForward({ r }: { r: MonthlyReport }) {
  const t = r.totals;
  const terms: { op: string; label: string; value: number }[] = [
    { op: "", label: tl("Boshlang'ich qoldiq"), value: t.opening },
    { op: "+", label: tl("Hisoblangan"), value: t.charged },
    { op: "−", label: tl("Tuzatishlar"), value: t.adjustments },
    { op: "−", label: tl("Qabul qilingan"), value: t.received },
    { op: "+", label: tl("Qaytarilgan"), value: t.refunds },
    { op: "=", label: tl("Yakuniy qoldiq"), value: t.closing },
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] gap-x-3 gap-y-2 text-[14px] sm:max-w-md">
      {terms.map((x) => (
        <div key={x.label} className={cn("contents", x.op === "=" && "font-semibold")}>
          <dt className="w-4 text-center text-muted-foreground" aria-hidden>{x.op}</dt>
          <dt className={cn(x.op === "=" && "border-t pt-2")}>{x.label}</dt>
          <dd className={cn("num text-right", x.op === "=" && "border-t pt-2")}>{fmt.money(x.value)}</dd>
        </div>
      ))}
      <div className="contents text-muted-foreground"><dt /><dt>{tl("Chegirmalar")}</dt><dd className="num text-right">{fmt.money(t.discounts)}</dd></div>
      <div className="contents text-muted-foreground"><dt /><dt>{tl("Avanslar")}</dt><dd className="num text-right">{fmt.money(t.credit)}</dd></div>
    </dl>
  );
}

/** The records behind one total, for the same month and scope. Names open the student's payments tab. */
function DetailView({ month, branch, detail, onChange }: Props & { detail: Detail }) {
  const scope = useScope(branch);
  const { branchId, scopeName } = scope;
  const [, navigate] = useLocation();
  const cfg = DETAIL[detail];
  const head = useApi(["accounting", "monthly", "summary", month, branchId], () => api.accounting.monthlySummary(month, branchId || undefined));
  const sheet = useApi(["accounting", "monthly", "sheet", month, branchId, cfg.code], () => api.accounting.monthlySheet(month, cfg.code, branchId || undefined));
  const xls = useExport(month, branchId, scopeName);
  const total = head.data ? cfg.total(head.data.report) : undefined;
  const rows = sheet.data ? cfg.rows(sheet.data.rows) : undefined;
  const shown = rows?.reduce((t, r) => t + (Number(r[cfg.sum]) || 0), 0);
  const columns: Column<SheetRow>[] = (sheet.data?.columns ?? []).map((c) => ({
    key: c.key, header: c.label, align: ["money", "int", "pct"].includes(c.type) ? "right" as const : undefined,
    sortValue: (r: SheetRow) => r[c.key] ?? "",
    cell: (r: SheetRow) => {
      const v = r[c.key];
      const text = v === null || v === "" || v === undefined ? "—" : c.type === "money" ? fmt.amount(Number(v)) : c.type === "date" ? fmt.date(String(v)) : String(v);
      if (c.link === "student" && r.studentId) return <Link href={`/students/${r.studentId}?tab=money`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-primary hover:underline">{text}</Link>;
      return <span className={cn(["money", "int", "date"].includes(c.type) && "num whitespace-nowrap")}>{text}</span>;
    },
  }));
  return (
    <div className="flex flex-col gap-5">
      <Link href={hrefFor(month, branch)} className="inline-flex w-fit items-center gap-1.5 text-[14px] font-medium text-primary hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />{tl("Oylik hisobot")}</Link>
      <Filters month={month} branch={branch} detail={detail} onChange={onChange} onExport={xls.run} exporting={xls.busy} scope={scope} />
      <header className="flex flex-col gap-1">
        <h2 className="text-[28px] font-semibold leading-tight tracking-tight">{detailLabel(detail)}</h2>
        <p className="text-[15px] text-muted-foreground"><span className="font-medium text-foreground">{fmt.month(month)}</span> · {scopeName}</p>
        {total === undefined ? <Skeleton className="mt-1 h-8 w-48" /> : total === null
          ? <p className="mt-1 text-[15px] font-semibold text-muted-foreground">{tl("Manba yo'q")}</p>
          : <p className="num mt-1 text-[26px] font-semibold tracking-tight">{fmt.money(total)}</p>}
      </header>
      {sheet.error ? <ErrorState error={sheet.error} onRetry={() => sheet.refetch()} />
        : !rows ? <Skeleton className="h-64 rounded-xl" />
        : !rows.length ? <div className="rounded-xl border bg-card"><EmptyState title={tl("Bu oyda yozuv yo'q")} text={sheet.data?.note || tl("Oyni yoki filialni o'zgartirib ko'ring.")} /></div>
        : (
          <div className="rounded-xl border bg-card">
            <p className="flex flex-wrap justify-between gap-2 border-b px-4 py-2.5 text-[13px] text-muted-foreground">
              <span>{tl("{0} qator", rows.length)}</span>
              {shown !== undefined && <span>{tl("Jami: {0}", fmt.money(shown))}</span>}
            </p>
            <DataTable caption={detailLabel(detail)} columns={columns} rows={rows} rowKey={(r) => JSON.stringify(r)} pageSize={50}
              onRowClick={(r) => { if (r.studentId) navigate(`/students/${r.studentId}?tab=money`); }} rowLabel={(r) => String(r.studentName ?? "")} />
          </div>
        )}
    </div>
  );
}
