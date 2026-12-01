/**
 * To'lov qabul qilish — the fastest workflow in the app.
 * Normal case = 3 steps: (1) amount — one tap on "Qarzni to'liq yopish" / "Bir oylik", (2) method, (3) confirm.
 * The header shows what matters (debt, monthly fee, deadline, days late); date and note are hidden until needed;
 * a live preview shows which months get closed and what remains; a request id makes double submits harmless.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Printer } from "lucide-react";
import type { Obligation, StudentAccount } from "@/api/contracts";
import { api, type PaymentInput } from "@/api/endpoints";
import { MONEY, useApi, useApiMutation } from "@/api/hooks";
import { Field, Modal, MoneyInput, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { usePaymentMethods } from "@/features/shared/refs";
import { cn } from "@/lib/utils";
import { MethodPicker, Receipt, StudentPicker, discountValue, dueText, printReceipt } from "./components";

type Form = { amount: number | null; methodId: string; date: string; enrollmentId: string; reference: string; note: string };
const blank = (): Form => ({ amount: null, methodId: "", date: todayIso(), enrollmentId: "", reference: "", note: "" });
const newRequestId = () => `rq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Which open months a payment would close — same order as the billing engine (chosen course first, then oldest). */
export function previewAllocation(a: StudentAccount, amount: number, enrollmentId: string | null) {
  const today = todayIso();
  const open = a.obligations.filter((o) => o.balance > 0 && o.status !== "frozen" && o.periodStart <= today).sort((x, y) => (x.dueDate + x.periodStart).localeCompare(y.dueDate + y.periodStart));
  const ordered = enrollmentId ? [...open.filter((o) => o.enrollmentId === enrollmentId), ...open.filter((o) => o.enrollmentId !== enrollmentId)] : open;
  let left = amount;
  const items: { o: Obligation; take: number; full: boolean }[] = [];
  for (const o of ordered) { if (left <= 0) break; const take = Math.min(o.balance, left); items.push({ o, take, full: take === o.balance }); left -= take; }
  return { items, advance: left, debtAfter: Math.max(0, a.debt - (amount - left)) };
}

