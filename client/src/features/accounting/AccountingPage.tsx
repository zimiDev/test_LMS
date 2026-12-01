import { useState } from "react";
import { useLocation } from "wouter";
import { CheckCircle2, Download, FileSpreadsheet, XCircle } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { downloadAccountingWorkbook } from "@/lib/accountingExcel";
import type { MonthlyReportSummary } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, Field, Money, MoneyBadge, Page, PageHeader, Panel, RowLink, Spinner, fmt, todayIso, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export default function AccountingPage() {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const [month, setMonth] = useState(lastMonth());
  const list = useApi(["accounting"], () => api.accounting.list());
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (id: string) => { setBusy(id); try { const r = await api.accounting.get(id); await downloadAccountingWorkbook(r, session?.user.branchId ? "Filial" : "Barcha filiallar"); toast({ title: "Excel fayl yuklab olindi" }); } catch (e) { toast({ variant: "destructive", title: "Excel yaratilmadi", description: e instanceof Error ? e.message : "" }); } finally { setBusy(null); } };
  const gen = useApiMutation((m: string) => api.accounting.generate(m), { invalidate: ["accounting", "audit"], success: (r) => `${fmt.month(r.month)} hisoboti tayyor (v${r.version})`, onSuccess: (r) => navigate(`/accounting/${r.id}`) });
  const columns: Column<MonthlyReportSummary>[] = [
    { key: "m", header: "Oy", cell: (r) => <span><RowLink onClick={() => navigate(`/accounting/${r.id}`)}>{fmt.month(r.month)}</RowLink><span className="block text-xs text-muted-foreground">Versiya {r.version}{r.correctionReason && ` · tuzatish`}</span></span>, sortValue: (r) => r.month + r.version },
    { key: "s", header: "Holat", cell: (r) => <MoneyBadge kind="report" value={r.status} /> },
    { key: "c", header: "Tekshiruv", cell: (r) => r.checksOk ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />Mos</span> : <span className="inline-flex items-center gap-1 font-semibold text-destructive"><XCircle className="h-4 w-4" aria-hidden />Farq bor</span> },
    { key: "r", header: "Tushum", align: "right", cell: (r) => <Money value={r.totals.received - r.totals.refunds} /> },
    { key: "d", header: "Qarz (oy oxiri)", align: "right", cell: (r) => <Money value={r.totals.debt} tone="debt" /> },
    { key: "t", header: "Tranzaksiyalar", align: "right", cell: (r) => <span className="num">{r.totals.transactions}</span> },
    { key: "g", header: "Yaratildi", cell: (r) => <span className="text-[13px]">{fmt.dateTime(r.generatedAt)}<span className="block text-xs text-muted-foreground">{r.automatic ? "Avtomatik (oy yakuni)" : r.generatedByName}</span></span> },
    { key: "a", header: "Tasdiqladi", cell: (r) => r.approvedAt ? <span className="text-[13px]">{r.approvedByName}<span className="block text-xs text-muted-foreground">{fmt.dateTime(r.approvedAt)}</span></span> : <span className="text-muted-foreground">—</span> },
    { key: "x", header: <span className="sr-only">Yuklab olish</span>, align: "right", cell: (r) => <Button size="sm" variant="outline" disabled={busy === r.id} aria-label={`${fmt.month(r.month)} v${r.version} — Excel yuklab olish`} onClick={(e) => { e.stopPropagation(); download(r.id); }}>{busy === r.id ? <Spinner /> : <Download />}Excel</Button> },
  ];
  return (
    <Page>
      <PageHeader title="Oylik buxgalteriya hisoboti" subtitle="Har oyning 1-sanasida o'tgan oy uchun qoralama avtomatik tayyorlanadi. Ko'rib chiqing → tasdiqlang → Excel yuklab oling." />
      {can("accounting.export") && (
        <Panel title="Hisobot tayyorlash" bodyClassName="flex flex-wrap items-end gap-3 p-4">
          <Field label="Oy" className="w-48"><Input type="month" value={month} max={todayIso().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></Field>
          <Button onClick={() => gen.mutate(month)} disabled={!month || gen.isPending}>{gen.isPending ? <Spinner /> : <FileSpreadsheet />}Hisobotni yaratish / yangilash</Button>
          <p className="max-w-xl text-xs text-muted-foreground">Qoralama har safar joriy ma'lumotlardan qayta hisoblanadi. Tasdiqlangan oy yopiladi: unga to'lov kiritib yoki o'zgartirib bo'lmaydi — faqat "Tuzatish versiyasi" orqali.</p>
        </Panel>
      )}
      <Panel title="Hisobotlar arxivi">
        <DataTable caption="Oylik hisobotlar" columns={columns} rows={list.data} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={(r) => r.id} onRowClick={(r) => navigate(`/accounting/${r.id}`)} />
      </Panel>
    </Page>
  );
}
