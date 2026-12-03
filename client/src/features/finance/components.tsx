import { Link } from "wouter";
/**
 * Money building blocks shared by registration, the student card, payments,
 * debts and the student's own cabinet.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Printer, Search } from "lucide-react";
import logo from "@/assets/kingdom-logo.png";
import type { BalanceSummary, DebtRow, Discount, DiscountKind, Obligation, PaymentRow, StudentAccount, StudentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { MONEY, useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Field, FilterSelect, Modal, Money, MoneyBadge, MoneyInput, Segmented, Spinner, fmt, todayIso, useDebounced } from "@/components/kit";
import { diffDays, dueState } from "@/domain/billing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useBranches, usePaymentMethods } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

import { tl, tlx } from "@/lib/i18n";
// ---- status vocabulary ----------------------------------------------------------------
/**
 * Words for one unpaid month, from the shared `dueState` (domain/billing.ts, Tashkent date):
 * "3 kundan keyin" · "Ertaga" · "Bugun to'lanadi" · "Imtiyoz: 2 kun qoldi" · "11 kun kechikkan".
 * Overdue starts only after the deadline = due date + grace days.
 */
export function dueText(dueDate: string | null, graceDays = 0) {
  if (!dueDate) return "—";
  const s = dueState(dueDate, graceDays, todayIso());
  return s.kind === "overdue" ? tl("{0} kun kechikkan", s.days)
    : s.kind === "today" ? tl("Bugun to'lanadi")
    : s.kind === "grace" ? (s.daysLeft === 0 ? tl("Imtiyozning oxirgi kuni") : tl("Imtiyoz: {0} kun qoldi", s.daysLeft))
    : s.days === 1 ? tl("Ertaga") : tl("{0} kundan keyin", s.days);
}
/** Where an overdue count starts: "muddat 19-noyabr + 3 kun imtiyoz". */
export function graceNote(dueDate: string | null, graceDays: number) {
  if (!dueDate) return "";
  return graceDays > 0 ? tl("muddat {0} + {1} kun imtiyoz", fmt.date(dueDate), graceDays) : tl("muddat {0}", fmt.date(dueDate));
}
/** Text for one month (the obligation carries its own deadline = due date + grace). Paid months have no due text. */
export function obligationDueText(o: Pick<Obligation, "dueDate" | "deadline" | "balance" | "status">) {
  if (o.balance <= 0 || o.status === "frozen") return "";
  return dueText(o.dueDate, diffDays(o.deadline, o.dueDate));
}
/** Text for an account's oldest overdue month ("11 kun kechikkan"), or the next due month. */
export function accountDueText(a: Pick<BalanceSummary, "overdue" | "overdueDueDate" | "graceDays" | "nextDueDate">, fallbackDueDate: string | null = null) {
  if (a.overdue > 0 && a.overdueDueDate) return dueText(a.overdueDueDate, a.graceDays);
  return dueText(a.nextDueDate ?? fallbackDueDate, a.graceDays);
}
/**
 * One badge per obligation. Partial and overdue are independent facts, so an
 * overdue month that is partly paid shows both ("Muddati o'tgan" + "qisman").
 * Between the due date and the deadline the month is in its grace period: not overdue yet.
 */
