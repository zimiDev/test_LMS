import { useState , useEffect } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "wouter";
import { Download, Plus, Printer, RotateCcw } from "lucide-react";
import type { PaymentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, Drawer, FilterSelect, Money, Page, PageHeader, Panel, RowLink, SearchInput, Segmented, Toolbar, fmt, shiftIso, todayIso, useDebounced, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadWorksheet } from "@/lib/excel";
import { useBranches, usePaymentMethods } from "@/features/shared/refs";
import { CorrectDialog, PaymentDialog, Receipt, VoidDialog, printReceipt } from "./components";

import { tl } from "@/lib/i18n";
type Period = "today" | "week" | "month" | "custom";
const monthStart = () => `${todayIso().slice(0, 8)}01`;
function range(p: Period, from: string, to: string) {
  const t = todayIso();
  return p === "today" ? { from: t, to: t } : p === "week" ? { from: shiftIso(t, -6), to: t } : p === "month" ? { from: monthStart(), to: t } : { from, to };
}

export default function PaymentsPage() {
  const { can, session } = useAuth();
  const [paying, setPaying] = useState(false);
  const [s, set] = useUrlState({ q: "", period: "month", from: monthStart(), to: todayIso(), method: "", kind: "", status: "active", branch: "", page: "1", new: "", id: "" });
  useEffect(() => { if (s.new === "1") setPaying(true); }, [s.new]);
  const q = useDebounced(s.q);
  const { from, to } = range(s.period as Period, s.from, s.to);
  const multiBranch = !session?.user.branchId;
  const { data: branches = [] } = useBranches();
  const { data: methods = [] } = usePaymentMethods();
  const query = { q, from, to, methodId: s.method, kind: s.kind, status: s.status === "all" ? "" : s.status, branchId: s.branch, page: s.page, pageSize: 50 };
  const list = useApi(["payments", query], () => api.finance.payments(query), { placeholderData: keepPreviousData });
  const [voiding, setVoiding] = useState<PaymentRow | null>(null);
  const [correcting, setCorrecting] = useState<PaymentRow | null>(null);
  const current = list.data?.items.find((p) => p.id === s.id) ?? null;
  const detail = useApi(["payments", "one", s.id], () => api.finance.payment(s.id), { enabled: !!s.id && !current });
  const open = current ?? detail.data ?? null;

  const columns: Column<PaymentRow>[] = [
    { key: "d", header: tl("Sana"), cell: (p) => <span className="num whitespace-nowrap">{fmt.date(p.date)}</span>, sortValue: (p) => p.date + p.createdAt },
    { key: "s", header: tl("O'quvchi"), cell: (p) => <span><Link href={`/students/${p.studentId}?tab=money`} className="font-semibold hover:text-primary hover:underline">{p.studentName}</Link><span className="block text-xs text-muted-foreground">{p.studentCode}{multiBranch && ` · ${p.branchName}`}</span></span>, sortValue: (p) => p.studentName },
    { key: "c", header: tl("Kurs"), cell: (p) => <span className="text-[13px]">{p.courseName}</span> },
    { key: "m", header: tl("Usul"), cell: (p) => <span className="text-[13px]">{p.methodName}</span> },
    { key: "a", header: tl("Summa"), align: "right", cell: (p) => <span className={p.status === "voided" ? "text-muted-foreground line-through" : ""}><Money value={p.kind === "refund" ? -p.amount : p.amount} tone={p.kind === "refund" ? "debt" : undefined} /></span>, sortValue: (p) => p.amount },
    { key: "r", header: tl("Kvitansiya"), cell: (p) => <span className="num text-xs text-muted-foreground">{p.receiptNo}</span> },
    { key: "st", header: tl("Holat"), cell: (p) => p.status === "voided" ? <Badge variant="secondary">{tl("Bekor qilingan")}</Badge> : p.kind === "refund" ? <Badge variant="warning">{tl("Qaytarish")}</Badge> : p.correctionOf ? <Badge variant="default">{tl("Tuzatilgan")}</Badge> : <Badge variant="success">{tl("Qabul qilingan")}</Badge> },
    { key: "u", header: tl("Administrator"), cell: (p) => <span className="text-[13px] text-muted-foreground">{p.createdByName}</span> },
  ];
  const exportRows = async () => {
    const all = await api.finance.payments({ ...query, page: 1, pageSize: 500 });
    downloadWorksheet([[tl("Tranzaksiya ID"), tl("Kvitansiya"), tl("Sana"), tl("O'quvchi ID"), tl("O'quvchi"), tl("Filial"), tl("Kurs"), tl("Usul"), tl("Ref."), tl("Turi"), tl("Summa"), tl("Holat"), tl("Administrator")],
      ...all.items.map((p) => [p.id, p.receiptNo, fmt.date(p.date), p.studentCode, p.studentName, p.branchName, p.courseName, p.methodName, p.reference, p.kind === "refund" ? tl("Qaytarish") : tl("To'lov"), p.kind === "refund" ? -p.amount : p.amount, p.status === "voided" ? tl("Bekor qilingan") : tl("Faol"), p.createdByName])], `tolovlar-${from}-${to}.xlsx`);
  };

  return (
    <Page>
      <PageHeader title={tl("To'lovlar")} subtitle={list.data ? <span>{list.data.count}{" "}{tl("ta to'lov · jami")}{" "}<b className="num text-foreground">{fmt.money(list.data.sum)}</b> · {fmt.date(from)} – {fmt.date(to)}</span> : tl("Yuklanmoqda")}
        actions={<><Button variant="outline" onClick={exportRows}><Download />{tl("Excel")}</Button>{can("payments.write") && <Button onClick={() => set({ new: "1" })}><Plus />{tl("To'lov qabul qilish")}</Button>}</>} />
      <Toolbar>
        <SearchInput value={s.q} onChange={(v) => set({ q: v, page: "1" })} placeholder={tl("O'quvchi, ID yoki kvitansiya")} />
        <Segmented<Period> label={tl("Davr")} value={s.period as Period} onChange={(v) => set({ period: v, page: "1" })} options={[{ value: "today", label: tl("Bugun") }, { value: "week", label: tl("7 kun") }, { value: "month", label: tl("Shu oy") }, { value: "custom", label: tl("Tanlash") }]} />
        {s.period === "custom" && <span className="flex items-center gap-1.5"><Input type="date" aria-label={tl("Boshlanish sanasi")} className="h-9 w-[150px]" value={s.from} onChange={(e) => set({ from: e.target.value, page: "1" })} /><span aria-hidden>–</span><Input type="date" aria-label={tl("Tugash sanasi")} className="h-9 w-[150px]" value={s.to} onChange={(e) => set({ to: e.target.value, page: "1" })} /></span>}
        {multiBranch && <FilterSelect label={tl("Filial")} value={s.branch} onChange={(v) => set({ branch: v, page: "1" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterSelect label={tl("To'lov usuli")} value={s.method} onChange={(v) => set({ method: v, page: "1" })} allLabel={tl("Barcha usullar")} options={methods.map((m) => ({ value: m.id, label: m.name }))} />
        <FilterSelect label={tl("Turi")} value={s.kind} onChange={(v) => set({ kind: v, page: "1" })} allLabel={tl("To'lov va qaytarish")} options={[{ value: "payment", label: tl("Faqat to'lovlar") }, { value: "refund", label: tl("Faqat qaytarishlar") }]} />
        <FilterSelect label={tl("Holat")} value={s.status} onChange={(v) => set({ status: v || "all", page: "1" })} options={[{ value: "active", label: tl("Faol yozuvlar") }, { value: "voided", label: tl("Bekor qilinganlar") }, { value: "all", label: tl("Hammasi") }]} />
      </Toolbar>
      <Panel>
        <DataTable caption={tl("To'lovlar")} columns={columns} rows={list.data?.items} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={(p) => p.id}
          onRowClick={(p) => set({ id: p.id })} selectedKey={s.id || null}
          server={list.data ? { total: list.data.total, page: list.data.page, pageSize: list.data.pageSize, onPage: (p) => set({ page: String(p) }) } : undefined} />
      </Panel>
      <Drawer open={!!s.id} onClose={() => set({ id: "" })} title={tl("To'lov")} description={open ? `${open.receiptNo} · ${open.id}` : undefined}
        footer={open && <>
          {can("payments.correct") && open.status === "active" && <><Button variant="ghost" className="text-destructive" onClick={() => setVoiding(open)}>{tl("Bekor qilish")}</Button><Button variant="outline" onClick={() => setCorrecting(open)}><RotateCcw />{tl("Tuzatish")}</Button></>}
          <Button onClick={printReceipt}><Printer />{tl("Chek")}</Button></>}>
        {open ? <div className="flex flex-col gap-3">
          <Receipt p={open} />
          {open.correctionOf && <p className="text-[13px] text-muted-foreground">{tl("Bu yozuv")}{" "}<b className="num">{open.correctionOf}</b>{" "}{tl("to'lovini tuzatgan.")}</p>}
          {open.status === "voided" && <p className="text-[13px] text-muted-foreground">{tl("Bekor qildi:")}{" "}{open.voidedByName}, {open.voidedAt && fmt.dateTime(open.voidedAt)}{open.correctedBy && <>{" "}{tl("· o'rniga")}{" "}<button type="button" className="num font-semibold text-primary underline" onClick={() => set({ id: open.correctedBy! })}>{open.correctedBy}</button></>}</p>}
        </div> : null}
      </Drawer>
      {/* ?new=1 opens the form; after saving it is removed from the URL so a reload shows the saved payment, not a new form. */}
      {can("payments.write") && <PaymentDialog open={paying} onSaved={() => set({ new: "" })} onClose={() => { setPaying(false); set({ new: "" }); }} />}
      <VoidDialog payment={voiding} onClose={() => setVoiding(null)} />
      <CorrectDialog payment={correcting} onClose={() => setCorrecting(null)} />
    </Page>
  );
}
