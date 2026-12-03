/** Student cabinet → To'lovlarim: how much, until when, and every payment made. Read-only. */
import { useState } from "react";
import { Printer } from "lucide-react";
import type { PaymentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { EmptyState, ErrorState, Modal, Money, MoneyBadge, Page, PageHeader, PageLoading, Panel, fmt } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { ObligationBadge, Receipt, accountDueText, graceNote, obligationDueText, printReceipt } from "@/features/finance/components";

import { tl, tlx } from "@/lib/i18n";
export default function MyPaymentsPage() {
  const account = useApi(["accounts", "me"], api.finance.myAccount);
  const [receipt, setReceipt] = useState<PaymentRow | null>(null);
  if (account.error) return <Page><ErrorState error={account.error} onRetry={() => account.refetch()} /></Page>;
  const a = account.data;
  if (!a) return <PageLoading />;
  const course = (id: string) => a.enrollments.find((e) => e.id === id)?.courseName ?? "";
  const open = a.obligations.filter((o) => o.balance > 0 && o.status !== "frozen").sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const history = a.obligations.filter((o) => o.status === "paid" && o.periodStart <= new Date().toISOString().slice(0, 10)).slice(0, 12);

  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("To'lovlarim")} subtitle={tl("To'lov qachon va qancha ekanini shu yerda ko'rasiz. To'lov administratorga qilinadi.")} />
      <section className={`rounded-lg border-2 p-4 ${a.overdue > 0 ? "border-destructive bg-danger-soft" : "border-gold bg-card"}`} aria-label={tl("Hozirgi holat")}>
        <MoneyBadge kind="account" value={a.status} />
        <b className={`num mt-2 block text-2xl ${a.debt > 0 ? "text-destructive" : "text-success"}`}>{a.debt > 0 ? fmt.money(a.debt) : tl("Qarzingiz yo'q")}</b>
        {a.overdue > 0 && <p className="mt-1 text-[13px] font-semibold text-destructive">{accountDueText(a)} ({graceNote(a.overdueDueDate, a.graceDays)})</p>}
        {a.credit > 0 && <p className="mt-1 text-[13px]">{tl("Oldindan to'langan:")}{" "}<Money value={a.credit} tone="credit" /></p>}
        {a.nextDueDate && <p className="mt-1 text-[13px]">{tl("Keyingi to'lov:")}{" "}<b>{fmt.date(a.nextDueDate)}</b> · <span className="num">{fmt.money(a.nextDueAmount)}</span></p>}
      </section>

      <Panel title={tl("To'lanishi kerak")}>
        {open.length === 0 ? <EmptyState title={tl("Ochiq to'lov yo'q")} /> : (
          <ul className="divide-y text-[13px]">{open.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0"><b>{fmt.month(o.month)} · {course(o.enrollmentId)}</b><span className="block text-muted-foreground">{tl("Muddat:")}{" "}{fmt.date(o.dueDate)}{obligationDueText(o) && <span className={o.status === "overdue" ? "font-semibold text-destructive" : undefined}> · {obligationDueText(o)}</span>}</span></span>
              <span className="shrink-0 text-right"><Money value={o.balance} tone={o.status === "overdue" ? "debt" : undefined} /><span className="block"><ObligationBadge o={o} /></span></span>
            </li>
          ))}</ul>
        )}
      </Panel>

      <Panel title={tl("Kurslarim narxi")}>
        <ul className="divide-y text-[13px]">{a.enrollments.filter((e) => e.status === "active" || e.status === "frozen").map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3"><span><b>{e.courseName}</b><span className="block text-muted-foreground">{e.groupName}{e.currentDiscount.kind !== "none" && tl(" · chegirma: {0}", e.currentDiscount.kind === "percent" ? `${e.currentDiscount.value}%` : fmt.money(e.currentDiscount.value))}</span></span><span className="num">{fmt.money(e.currentFee)}{tl("/oy")}</span></li>
        ))}</ul>
      </Panel>

      <Panel title={tl("To'lovlar tarixi")}>
        {a.payments.filter((p) => p.status === "active").length === 0 ? <EmptyState title={tl("Hali to'lov yo'q")} /> : (
          <ul className="divide-y text-[13px]">{a.payments.filter((p) => p.status === "active").map((p) => (
            <li key={p.id}><button type="button" onClick={() => setReceipt(p)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted">
              <span><b>{fmt.date(p.date)}</b><span className="block text-muted-foreground">{p.kind === "refund" ? tl("Qaytarildi") : p.methodName} · {p.receiptNo}</span></span>
              <Money value={p.kind === "refund" ? -p.amount : p.amount} />
            </button></li>
          ))}</ul>
        )}
      </Panel>
      {history.length > 0 && <p className="text-xs text-muted-foreground">{tlx("Yopilgan oylar: {0}", history.map((o) => fmt.month(o.month)).filter((m, i, l) => l.indexOf(m) === i).join(", "))}</p>}
      <Modal open={!!receipt} onClose={() => setReceipt(null)} title={tl("Kvitansiya")} footer={<><Button variant="outline" onClick={() => setReceipt(null)}>{tl("Yopish")}</Button><Button onClick={printReceipt}><Printer />{tl("Chop etish")}</Button></>}>
        {receipt && <Receipt p={receipt} />}
      </Modal>
    </Page>
  );
}