export function ObligationBadge({ o }: { o: Pick<Obligation, "status" | "dueDate" | "paidAmount" | "balance"> }) {
  const today = todayIso();
  const partial = o.paidAmount > 0 && o.balance > 0;
  const inGrace = o.balance > 0 && o.status !== "overdue" && o.status !== "upcoming" && !!o.dueDate && o.dueDate < today;
  const [label, cls] = o.status === "paid" ? [tl("To'langan"), "bg-success-soft text-success"]
    : o.status === "frozen" ? [tl("Muzlatilgan"), "bg-muted text-foreground"]
    : o.status === "overdue" ? [tl("Muddati o'tgan"), "bg-danger-soft text-destructive"]
    : o.dueDate === today ? [tl("Bugun to'lanadi"), "bg-warning-soft text-warning"]
    : inGrace ? [tl("Imtiyoz muddatida"), "bg-warning-soft text-warning"]
    : partial ? [tl("Qisman to'langan"), "bg-warning-soft text-warning"]
    : [tl("Muddati kelmagan"), "bg-muted text-foreground"];
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={cn("inline-flex h-[22px] items-center whitespace-nowrap rounded-sm px-2 text-xs font-semibold", cls)}>{label}</span>
      {partial && (o.status === "overdue" || o.dueDate === today || inGrace) && <span className="inline-flex h-[22px] items-center rounded-sm border px-1.5 text-xs font-semibold text-warning">{tl("qisman")}</span>}
    </span>
  );
}
/** Debt-row badge using the same words. */
export function DebtBadge({ r }: { r: Pick<DebtRow, "overdue" | "dueToday" | "partial" | "debt" | "status" | "oldestDueDate"> }) {
  const status = r.overdue > 0 ? "overdue" : r.debt === 0 && r.status === "clear" ? "paid" : r.debt > 0 ? "pending" : "upcoming";
  return <ObligationBadge o={{ status, dueDate: r.dueToday ? todayIso() : r.oldestDueDate ?? "9999-12-31", paidAmount: r.partial ? 1 : 0, balance: r.debt || 1 }} />;
}

// ---- account summary ------------------------------------------------------------------
/** One-line answer to "how is this student doing with payments?" */
export function AccountLine({ a, compact }: { a: BalanceSummary; compact?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]", !compact && "rounded-md border bg-card px-3 py-2.5")}>
      <MoneyBadge kind="account" value={a.status} />
      {a.debt > 0 && <span>{tl("Qarz:")}{" "}<Money value={a.debt} tone="debt" /></span>}
      {a.overdue > 0 && <span className="text-destructive">{tl("Muddati o'tgan:")}{" "}<b className="num">{fmt.money(a.overdue)}</b> · {tl("{0} kun kechikkan", a.overdueDays)} <span className="text-muted-foreground">({graceNote(a.overdueDueDate, a.graceDays)})</span></span>}
      {a.credit > 0 && <span>{tl("Avans:")}{" "}<Money value={a.credit} tone="credit" /></span>}
      {a.nextDueDate && <span className="text-muted-foreground">{tl("Keyingi to'lov:")}{" "}<b className="text-foreground">{fmt.date(a.nextDueDate)}</b> · <span className="num">{fmt.money(a.nextDueAmount)}</span></span>}
      {a.status === "clear" && !a.nextDueDate && <span className="text-muted-foreground">{tl("Qarz yo'q")}</span>}
    </div>
  );
}

// ---- student picker ---------------------------------------------------------------------
export function StudentPicker({ onPick }: { onPick: (s: StudentRow) => void }) {
  const [q, setQ] = useState("");
  const term = useDebounced(q.trim(), 200);
  const list = useApi(["students", "picker", term], () => api.students.list({ q: term, pageSize: 8 }), { enabled: term.length >= 2 });
  return (
    <div className="flex flex-col gap-2">
      <label className="relative flex items-center">
        <span className="sr-only">{tl("O'quvchini qidirish")}</span>
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tl("Ism, telefon yoki ID (KE-…)")} className="pl-9" />
      </label>
      {term.length < 2 ? <p className="text-[13px] text-muted-foreground">{tl("Kamida 2 ta harf yoki raqam yozing.")}</p> : list.isLoading ? <p className="text-[13px] text-muted-foreground">{tl("Qidirilmoqda…")}</p> : (
        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border" role="listbox" aria-label={tl("Topilgan o'quvchilar")}>
          {(list.data?.items ?? []).map((s) => (
            <li key={s.id}><button type="button" role="option" aria-selected={false} onClick={() => onPick(s)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted pointer-coarse:py-3">
              <span className="min-w-0"><b className="block truncate">{fmt.name(s)}</b><span className="block truncate text-xs text-muted-foreground">{s.code} · {s.phone} · {s.groupNames.join(", ") || tl("Guruhsiz")}</span></span>
              {s.account && <span className="shrink-0 text-right text-xs">{s.account.debt > 0 ? <Money value={s.account.debt} tone="debt" /> : <MoneyBadge kind="account" value={s.account.status} />}</span>}
            </button></li>
          ))}
          {list.data?.items.length === 0 && <li className="px-3 py-3 text-[13px] text-muted-foreground">{tl("Hech kim topilmadi")}</li>}
        </ul>
      )}
    </div>
  );
}

