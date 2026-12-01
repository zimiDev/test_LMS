import { useState } from "react";
import { useLocation } from "wouter";
import { Archive, CheckCircle2, Download, RefreshCw, ShieldCheck, Undo2, XCircle } from "lucide-react";
import type { ColumnType, ReportSheet, SheetRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, ErrorState, MoneyBadge, Page, PageHeader, PageLoading, Panel, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { downloadAccountingWorkbook } from "@/lib/accountingExcel";
import { Stat } from "@/features/finance/components";
import { cn } from "@/lib/utils";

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

function SheetPreview({ sheet }: { sheet: ReportSheet }) {
  const rows = sheet.rows.slice(0, PREVIEW_ROWS);
  const total = (key: string) => sheet.rows.reduce((t, r: SheetRow) => t + (Number(r[key]) || 0), 0);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-[12px]">
        <caption className="sr-only">{sheet.title}</caption>
        <thead><tr>{sheet.columns.map((c) => <th key={c.key} scope="col" className={cn("sticky top-0 whitespace-nowrap border-b bg-primary px-2 py-2 text-left font-semibold text-primary-foreground", numeric(c.type) && "text-right")}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} className="border-b even:bg-muted/50">{sheet.columns.map((c) => <td key={c.key} className={cn("whitespace-nowrap px-2 py-1.5", numeric(c.type) && "num text-right", c.type === "id" && "num")}>{cell(c.type, r[c.key])}</td>)}</tr>)}
          {sheet.rows.length === 0 && <tr><td colSpan={sheet.columns.length} className="px-3 py-6 text-center text-muted-foreground">Bu oyda ma'lumot yo'q</td></tr>}
        </tbody>
        <tfoot><tr className="bg-gold-soft font-bold">{sheet.columns.map((c, i) => <td key={c.key} className={cn("whitespace-nowrap px-2 py-2", numeric(c.type) && "num text-right")}>{i === 0 ? `JAMI (${sheet.rows.length})` : sheet.totalKeys.includes(c.key) ? cell(c.type === "pct" ? "int" : c.type, total(c.key)) : ""}</td>)}</tr></tfoot>
      </table>
      {sheet.rows.length > PREVIEW_ROWS && <p className="border-t px-3 py-2 text-xs text-muted-foreground">Ekranda birinchi {PREVIEW_ROWS} ta qator. Excel faylida hammasi ({sheet.rows.length}).</p>}
    </div>
  );
}

