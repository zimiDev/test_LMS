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

import { tl, tlx } from "@/lib/i18n";
const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export default function AccountingPage() {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const [month, setMonth] = useState(lastMonth());
  const list = useApi(["accounting"], () => api.accounting.list());
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (id: string) => { setBusy(id); try { const r = await api.accounting.get(id); await downloadAccountingWorkbook(r, session?.user.branchId ? tl("Filial") : tl("Barcha filiallar")); toast({ title: tl("Excel fayl yuklab olindi") }); } catch (e) { toast({ variant: "destructive", title: tl("Excel yaratilmadi"), description: e instanceof Error ? e.message : "" }); } finally { setBusy(null); } };
  const gen = useApiMutation((m: string) => api.accounting.generate(m), { invalidate: ["accounting", "audit"], success: (r) => tl("{0} hisoboti tayyor (v{1})", fmt.month(r.month), r.version), onSuccess: (r) => navigate(`/accounting/${r.id}`) });
  const columns: Column<MonthlyReportSummary>[] = [
    { key: "m", header: tl("Oy"), cell: (r) => <span><RowLink onClick={() => navigate(`/accounting/${r.id}`)}>{fmt.month(r.month)}</RowLink><span className="block text-xs text-muted-foreground">{tlx("Versiya {0}{1}", r.version, r.correctionReason && tl(" · tuzatish"))}</span></span>, sortValue: (r) => r.month + r.version },
    { key: "s", header: tl("Holat"), cell: (r) => <MoneyBadge kind="report" value={r.status} /> },
    { key: "c", header: tl("Tekshiruv"), cell: (r) => r.checksOk ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />{tl("Mos")}</span> : <span className="inline-flex items-center gap-1 font-semibold text-destructive"><XCircle className="h-4 w-4" aria-hidden />{tl("Farq bor")}</span> },
    { key: "r", header: tl("Tushum"), align: "right", cell: (r) => <Money value={r.totals.received - r.totals.refunds} /> },
    { key: "d", header: tl("Qarz (oy oxiri)"), align: "right", cell: (r) => <Money value={r.totals.debt} tone="debt" /> },
    { key: "t", header: tl("Tranzaksiyalar"), align: "right", cell: (r) => <span className="num">{r.totals.transactions}</span> },
    { key: "g", header: tl("Yaratildi"), cell: (r) => <span className="text-[13px]">{fmt.dateTime(r.generatedAt)}<span className="block text-xs text-muted-foreground">{r.automatic ? tl("Avtomatik (oy yakuni)") : r.generatedByName}</span></span> },
    { key: "a", header: tl("Tasdiqladi"), cell: (r) => r.approvedAt ? <span className="text-[13px]">{r.approvedByName}<span className="block text-xs text-muted-foreground">{fmt.dateTime(r.approvedAt)}</span></span> : <span className="text-muted-foreground">—</span> },
    { key: "x", header: <span className="sr-only">{tl("Yuklab olish")}</span>, align: "right", cell: (r) => <Button size="sm" variant="outline" disabled={busy === r.id} aria-label={tl("{0} v{1} — Excel yuklab olish", fmt.month(r.month), r.version)} onClick={(e) => { e.stopPropagation(); download(r.id); }}>{busy === r.id ? <Spinner /> : <Download />}{tl("Excel")}</Button> },
  ];
  return (
    <Page>
      <PageHeader title={tl("Oylik buxgalteriya hisoboti")} subtitle={tl("Har oyning 1-sanasida o'tgan oy uchun qoralama avtomatik tayyorlanadi. Ko'rib chiqing → tasdiqlang → Excel yuklab oling.")} />
      {can("accounting.export") && (
        <Panel title={tl("Hisobot tayyorlash")} bodyClassName="flex flex-wrap items-end gap-3 p-4">
          <Field label={tl("Oy")} className="w-48"><Input type="month" value={month} max={todayIso().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></Field>
          <Button onClick={() => gen.mutate(month)} disabled={!month || gen.isPending}>{gen.isPending ? <Spinner /> : <FileSpreadsheet />}{tl("Hisobotni yaratish / yangilash")}</Button>
          <p className="max-w-xl text-xs text-muted-foreground">{tl("Qoralama har safar joriy ma'lumotlardan qayta hisoblanadi. Tasdiqlangan oy yopiladi: unga to'lov kiritib yoki o'zgartirib bo'lmaydi — faqat \"Tuzatish versiyasi\" orqali.")}</p>
        </Panel>
      )}
      <Panel title={tl("Hisobotlar arxivi")}>
        <DataTable caption={tl("Oylik hisobotlar")} columns={columns} rows={list.data} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={(r) => r.id} onRowClick={(r) => navigate(`/accounting/${r.id}`)} />
      </Panel>
    </Page>
  );
}