// ---- method chips ------------------------------------------------------------------------------
export function MethodPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data: methods = [] } = usePaymentMethods();
  return (
    <div role="radiogroup" aria-label={tl("To'lov usuli")} className="flex flex-wrap gap-1.5">
      {methods.filter((m) => m.active).map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={value === m.id} onClick={() => onChange(m.id)}
          className={cn("h-9 rounded-md border border-input px-3 text-[13px] font-semibold hover:bg-muted pointer-coarse:h-11", value === m.id && "border-2 border-primary bg-accent text-accent-foreground hover:bg-accent")}>{m.name}</button>
      ))}
    </div>
  );
}

// ---- discount editor ------------------------------------------------------------------------------
export function DiscountEditor({ value, onChange, fee, error }: { value: Discount; onChange: (d: Discount) => void; fee: number; error?: string | null }) {
  return (
    <div className="flex flex-col gap-2">
      <Segmented<DiscountKind> label={tl("Chegirma turi")} value={value.kind} onChange={(kind) => onChange({ ...value, kind, value: kind === "none" ? 0 : value.value })}
        options={[{ value: "none", label: tl("Chegirmasiz") }, { value: "percent", label: tl("Foiz") }, { value: "amount", label: tl("Summa") }]} />
      {value.kind !== "none" && (
        <div className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)]">
          {value.kind === "percent"
            ? <Field label={tl("Foiz")}><Input inputMode="numeric" value={value.value || ""} onChange={(e) => onChange({ ...value, value: Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0) })} placeholder="10" /></Field>
            : <Field label={tl("Summa")}><MoneyInput value={value.value || null} onChange={(v) => onChange({ ...value, value: Math.min(fee, v ?? 0) })} /></Field>}
          <Field label={tl("Sabab")} required error={error}><Input value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} placeholder={tl("Masalan: aka-uka chegirmasi")} list="discount-reasons" /></Field>
          <datalist id="discount-reasons">{["Aka-uka chegirmasi", "Olimpiada g'olibi", "Xodim farzandi", "Aksiya", "Ijtimoiy yordam"].map((r) => <option key={r} value={tl(r)} />)}</datalist>
        </div>
      )}
    </div>
  );
}
export const discountValue = (fee: number, d: Discount) => (d.kind === "percent" ? Math.round((fee * d.value) / 100 / 1000) * 1000 : d.kind === "amount" ? Math.min(fee, d.value) : 0);
export const discountInvalid = (d: Discount) => d.kind !== "none" && (!d.value || !d.reason.trim());

