import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Archive, CheckCircle2, Download, RefreshCw, ShieldCheck, Undo2, XCircle } from "lucide-react";
import type { ColumnType, MonthlyReport, ReportSheet, SheetRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, ErrorState, MoneyBadge, Page, PageHeader, PageLoading, Panel, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { downloadAccountingWorkbook } from "@/lib/accountingExcel";
import { Stat } from "@/features/finance/components";
import { useBranches } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

import { tl, tlx } from "@/lib/i18n";
const PREVIEW_ROWS = 100;
function cell(type: ColumnType, v: string | number | null) {
  if (v === null || v === undefined || v === "") return "—";
  if (type === "money") return fmt.amount(Number(v));
  if (type === "date" && typeof v === "string") return fmt.date(v);
  if (type === "datetime" && typeof v === "string") return fmt.dateTime(v);
  if (type === "pct") return `${String(v).replace(".", ",")}%`;
  return String(v);
}
const numeric = (t: ColumnType) => t === "money" || t === "int" || t === "pct";

export function SheetPreview({ sheet }: { sheet: ReportSheet }) {
  const rows = sheet.rows.slice(0, PREVIEW_ROWS);
  const total = (key: string) => sheet.rows.reduce((t, r: SheetRow) => t + (Number(r[key]) || 0), 0);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-[12px]">
        <caption className="sr-only">{sheet.title}</caption>
        <thead><tr>{sheet.columns.map((c) => <th key={c.key} scope="col" className={cn("sticky top-0 whitespace-nowrap border-b bg-primary px-2 py-2 text-left font-semibold text-primary-foreground", numeric(c.type) && "text-right")}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} className="border-b even:bg-muted/50">{sheet.columns.map((c) => <td key={c.key} className={cn("whitespace-nowrap px-2 py-1.5", numeric(c.type) && "num text-right", c.type === "id" && "num")}>{cell(c.type, r[c.key])}</td>)}</tr>)}
          {sheet.rows.length === 0 && <tr><td colSpan={sheet.columns.length} className="px-3 py-6 text-center text-muted-foreground">{tl("Bu oyda ma'lumot yo'q")}</td></tr>}
        </tbody>
        <tfoot><tr className="bg-gold-soft font-bold">{sheet.columns.map((c, i) => <td key={c.key} className={cn("whitespace-nowrap px-2 py-2", numeric(c.type) && "num text-right")}>{i === 0 ? tl("JAMI ({0})", sheet.rows.length) : sheet.totalKeys.includes(c.key) ? cell(c.type === "pct" ? "int" : c.type, total(c.key)) : ""}</td>)}</tr></tfoot>
      </table>
      {sheet.rows.length > PREVIEW_ROWS && <p className="border-t px-3 py-2 text-xs text-muted-foreground">{tlx("Ekranda birinchi {0} ta qator. Excel faylida hammasi ({1}).", PREVIEW_ROWS, sheet.rows.length)}</p>}
    </div>
  );
}

/** The month's totals, in roll-forward order. Expenses have no source in the LMS: shown as unavailable, never invented. */
export function TotalsCards({ r }: { r: MonthlyReport }) {
  const t = r.totals;
  const items: [string, ReactNode, "danger" | "success" | undefined][] = [
    [tl("Boshlang'ich qoldiq"), fmt.amount(t.opening), undefined],
    [tl("Hisoblangan"), fmt.amount(t.charged), undefined],
    [tl("Chegirmalar"), fmt.amount(t.discounts), undefined],
    [tl("Qabul qilingan"), fmt.amount(t.received), "success"],
    [tl("Qaytarilgan"), fmt.amount(t.refunds), undefined],
    [tl("Xarajatlar"), t.expenses === null ? <span className="text-base font-semibold text-muted-foreground">{tl("manba yo'q")}</span> : fmt.amount(t.expenses), undefined],
    [tl("Oy oxiridagi qarz"), fmt.amount(t.debt), "danger"],
    [tl("Avanslar"), fmt.amount(t.credit), undefined],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map(([label, value, tone]) => <Stat key={label} label={label} tone={tone}>{value}</Stat>)}
    </div>
  );
}

