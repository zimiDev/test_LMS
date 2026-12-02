/**
 * Hisobotlar → Oylik hisobot: the single place for monthly accounting.
 * Month, branch and "Excel yuklab olish" come first; then the month's roll-forward
 * (opening + charges − adjustments − receipts + refunds = closing), then the sheets.
 * Director: prepare / refresh / approve. Manager: view and export any branch. Administrator: own branch.
 * The data comes from GET /accounting/monthly — the frozen version once approved, otherwise current records.
 */
import { useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, ChevronDown, Download, FileCheck2, History, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import type { MonthlyReport } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, ErrorState, FilterSelect, MoneyBadge, Skeleton, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { SheetPreview } from "@/features/accounting/ReportPage";
import { useBranches } from "@/features/shared/refs";
import { downloadAccountingWorkbook } from "@/lib/accountingExcel";
import { cn } from "@/lib/utils";

import { tl } from "@/lib/i18n";

/** The last 12 months, newest first (YYYY-MM). */
function recentMonths() {
  const out: string[] = []; const d = new Date(); d.setDate(1);
  for (let i = 0; i < 12; i += 1) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); d.setMonth(d.getMonth() - 1); }
  return out;
}
export const lastMonth = () => recentMonths()[1];

function RollForward({ r }: { r: MonthlyReport }) {
  const t = r.totals;
  const terms: { op: string; label: string; value: number; tone?: string }[] = [
    { op: "", label: tl("Boshlang'ich qoldiq"), value: t.opening },
    { op: "+", label: tl("Hisoblangan"), value: t.charged },
    { op: "−", label: tl("Tuzatishlar"), value: t.adjustments },
    { op: "−", label: tl("Qabul qilingan"), value: t.received, tone: "text-success" },
    { op: "+", label: tl("Qaytarilgan"), value: t.refunds },
  ];
  return (
    <section aria-label={tl("Oy hisob-kitobi")} className="overflow-x-auto rounded-lg border bg-card">
      <ol className="flex min-w-max items-stretch">
        {terms.map((x) => (
          <li key={x.label} className="flex items-center">
            {x.op && <span aria-hidden className="px-1 text-xl font-light text-muted-foreground">{x.op}</span>}
            <span className="flex flex-col px-3 py-3">
              <span className="text-xs text-muted-foreground">{x.label}</span>
              <span className={cn("num text-lg font-bold", x.tone)}>{fmt.amount(x.value)}</span>
            </span>
          </li>
        ))}
        <li className="flex items-center">
          <span aria-hidden className="px-1 text-xl font-light text-muted-foreground">=</span>
          <span className="flex flex-col rounded-r-lg bg-accent px-4 py-3">
            <span className="text-xs font-semibold text-accent-foreground">{tl("Yakuniy qoldiq")}</span>
            <span className="num text-xl font-bold text-primary">{fmt.money(t.closing)}</span>
          </span>
        </li>
      </ol>
    </section>
  );
}