// ---- receipt ------------------------------------------------------------------------------------
/** Printable payment receipt. Only `.print-area` is printed (see index.css). */
export function Receipt({ p, after }: { p: PaymentRow; after?: BalanceSummary | null }) {
  const { data: branches = [] } = useBranches();
  const branch = branches.find((b) => b.id === p.branchId);
  const refund = p.kind === "refund";
  return (
    <div className="print-area rounded-lg border bg-card p-5 text-[13px]">
      <div className="flex items-center gap-3 border-b pb-3">
        <img src={logo} alt="" className="h-12 w-12 object-contain" width={48} height={48} />
        <div className="min-w-0 flex-1"><b className="block text-[15px] text-primary">{tl("Kingdom Education")}</b><span className="text-muted-foreground">{branch ? tl("{0} filiali · {1}", branch.name, branch.address) : p.branchName}</span></div>
      </div>
      <h3 className="mt-3 text-center text-base font-bold">{refund ? tl("Pul qaytarish varaqasi") : tl("To'lov kvitansiyasi")} № <span className="num">{p.receiptNo}</span></h3>
      {p.status === "voided" && <p className="mt-1 text-center font-bold text-destructive">{tlx("BEKOR QILINGAN — {0}", p.voidReason)}</p>}
      <dl className="mt-3 grid grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
        <dt className="text-muted-foreground">{tl("Sana")}</dt><dd className="num">{fmt.date(p.date)}</dd>
        <dt className="text-muted-foreground">{tl("O'quvchi")}</dt><dd><b>{p.studentName}</b> <span className="num text-muted-foreground">({p.studentCode})</span></dd>
        <dt className="text-muted-foreground">{tl("Kurs")}</dt><dd>{p.courseName}</dd>
        <dt className="text-muted-foreground">{tl("To'lov usuli")}</dt><dd>{p.methodName}{p.reference && <span className="num text-muted-foreground"> · {p.reference}</span>}</dd>
        <dt className="text-muted-foreground">{tl("Summa")}</dt><dd className="num text-lg font-bold">{fmt.money(p.amount)}</dd>
        {p.note && <><dt className="text-muted-foreground">{tl("Izoh")}</dt><dd>{p.note}</dd></>}
        {after && <><dt className="text-muted-foreground">{tl("Qoldiq qarz")}</dt><dd className="num">{fmt.money(after.debt)}{after.credit > 0 && tl(" · avans {0}", fmt.money(after.credit))}</dd></>}
        <dt className="text-muted-foreground">{tl("Qabul qildi")}</dt><dd>{p.createdByName}</dd>
        <dt className="text-muted-foreground">{tl("Tranzaksiya")}</dt><dd className="num">{p.id} · {fmt.dateTime(p.createdAt)}</dd>
      </dl>
      <div className="mt-6 grid grid-cols-2 gap-6 text-xs text-muted-foreground"><span className="border-t pt-1">{tl("Administrator imzosi")}</span><span className="border-t pt-1">{tl("To'lovchi imzosi")}</span></div>
    </div>
  );
}
export const printReceipt = () => window.print();

export { PaymentDialog } from "./PaymentDialog";

// ---- corrections ----------------------------------------------------------------------------------
export function VoidDialog({ payment, onClose }: { payment: PaymentRow | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [payment?.id]);
  const m = useApiMutation(() => api.finance.voidPayment(payment!.id, reason.trim()), { invalidate: MONEY, success: tl("To'lov bekor qilindi"), onSuccess: onClose });
  return (
    <Modal open={!!payment} onClose={onClose} title={tl("To'lovni bekor qilish")} description={payment ? tl("{0} · {1} · {2}. Yozuv o'chirilmaydi — \"bekor qilingan\" deb belgilanadi va hisobotda ko'rinadi.", payment.receiptNo, payment.studentName, fmt.money(payment.amount)) : undefined}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Orqaga")}</Button><Button variant="destructive" disabled={!reason.trim() || m.isPending} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}{tl("Bekor qilish")}</Button></>}>
      <Field label={tl("Sabab")} required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tl("Masalan: ikki marta kiritilgan")} /></Field>
    </Modal>
  );
}