export function PaymentDialog({ open, onClose, studentId: fixedStudent, kind = "payment", enrollmentId: presetCourse }: { open: boolean; onClose: () => void; studentId?: string | null; kind?: "payment" | "refund"; enrollmentId?: string }) {
  const refund = kind === "refund";
  const [studentId, setStudentId] = useState<string | null>(fixedStudent ?? null);
  const [f, setF] = useState<Form>(blank);
  const [tried, setTried] = useState(false);
  const [more, setMore] = useState(false);
  const requestId = useRef(newRequestId());
  const amountRef = useRef<HTMLDivElement>(null);
  const { data: methods = [] } = usePaymentMethods(open);
  const m = useApiMutation((input: PaymentInput) => api.finance.pay(input), { invalidate: MONEY, success: (r) => `${refund ? "Qaytarildi" : "Qabul qilindi"}: ${fmt.money(r.payment.amount)} · ${r.payment.receiptNo}` });
  const reset = (sid: string | null) => { setStudentId(sid); setF({ ...blank(), enrollmentId: presetCourse ?? "" }); setTried(false); setMore(refund); requestId.current = newRequestId(); m.reset(); };
  useEffect(() => { if (open) reset(fixedStudent ?? null); }, [open, fixedStudent]); // eslint-disable-line react-hooks/exhaustive-deps
  const account = useApi(["accounts", studentId], () => api.students.account(studentId!), { enabled: open && !!studentId });
  const student = useApi(["students", studentId], () => api.students.get(studentId!), { enabled: open && !!studentId });
  const a = account.data;
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const method = methods.find((x) => x.id === f.methodId);
  const active = (a?.enrollments ?? []).filter((e) => e.status === "active" || e.status === "frozen");
  const course = active.find((e) => e.id === f.enrollmentId) ?? null;
  const today = todayIso();

  // Facts for the header: whole student, or the chosen course.
  const facts = useMemo(() => {
    if (!a) return null;
    const obs = a.obligations.filter((o) => (!course || o.enrollmentId === course.id) && o.status !== "frozen");
    const started = obs.filter((o) => o.periodStart <= today && o.balance > 0);
    const late = started.filter((o) => o.status === "overdue");
    const next = obs.filter((o) => o.balance > 0).sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0];
    const monthly = (course ? [course] : active).reduce((t, e) => t + e.currentFee - discountValue(e.currentFee, e.currentDiscount), 0);
    return { debt: started.reduce((t, o) => t + o.balance, 0), monthly, deadline: next?.dueDate ?? null, overdueDays: Math.max(0, ...late.map((o) => o.overdueDays)), nextAmount: next?.balance ?? 0 };
  }, [a, course, active, today]);

  const quick = !a || !facts ? [] : refund ? (a.refundable ? [{ id: "all", label: "Butun avans", value: a.refundable }] : []) : [
    ...(facts.debt > 0 ? [{ id: "debt", label: "Qarzni to'liq yopish", value: facts.debt }] : []),
    ...(facts.monthly > 0 ? [{ id: "month", label: "Bir oylik to'lov", value: facts.monthly }] : []),
    ...(facts.debt === 0 && facts.nextAmount > 0 && facts.nextAmount !== facts.monthly ? [{ id: "next", label: "Keyingi to'lov", value: facts.nextAmount }] : []),
  ];
  const errors = {
    amount: !f.amount ? "Summani tanlang yoki kiriting" : refund && a && f.amount > a.refundable ? `Ko'pi bilan ${fmt.money(a.refundable)}` : null,
    method: !f.methodId ? "To'lov usulini tanlang" : null,
    reference: method?.needsReference && !f.reference.trim() ? `${method.name}: chek yoki tranzaksiya raqamini kiriting` : null,
    note: refund && !f.note.trim() ? "Qaytarish sababini yozing" : null,
    date: f.date > today ? "Kelgusi sana bo'lmaydi" : null,
  };
  const ok = !Object.values(errors).some(Boolean);
  const preview = a && f.amount && !refund ? previewAllocation(a, f.amount, f.enrollmentId || null) : null;
  const submit = () => {
    setTried(true);
    if (!ok || !studentId || m.isPending) { if (errors.date || errors.note) setMore(true); return; }
    m.mutate({ studentId, amount: f.amount!, methodId: f.methodId, date: f.date, enrollmentId: f.enrollmentId || null, reference: f.reference, note: f.note, kind, requestId: requestId.current });
  };
  const done = m.data;
  const name = student.data ? fmt.name(student.data) : "…";

  return (
    <Modal open={open} onClose={onClose} wide title={done ? (refund ? "Pul qaytarildi" : "To'lov qabul qilindi") : refund ? "Pul qaytarish" : "To'lov qabul qilish"}
      description={done ? undefined : !studentId ? "O'quvchini ism, telefon yoki ID bo'yicha toping." : undefined}
      footer={done ? (
        <><Button variant="outline" onClick={printReceipt}><Printer />Chekni chop etish</Button>{!fixedStudent && <Button variant="outline" onClick={() => reset(null)}>Keyingi to'lov</Button>}<Button onClick={onClose}>Tayyor</Button></>
      ) : studentId ? (
        <><Button variant="outline" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={submit} disabled={m.isPending || !a} className="min-w-[200px]">{m.isPending && <Spinner />}{f.amount ? `${refund ? "Qaytarish" : "Qabul qilish"}: ${fmt.money(f.amount)}` : refund ? "Qaytarishni saqlash" : "To'lovni saqlash"}</Button></>
      ) : <Button variant="outline" onClick={onClose}>Bekor qilish</Button>}>
      {done ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-success-soft px-3 py-2.5 text-[13px] text-success">
            <CheckCircle2 className="h-5 w-5" aria-hidden /><b>{fmt.money(done.payment.amount)} saqlandi · {done.payment.receiptNo}</b>
            <span className="text-foreground">Qoldiq qarz: <b className="num">{fmt.money(done.account.debt)}</b>{done.account.credit > 0 && <> · avans <b className="num">{fmt.money(done.account.credit)}</b></>}</span>
          </div>
          <Receipt p={done.payment} after={done.account} />
        </div>
      ) : !studentId ? <StudentPicker onPick={(s) => setStudentId(s.id)} /> : (
        <div className="flex flex-col gap-4">
          {/* who and what is owed */}
          <section className="rounded-lg border bg-muted/40 p-3" aria-label="O'quvchi va qarz">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><b className="block text-[15px]">{name}</b><span className="text-xs text-muted-foreground">{student.data?.code} · {student.data?.phone}</span></div>
              {!fixedStudent && <Button size="sm" variant="ghost" onClick={() => reset(null)}>Boshqa o'quvchi</Button>}
            </div>
            {!refund && active.length > 1 && (
              <div role="radiogroup" aria-label="Qaysi kurs uchun" className="mt-2 flex flex-wrap gap-1.5">
                {[{ id: "", label: "Avtomatik: eng eski qarz" }, ...active.map((e) => ({ id: e.id, label: e.courseName }))].map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={f.enrollmentId === o.id} onClick={() => set({ enrollmentId: o.id })}
                    className={cn("h-8 rounded-md border bg-card px-2.5 text-xs font-semibold hover:bg-muted pointer-coarse:h-10", f.enrollmentId === o.id && "border-2 border-primary bg-accent text-accent-foreground")}>{o.label}</button>
                ))}
              </div>
            )}
            {!refund && active.length === 1 && <p className="mt-1 text-xs text-muted-foreground">Kurs: <b className="text-foreground">{active[0].courseName}</b> · {active[0].groupName}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {(refund ? [["Qaytarish mumkin", a ? fmt.money(a.refundable) : "…", ""], ["Qarz", a ? fmt.money(a.debt) : "…", ""]] : [
                ["Qarz", facts ? fmt.money(facts.debt) : "…", facts?.debt ? "text-destructive" : ""],
                ["Oylik to'lov", facts ? fmt.money(facts.monthly) : "…", ""],
                ["To'lov muddati", facts?.deadline ? fmt.date(facts.deadline) : "—", ""],
                ["Kechikish", facts ? (facts.overdueDays ? `${facts.overdueDays} kun` : "Yo'q") : "…", facts?.overdueDays ? "text-destructive" : ""],
              ]).map(([k, v, cls]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className={cn("num text-[15px] font-bold", cls)}>{v}</dd></div>)}
            </dl>
          </section>

          {/* 1. amount */}
          <Field label={refund ? "1. Qaytariladigan summa" : "1. Summa"} group error={tried ? errors.amount : null}>
            <div className="flex flex-wrap gap-1.5" ref={amountRef}>
              {quick.map((q) => (
                <button key={q.id} type="button" aria-pressed={f.amount === q.value} onClick={() => set({ amount: q.value })}
                  className={cn("flex min-h-11 flex-col items-start rounded-md border border-input px-3 py-1.5 text-left hover:bg-muted", f.amount === q.value && "border-2 border-primary bg-accent")}>
                  <span className="text-xs font-semibold text-muted-foreground">{q.label}</span><span className="num text-sm font-bold">{fmt.money(q.value)}</span>
                </button>
              ))}
              <MoneyInput className="min-w-[180px] flex-1" value={f.amount} onChange={(v) => set({ amount: v })} invalid={tried && !!errors.amount} placeholder="Boshqa summa" autoFocus={quick.length === 0} />
            </div>
          </Field>

          {/* 2. method */}
          <Field label="2. To'lov usuli" group error={tried ? errors.method : null}><MethodPicker value={f.methodId} onChange={(id) => set({ methodId: id })} /></Field>
          {method?.needsReference && <Field label="Chek / tranzaksiya raqami" required error={tried ? errors.reference : null}><Input value={f.reference} onChange={(e) => set({ reference: e.target.value })} inputMode="numeric" autoFocus /></Field>}

          {/* secondary: date and note */}
          <button type="button" onClick={() => setMore((x) => !x)} aria-expanded={more} className="flex items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("h-4 w-4 transition-transform", more && "rotate-180")} aria-hidden />Sana: {f.date === today ? "bugun" : fmt.date(f.date)}{f.note && " · izoh bor"} — {more ? "yashirish" : "o'zgartirish / izoh"}
          </button>
          {more && (
            <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
              <Field label="To'lov sanasi" error={tried ? errors.date : null}><Input type="date" value={f.date} max={today} onChange={(e) => set({ date: e.target.value })} /></Field>
              <Field label={refund ? "Sabab" : "Izoh"} required={refund} error={tried ? errors.note : null}><Textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder={refund ? "Masalan: o'qishni to'xtatdi" : "Ixtiyoriy"} /></Field>
            </div>
          )}

          {/* preview before saving */}
          {f.amount && f.methodId ? (
            <section aria-label="Saqlashdan oldin tekshiring" className="rounded-lg border-2 border-primary/25 bg-accent/40 p-3 text-[13px]">
              <p className="font-semibold">3. Tekshiring va tasdiqlang</p>
              <p className="mt-1"><b className="num">{fmt.money(f.amount)}</b> · {method?.name}{f.date !== today && ` · ${fmt.date(f.date)}`}</p>
              {preview && (
                <>
                  <ul className="mt-1.5 space-y-0.5">
                    {preview.items.map(({ o, take, full }) => (
                      <li key={o.id} className="flex justify-between gap-3"><span>{fmt.month(o.month)} · {a!.enrollments.find((e) => e.id === o.enrollmentId)?.courseName}{!full && " (qisman)"}</span><span className="num">{fmt.amount(take)}</span></li>
                    ))}
                    {preview.advance > 0 && <li className="flex justify-between gap-3 text-success"><span>Avans (keyingi oylar uchun)</span><span className="num">{fmt.amount(preview.advance)}</span></li>}
                  </ul>
                  <p className="mt-1.5 border-t pt-1.5">Qoldiq qarz: <b className={cn("num", preview.debtAfter > 0 && "text-destructive")}>{fmt.money(preview.debtAfter)}</b>{preview.debtAfter === 0 && " — qarz yopiladi"}</p>
                </>
              )}
              {refund && a && <p className="mt-1">Qolgan avans: <b className="num">{fmt.money(Math.max(0, a.refundable - f.amount))}</b></p>}
            </section>
          ) : facts && facts.deadline && !refund ? <p className="text-xs text-muted-foreground">Keyingi to'lov: {dueText(facts.deadline, facts.overdueDays)}.</p> : null}
        </div>
      )}
    </Modal>
  );
}