export default function ReportPage({ params }: { params: { id: string } }) {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const report = useApi(["accounting", params.id], () => api.accounting.get(params.id));
  const { data: branches = [] } = useBranches();
  const [confirm, setConfirm] = useState<"approve" | "archive" | "correct" | null>(null);
  const [downloading, setDownloading] = useState(false);
  const r = report.data;
  const refresh = useApiMutation(() => api.accounting.generate(r!.month, r!.branchId), { invalidate: ["accounting"], success: tl("Qoralama joriy ma'lumotlardan yangilandi") });
  const approve = useApiMutation(() => api.accounting.approve(r!.id), { invalidate: ["accounting", "audit"], success: tl("Hisobot tasdiqlandi — oy yopildi"), onSuccess: () => setConfirm(null) });
  const archive = useApiMutation(() => api.accounting.archive(r!.id), { invalidate: ["accounting", "audit"], success: tl("Arxivlandi"), onSuccess: () => setConfirm(null) });
  const correct = useApiMutation((reason: string) => api.accounting.correct(r!.id, reason), { invalidate: ["accounting", "audit"], success: (n) => tl("Tuzatish versiyasi v{0} ochildi — oy vaqtincha ochiq", n.version), onSuccess: (n) => { setConfirm(null); navigate(`/accounting/${n.id}`); } });
  if (report.error) return <Page><ErrorState error={report.error} onRetry={() => report.refetch()} /></Page>;
  if (!r) return <PageLoading />;
  const finished = r.month < todayIso().slice(0, 7);
  const branchLabel = r.branchId ? tl("{0} filiali", branches.find((b) => b.id === r.branchId)?.name ?? r.branchId) : tl("Barcha filiallar");
  const download = async () => {
    setDownloading(true);
    try { await downloadAccountingWorkbook(r, branchLabel, r.branchId ?? "ALL"); toast({ title: tl("Excel fayl yuklab olindi") }); }
    catch (e) { toast({ variant: "destructive", title: tl("Excel yaratilmadi"), description: e instanceof Error ? e.message : "" }); }
    finally { setDownloading(false); }
  };
  const pending = approve.isPending || archive.isPending || correct.isPending;

  return (
    <Page>
      <PageHeader back={{ href: `/reports?section=accounting&month=${r.month}${r.branchId ? `&branch=${r.branchId}` : ""}`, label: tl("Hisobotlar") }} title={<span className="flex flex-wrap items-center gap-3">{fmt.month(r.month)} · v{r.version}<MoneyBadge kind="report" value={r.status} /></span>}
        subtitle={<>{tl("Yaratildi")}{" "}{fmt.dateTime(r.generatedAt)} · {r.automatic ? tl("avtomatik (oy yakuni)") : r.generatedByName}{r.approvedAt && <>{tlx("· tasdiqladi {0}, {1}", r.approvedByName, fmt.dateTime(r.approvedAt))}</>}{r.correctionReason && <>{tlx("· tuzatish sababi: {0}", r.correctionReason)}</>}</>}
        actions={<>
          {r.status === "draft" && can("accounting.approve") && <Button variant="outline" onClick={() => refresh.mutate(undefined)} disabled={refresh.isPending}>{refresh.isPending ? <Spinner /> : <RefreshCw />}{tl("Yangilash")}</Button>}
          {r.status === "draft" && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("approve")} disabled={!r.checksOk || !finished} title={!finished ? tl("Oy tugagach tasdiqlanadi") : !r.checksOk ? tl("Tekshiruvlar o'tmagan") : undefined}><ShieldCheck />{tl("Tasdiqlash")}</Button>}
          {r.status === "approved" && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("archive")}><Archive />{tl("Arxivlash")}</Button>}
          {(r.status === "approved" || r.status === "archived") && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("correct")}><Undo2 />{tl("Tuzatish versiyasi")}</Button>}
          <Button onClick={download} disabled={downloading}>{downloading ? <Spinner /> : <Download />}{tl("Excel yuklab olish")}</Button>
        </>} />
      {r.status === "draft" && !finished && <p className="rounded-md bg-warning-soft px-4 py-2.5 text-[13px] text-warning">{tl("Oy hali tugamagan — bu oraliq ko'rinish. Tasdiqlash oy tugagach mumkin.")}</p>}
      {r.status === "superseded" && <p className="rounded-md bg-muted px-4 py-2.5 text-[13px]">{tl("Bu eski versiya. Yangi tasdiqlangan versiya arxivda.")}</p>}
      <TotalsCards r={r} />
      <Panel title={tl("Tekshiruvlar")} actions={r.checksOk ? <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-success"><CheckCircle2 className="h-4 w-4" />{tl("Hammasi mos")}</span> : <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-destructive"><XCircle className="h-4 w-4" />{tl("Farq topildi")}</span>}>
        <ul className="divide-y text-[13px]">
          {r.checks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
              {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label={tl("Mos")} /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-label={tl("Farq")} />}
              <span className="min-w-0 flex-1">{c.label}</span>
              <span className="num text-muted-foreground">{fmt.amount(c.expected)} / {fmt.amount(c.actual)}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Tabs defaultValue={r.sheets[0]?.code}>
        <TabsList className="h-auto w-full flex-wrap justify-start">{r.sheets.map((s) => <TabsTrigger key={s.code} value={s.code} className="text-xs">{s.name} <span className="ml-1 text-muted-foreground">({s.rows.length})</span></TabsTrigger>)}</TabsList>
        {r.sheets.map((s) => <TabsContent key={s.code} value={s.code}><SheetPreview sheet={s} /></TabsContent>)}
      </Tabs>
      <ConfirmDialog open={confirm === "approve"} onClose={() => setConfirm(null)} title={tl("{0} hisobotini tasdiqlash", fmt.month(r.month))} confirmLabel={tl("Tasdiqlash")} pending={pending} onConfirm={() => approve.mutate(undefined)}
        description={tl("Tasdiqlangach oy yopiladi: shu oy sanasi bilan to'lov qo'shib, bekor qilib yoki o'zgartirib bo'lmaydi. Kerak bo'lsa keyin tuzatish versiyasi ochiladi.")} />
      <ConfirmDialog open={confirm === "archive"} onClose={() => setConfirm(null)} title={tl("Arxivga o'tkazish")} confirmLabel={tl("Arxivlash")} pending={pending} onConfirm={() => archive.mutate(undefined)} description={tl("Hisobot o'zgarmaydi, faqat arxiv deb belgilanadi.")} />
      <ConfirmDialog open={confirm === "correct"} onClose={() => setConfirm(null)} title={tl("Tuzatish versiyasini ochish")} confirmLabel={tl("Ochish")} pending={pending} onConfirm={(reason) => correct.mutate(reason)}
        description={tl("Oy vaqtincha ochiladi, yangi qoralama yaratiladi. Yangi versiya tasdiqlanganda eskisi 'eskirgan' bo'ladi; ikkalasi ham saqlanadi.")} reason={{ label: tl("Tuzatish sababi"), placeholder: tl("Masalan: 12-noyabrdagi to'lov noto'g'ri usul bilan kiritilgan") }} />
    </Page>
  );
}