export default function ReportPage({ params }: { params: { id: string } }) {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const report = useApi(["accounting", params.id], () => api.accounting.get(params.id));
  const [confirm, setConfirm] = useState<"approve" | "archive" | "correct" | null>(null);
  const [downloading, setDownloading] = useState(false);
  const r = report.data;
  const refresh = useApiMutation(() => api.accounting.generate(r!.month), { invalidate: ["accounting"], success: "Qoralama joriy ma'lumotlardan yangilandi" });
  const approve = useApiMutation(() => api.accounting.approve(r!.id), { invalidate: ["accounting", "audit"], success: "Hisobot tasdiqlandi — oy yopildi", onSuccess: () => setConfirm(null) });
  const archive = useApiMutation(() => api.accounting.archive(r!.id), { invalidate: ["accounting", "audit"], success: "Arxivlandi", onSuccess: () => setConfirm(null) });
  const correct = useApiMutation((reason: string) => api.accounting.correct(r!.id, reason), { invalidate: ["accounting", "audit"], success: (n) => `Tuzatish versiyasi v${n.version} ochildi — oy vaqtincha ochiq`, onSuccess: (n) => { setConfirm(null); navigate(`/accounting/${n.id}`); } });
  if (report.error) return <Page><ErrorState error={report.error} onRetry={() => report.refetch()} /></Page>;
  if (!r) return <PageLoading />;
  const finished = r.month < todayIso().slice(0, 7);
  const download = async () => {
    setDownloading(true);
    try { await downloadAccountingWorkbook(r, session?.user.branchId ? "Filial" : "Barcha filiallar"); toast({ title: "Excel fayl yuklab olindi" }); }
    catch (e) { toast({ variant: "destructive", title: "Excel yaratilmadi", description: e instanceof Error ? e.message : "" }); }
    finally { setDownloading(false); }
  };
  const pending = approve.isPending || archive.isPending || correct.isPending;

  return (
    <Page>
      <PageHeader back={{ href: "/accounting", label: "Oylik hisobotlar" }} title={<span className="flex flex-wrap items-center gap-3">{fmt.month(r.month)} · v{r.version}<MoneyBadge kind="report" value={r.status} /></span>}
        subtitle={<>Yaratildi {fmt.dateTime(r.generatedAt)} · {r.automatic ? "avtomatik (oy yakuni)" : r.generatedByName}{r.approvedAt && <> · tasdiqladi {r.approvedByName}, {fmt.dateTime(r.approvedAt)}</>}{r.correctionReason && <> · tuzatish sababi: {r.correctionReason}</>}</>}
        actions={<>
          {r.status === "draft" && can("accounting.export") && <Button variant="outline" onClick={() => refresh.mutate(undefined)} disabled={refresh.isPending}>{refresh.isPending ? <Spinner /> : <RefreshCw />}Yangilash</Button>}
          {r.status === "draft" && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("approve")} disabled={!r.checksOk || !finished} title={!finished ? "Oy tugagach tasdiqlanadi" : !r.checksOk ? "Tekshiruvlar o'tmagan" : undefined}><ShieldCheck />Tasdiqlash</Button>}
          {r.status === "approved" && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("archive")}><Archive />Arxivlash</Button>}
          {(r.status === "approved" || r.status === "archived") && can("accounting.approve") && <Button variant="outline" onClick={() => setConfirm("correct")}><Undo2 />Tuzatish versiyasi</Button>}
          <Button onClick={download} disabled={downloading}>{downloading ? <Spinner /> : <Download />}Excel yuklab olish</Button>
        </>} />
      {r.status === "draft" && !finished && <p className="rounded-md bg-warning-soft px-4 py-2.5 text-[13px] text-warning">Oy hali tugamagan — bu oraliq ko'rinish. Tasdiqlash oy tugagach mumkin.</p>}
      {r.status === "superseded" && <p className="rounded-md bg-muted px-4 py-2.5 text-[13px]">Bu eski versiya. Yangi tasdiqlangan versiya arxivda.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Qabul qilingan">{fmt.amount(r.totals.received)}</Stat>
        <Stat label="Qaytarilgan">{fmt.amount(r.totals.refunds)}</Stat>
        <Stat label="Hisoblangan">{fmt.amount(r.totals.charged)}</Stat>
        <Stat label="Chegirmalar">{fmt.amount(r.totals.discounts)}</Stat>
        <Stat label="Qarz (oy oxiri)" tone="danger">{fmt.amount(r.totals.debt)}</Stat>
        <Stat label="Tranzaksiyalar">{r.totals.transactions}</Stat>
      </div>
      <Panel title="Tekshiruvlar" actions={r.checksOk ? <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-success"><CheckCircle2 className="h-4 w-4" />Hammasi mos</span> : <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-destructive"><XCircle className="h-4 w-4" />Farq topildi</span>}>
        <ul className="divide-y text-[13px]">
          {r.checks.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
              {c.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Mos" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-label="Farq" />}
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
      <ConfirmDialog open={confirm === "approve"} onClose={() => setConfirm(null)} title={`${fmt.month(r.month)} hisobotini tasdiqlash`} confirmLabel="Tasdiqlash" pending={pending} onConfirm={() => approve.mutate(undefined)}
        description="Tasdiqlangach oy yopiladi: shu oy sanasi bilan to'lov qo'shib, bekor qilib yoki o'zgartirib bo'lmaydi. Kerak bo'lsa keyin tuzatish versiyasi ochiladi." />
      <ConfirmDialog open={confirm === "archive"} onClose={() => setConfirm(null)} title="Arxivga o'tkazish" confirmLabel="Arxivlash" pending={pending} onConfirm={() => archive.mutate(undefined)} description="Hisobot o'zgarmaydi, faqat arxiv deb belgilanadi." />
      <ConfirmDialog open={confirm === "correct"} onClose={() => setConfirm(null)} title="Tuzatish versiyasini ochish" confirmLabel="Ochish" pending={pending} onConfirm={(reason) => correct.mutate(reason)}
        description="Oy vaqtincha ochiladi, yangi qoralama yaratiladi. Yangi versiya tasdiqlanganda eskisi 'eskirgan' bo'ladi; ikkalasi ham saqlanadi." reason={{ label: "Tuzatish sababi", placeholder: "Masalan: 12-noyabrdagi to'lov noto'g'ri usul bilan kiritilgan" }} />
    </Page>
  );
}