export function CorrectDialog({ payment, onClose }: { payment: PaymentRow | null; onClose: () => void }) {
  const [f, setF] = useState({ amount: 0 as number | null, methodId: "", date: "", reference: "", reason: "" });
  useEffect(() => { if (payment) setF({ amount: payment.amount, methodId: payment.methodId, date: payment.date, reference: payment.reference, reason: "" }); }, [payment?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useApiMutation(() => api.finance.correctPayment(payment!.id, { amount: f.amount ?? 0, methodId: f.methodId, date: f.date, reference: f.reference, reason: f.reason.trim() }), { invalidate: MONEY, success: (r) => tl("Tuzatildi: yangi kvitansiya {0}", r.receiptNo), onSuccess: onClose });
  return (
    <Modal open={!!payment} onClose={onClose} title={tl("To'lovni tuzatish")} description={tl("Eski yozuv bekor qilinadi va to'g'ri ma'lumot bilan yangi yozuv yaratiladi. Ikkalasi ham hisobotda saqlanadi.")}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Orqaga")}</Button><Button disabled={!f.reason.trim() || !f.amount || m.isPending} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}{tl("Tuzatishni saqlash")}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl("To'g'ri summa")}><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label={tl("Sana")}><Input type="date" value={f.date} max={todayIso()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
      </div>
      <Field label={tl("To'lov usuli")} group><MethodPicker value={f.methodId} onChange={(id) => setF({ ...f, methodId: id })} /></Field>
      <Field label={tl("Tuzatish sababi")} required><Textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={tl("Masalan: summa noto'g'ri kiritilgan")} /></Field>
    </Modal>
  );
}

/** Reduce one month's charge (write-off, goodwill). The obligation itself is never edited. */
export function AdjustDialog({ studentId, obligation, onClose }: { studentId: string; obligation: Obligation | null; onClose: () => void }) {
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  useEffect(() => { setAmount(null); setReason(""); }, [obligation?.id]);
  const m = useApiMutation(() => api.finance.adjust({ studentId, obligationId: obligation!.id, amount: amount ?? 0, reason: reason.trim() }), { invalidate: MONEY, success: tl("Majburiyat kamaytirildi"), onSuccess: onClose });
  const over = !!obligation && (amount ?? 0) > obligation.amount;
  return (
    <Modal open={!!obligation} onClose={onClose} title={tl("Oylik to'lovni kamaytirish")} description={obligation ? tl("{0} · hozirgi summa {1}. Tuzatish alohida yozuv sifatida saqlanadi.", fmt.month(obligation.month), fmt.money(obligation.amount)) : undefined}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Orqaga")}</Button><Button disabled={!amount || over || !reason.trim() || m.isPending} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}{tl("Saqlash")}</Button></>}>
      <Field label={tl("Qancha kamaytirish")} error={over ? tl("Ko'pi bilan {0}", fmt.money(obligation!.amount)) : null}><MoneyInput value={amount} onChange={setAmount} invalid={over} /></Field>
      <Field label={tl("Sabab")} required><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tl("Masalan: kasallik sababli 2 dars qoldirildi")} /></Field>
    </Modal>
  );
}

/** New price/discount for one enrollment from a chosen date. */
export function BillingDialog({ target, onClose }: { target: StudentAccount["enrollments"][number] | null; onClose: () => void }) {
  const [fee, setFee] = useState<number | null>(null);
  const [discount, setDiscount] = useState<Discount>({ kind: "none", value: 0, reason: "" });
  const [from, setFrom] = useState(todayIso());
  const [reason, setReason] = useState("");
  useEffect(() => { if (target) { setFee(target.currentFee); setDiscount(target.currentDiscount); setFrom(todayIso()); setReason(""); } }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useApiMutation(() => api.enrollments.changeBilling(target!.id, { from, monthlyFee: fee ?? 0, discount, reason: reason.trim() }), { invalidate: [...MONEY, "enrollments"], success: tl("To'lov sharti o'zgartirildi"), onSuccess: onClose });
  const bad = fee === null || discountInvalid(discount) || !reason.trim();
  return (
    <Modal open={!!target} onClose={onClose} title={tl("Narx yoki chegirmani o'zgartirish")} description={target ? tl("{0} · {1}. Tanlangan sanadan boshlanadigan oylarga qo'llanadi; oldingi oylar o'zgarmaydi.", target.courseName, target.groupName) : undefined}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Orqaga")}</Button><Button disabled={bad || m.isPending} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}{tl("Saqlash")}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl("Oylik to'lov")}><MoneyInput value={fee} onChange={setFee} /></Field>
        <Field label={tl("Qaysi sanadan")}><Input type="date" value={from} min={target?.startDate} onChange={(e) => setFrom(e.target.value)} /></Field>
      </div>
      <Field label={tl("Chegirma")} group><DiscountEditor value={discount} onChange={setDiscount} fee={fee ?? 0} /></Field>
      <Field label={tl("O'zgartirish sababi")} required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

/** A summary tile. With href the whole tile is a link to the records behind the number. */
export function Stat({ label, children, tone, href }: { label: string; children: ReactNode; tone?: "danger" | "success"; href?: string }) {
  const cls = "flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-4 py-3";
  const body = (
    <>
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className={cn("num text-[22px] font-bold leading-7", tone === "danger" && "text-destructive", tone === "success" && "text-success")}>{children}</span>
    </>
  );
  return href ? <Link href={href} className={cn(cls, "outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Only render children for roles that may see money. */
export function FinanceOnly({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  return can("finance.read") ? <>{children}</> : null;
}
