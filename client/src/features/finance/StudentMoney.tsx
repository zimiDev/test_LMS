/** "To'lovlar" tab of the student card: what is owed, what was paid, and the tools to fix mistakes. */
import { useState } from "react";
import { Plus, Undo2 } from "lucide-react";
import type { Obligation, PaymentRow, StudentAccount } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, EmptyState, ErrorState, Money, MoneyBadge, PageLoading, fmt } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { netFee, scheduleText } from "@/domain/billing";
import { useBillingSettings } from "@/features/shared/refs";
import { AccountLine, AdjustDialog, ObligationBadge, BillingDialog, CorrectDialog, PaymentDialog, VoidDialog } from "./components";

const discountText = (d: StudentAccount["enrollments"][number]["currentDiscount"]) => (d.kind === "percent" ? `−${d.value}% (${d.reason})` : d.kind === "amount" ? `−${fmt.money(d.value)} (${d.reason})` : "");

export function StudentMoney({ studentId }: { studentId: string }) {
  const { can } = useAuth();
  const account = useApi(["accounts", studentId], () => api.students.account(studentId));
  const { data: rules } = useBillingSettings();
  const [pay, setPay] = useState<"payment" | "refund" | null>(null);
  const [adjust, setAdjust] = useState<Obligation | null>(null);
  const [billing, setBilling] = useState<StudentAccount["enrollments"][number] | null>(null);
  const [voiding, setVoiding] = useState<PaymentRow | null>(null);
  const [correcting, setCorrecting] = useState<PaymentRow | null>(null);
  if (account.error) return <ErrorState error={account.error} onRetry={() => account.refetch()} />;
  const a = account.data;
  if (!a) return <PageLoading />;
  const courseOf = (enrollmentId: string) => a.enrollments.find((e) => e.id === enrollmentId);
  const correct = can("payments.correct");

  return (
    <div className="flex flex-col gap-4">
      <AccountLine a={a} />
      <div className="flex flex-wrap gap-2">
        {can("payments.write") && <Button size="sm" onClick={() => setPay("payment")}><Plus />To'lov qabul qilish</Button>}
        {correct && a.refundable > 0 && <Button size="sm" variant="outline" onClick={() => setPay("refund")}><Undo2 />Ortiqchasini qaytarish ({fmt.money(a.refundable)})</Button>}
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-[15px] font-bold">Kurslar bo'yicha to'lov sharti</h3>
        {a.enrollments.length === 0 && <p className="text-[13px] text-muted-foreground">Kursga yozilmagan.</p>}
        {a.enrollments.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[13px]">
            <span className="min-w-0"><b>{e.courseName}</b> · {e.groupName} <span className="text-muted-foreground">({e.id})</span>
              <span className="block text-muted-foreground">{fmt.money(e.currentFee)}/oy{discountText(e.currentDiscount) && ` ${discountText(e.currentDiscount)}`} → <b className="text-foreground">{fmt.money(netFee({ monthlyFee: e.currentFee, discount: e.currentDiscount }, rules?.roundTo ?? 1))}</b>
                {rules && <> · {scheduleText(e.billing.mode, e.startDate, rules)}</>}{e.status !== "active" && ` · ${e.status === "frozen" ? "muzlatilgan" : "tugagan"}`}</span></span>
            {correct && (e.status === "active" || e.status === "frozen") && <Button size="sm" variant="ghost" onClick={() => setBilling(e)}>Narx / chegirma</Button>}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-[15px] font-bold">Oylik to'lovlar</h3>
        <div className="rounded-md border">
          <DataTable caption="Oylik to'lov majburiyatlari" rows={a.obligations} rowKey={(o) => o.id} pageSize={12} empty={<EmptyState title="Hali to'lov davri yo'q" />}
            columns={[
              { key: "m", header: "Oy", cell: (o) => <span><b>{fmt.month(o.month)}</b><span className="block text-xs text-muted-foreground">{courseOf(o.enrollmentId)?.courseName}{o.prorated && " · qisman oy"}</span></span> },
              { key: "d", header: "Muddat", cell: (o) => <span className="num text-[13px]">{fmt.date(o.dueDate)}{o.overdueDays > 0 && <span className="block text-xs font-semibold text-destructive">{o.overdueDays} kun kechikdi</span>}</span> },
              { key: "a", header: "Summa", align: "right", cell: (o) => <span className="num text-[13px]">{fmt.amount(o.amount)}{(o.discountAmount > 0 || o.adjustmentAmount > 0) && <span className="block text-xs text-muted-foreground">{fmt.amount(o.baseAmount)}{o.discountAmount > 0 && ` −${fmt.amount(o.discountAmount)}`}{o.adjustmentAmount > 0 && ` −${fmt.amount(o.adjustmentAmount)}`}</span>}</span> },
              { key: "p", header: "To'langan", align: "right", cell: (o) => <Money value={o.paidAmount} tone="muted" className="text-[13px]" /> },
              { key: "s", header: "Holat", cell: (o) => <ObligationBadge o={o} /> },
              { key: "x", header: <span className="sr-only">Amal</span>, align: "right", cell: (o) => correct && o.amount > 0 && o.status !== "upcoming" && o.status !== "frozen" ? <Button size="sm" variant="ghost" onClick={() => setAdjust(o)}>Kamaytirish</Button> : null },
            ]} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-[15px] font-bold">To'lovlar tarixi</h3>
        <div className="rounded-md border">
          <DataTable caption="To'lovlar tarixi" rows={a.payments} rowKey={(p) => p.id} pageSize={10} empty={<EmptyState title="Hali to'lov yo'q" />}
            columns={[
              { key: "d", header: "Sana", cell: (p) => <span className="num text-[13px]">{fmt.date(p.date)}<span className="block text-xs text-muted-foreground">{p.receiptNo}</span></span> },
              { key: "a", header: "Summa", align: "right", cell: (p) => <span className={p.status === "voided" ? "text-muted-foreground line-through" : ""}><Money value={p.kind === "refund" ? -p.amount : p.amount} className="text-[13px]" /></span> },
              { key: "m", header: "Usul", cell: (p) => <span className="text-[13px]">{p.methodName}<span className="block text-xs text-muted-foreground">{p.status === "voided" ? `Bekor: ${p.voidReason}` : p.kind === "refund" ? `Qaytarish: ${p.note}` : p.courseName}</span></span> },
              { key: "x", header: <span className="sr-only">Amal</span>, align: "right", cell: (p) => correct && p.status === "active" ? <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setCorrecting(p)}>Tuzatish</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => setVoiding(p)}>Bekor</Button></span> : null },
            ]} />
        </div>
      </section>

      <PaymentDialog open={!!pay} kind={pay ?? "payment"} studentId={studentId} onClose={() => setPay(null)} />
      <AdjustDialog studentId={studentId} obligation={adjust} onClose={() => setAdjust(null)} />
      <BillingDialog target={billing} onClose={() => setBilling(null)} />
      <VoidDialog payment={voiding} onClose={() => setVoiding(null)} />
      <CorrectDialog payment={correcting} onClose={() => setCorrecting(null)} />
    </div>
  );
}