export function AccountingSection({ month, branch, onChange }: { month: string; branch: string; onChange: (p: { month?: string; branch?: string }) => void }) {
  const { can, session } = useAuth();
  const director = can("accounting.approve");
  const pinned = session?.user.role === "admin";
  const { data: branches = [] } = useBranches();
  const branchId = pinned ? session?.user.branchId ?? "" : branch;
  const q = useApi(["accounting", "monthly", month, branchId], () => api.accounting.monthly(month, branchId || undefined));
  const [confirm, setConfirm] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const prepare = useApiMutation(() => api.accounting.generate(month, branchId || null), { invalidate: ["accounting", "audit"], success: (r) => tl("Hisobot tayyorlandi: v{0}", r.version) });
  const approve = useApiMutation((id: string) => api.accounting.approve(id), { invalidate: ["accounting", "audit"], success: tl("Hisobot tasdiqlandi — oy yopildi"), onSuccess: () => setConfirm(false) });
  const r = q.data?.report;
  const finished = month < todayIso().slice(0, 7);
  const scopeName = branchId ? tl("{0} filiali", branches.find((b) => b.id === branchId)?.name ?? branchId) : tl("Barcha filiallar");

  const download = async () => {
    if (!r) return;
    setDownloading(true);
    try { await downloadAccountingWorkbook(r, scopeName, branchId || "ALL"); toast({ title: tl("Excel fayl yuklab olindi") }); }
    catch (e) { toast({ variant: "destructive", title: tl("Excel yaratilmadi"), description: e instanceof Error ? e.message : "" }); }
    finally { setDownloading(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="search" className="flex flex-wrap items-end gap-2">
        <FilterSelect label={tl("Oy")} value={month} onChange={(v) => onChange({ month: v || lastMonth() })} options={recentMonths().map((m) => ({ value: m, label: fmt.month(m) }))} />
        {!pinned && <FilterSelect label={tl("Filial")} value={branch} onChange={(v) => onChange({ branch: v })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <div className="flex-1" />
        <Button size="lg" onClick={download} disabled={!r || downloading} className="w-full sm:w-auto">{downloading ? <Spinner /> : <Download />}{tl("Excel yuklab olish")}</Button>
      </div>

      {q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !r ? <div className="flex flex-col gap-3"><Skeleton className="h-20" /><Skeleton className="h-48" /></div> : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
            <h2 className="text-[17px] font-bold">{fmt.month(month)}, {scopeName}</h2>
            <MoneyBadge kind="report" value={r.status} />
            {r.version > 0 && <span className="text-muted-foreground">{tl("Versiya {0}", r.version)}</span>}
            {r.approvedAt && <span className="text-muted-foreground">{tl("Tasdiqladi {0}, {1}", r.approvedByName, fmt.dateTime(r.approvedAt))}</span>}
            <div className="flex-1" />
            {director && (r.status === "live" || r.status === "draft") && (
              <Button variant="outline" size="sm" onClick={() => prepare.mutate(undefined)} disabled={prepare.isPending}>{prepare.isPending ? <Spinner /> : r.status === "live" ? <FileCheck2 /> : <RefreshCw />}{r.status === "live" ? tl("Hisobotni tayyorlash") : tl("Yangilash")}</Button>
            )}
            {director && r.status === "draft" && (
              <Button size="sm" onClick={() => setConfirm(true)} disabled={!r.checksOk || !finished} title={!finished ? tl("Oy tugagach tasdiqlanadi") : !r.checksOk ? tl("Tekshiruvlar o'tmagan") : undefined}><ShieldCheck />{tl("Tasdiqlash")}</Button>
            )}
            {q.data!.versions.length > 0 && <Button asChild variant="ghost" size="sm"><Link href={`/accounting/${q.data!.versions[0].id}`}><History />{tl("Versiyalar ({0})", q.data!.versions.length)}</Link></Button>}
          </div>
          {!finished && <p className="rounded-md bg-warning-soft px-4 py-2.5 text-[13px] text-warning">{tl("Oy hali tugamagan — bu oraliq ko'rinish.")}</p>}

          <RollForward r={r} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border bg-card px-4 py-3 md:grid-cols-4">
            {([
              [tl("Chegirmalar"), fmt.money(r.totals.discounts), ""],
              [tl("Xarajatlar"), r.totals.expenses === null ? tl("manba yo'q") : fmt.money(r.totals.expenses), r.totals.expenses === null ? "text-muted-foreground font-semibold" : ""],
              [tl("Oy oxiridagi qarz"), fmt.money(r.totals.debt), "text-destructive"],
              [tl("Avanslar"), fmt.money(r.totals.credit), ""],
            ] as const).map(([k, v, cls]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className={cn("num text-[15px] font-bold", cls)}>{v}</dd></div>)}
          </dl>

          <section className="rounded-lg border bg-card">
            <button type="button" onClick={() => setChecksOpen((x) => !x)} aria-expanded={checksOpen} className="flex w-full items-center gap-2 px-4 py-3 text-left text-[13px] font-semibold">
              {r.checksOk ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden />}
              <span className="flex-1">{r.checksOk ? tl("Tekshiruvlar: hammasi mos ({0})", r.checks.length) : tl("Tekshiruvlar: farq topildi")}</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", checksOpen && "rotate-180")} aria-hidden />
            </button>
            {checksOpen && (
              <ul className="divide-y border-t text-[13px]">
                {r.checks.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                    {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label={tl("Mos")} /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-label={tl("Farq")} />}
                    <span className="min-w-0 flex-1">{c.label}</span>
                    <span className="num text-muted-foreground">{fmt.amount(c.expected)} / {fmt.amount(c.actual)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Tabs defaultValue={r.sheets[0]?.code} key={`${month}-${branchId}`}>
            <TabsList className="h-auto w-full flex-wrap justify-start">{r.sheets.map((s) => <TabsTrigger key={s.code} value={s.code} className="text-xs">{s.name} <span className="ml-1 text-muted-foreground">({s.rows.length})</span></TabsTrigger>)}</TabsList>
            {r.sheets.map((s) => <TabsContent key={s.code} value={s.code} className="flex flex-col gap-2">{s.note && <p className="text-xs text-muted-foreground">{s.note}</p>}<SheetPreview sheet={s} /></TabsContent>)}
          </Tabs>
          <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title={tl("{0} hisobotini tasdiqlash", fmt.month(month))} confirmLabel={tl("Tasdiqlash")} pending={approve.isPending} onConfirm={() => approve.mutate(r.id)}
            description={tl("Tasdiqlangach oy yopiladi: shu oy sanasi bilan to'lov qo'shib, bekor qilib yoki o'zgartirib bo'lmaydi. Kerak bo'lsa keyin tuzatish versiyasi ochiladi.")} />
        </>
      )}
    </div>
  );
}
