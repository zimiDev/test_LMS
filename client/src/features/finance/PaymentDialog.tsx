/**
 * To'lov qabul qilish — the fastest workflow in the app.
 * Short flow: student → course → amount → method → save. No transaction number is asked.
 * One active course is preselected; with several, each is shown with its open balance, and
 * "spread over all courses (oldest debt first)" stays available as an option.
 * One "Summa" field plus one "Qarz summasini qo'yish" shortcut; empty, zero and negative amounts are refused.
 * Date (default today) and note are folded under "Qo'shimcha"; a live preview shows how the money is allocated;
 * a request id makes double submits harmless. onSaved lets the opener clear its URL state (a reload never reopens the form).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Printer } from "lucide-react";
import type { Obligation, StudentAccount } from "@/api/contracts";
import { api, type PaymentInput } from "@/api/endpoints";
import { MONEY, useApi, useApiMutation } from "@/api/hooks";
import { Field, Modal, Money, MoneyInput, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { usePaymentMethods } from "@/features/shared/refs";
import { cn } from "@/lib/utils";
import { MethodPicker, Receipt, StudentPicker, discountValue, dueText, graceNote, printReceipt } from "./components";

import { tl, tlx } from "@/lib/i18n";
/** enrollmentId: "" = not chosen yet, AUTO = spread over all courses (oldest debt first), otherwise one course. */
type Form = { amount: number | null; methodId: string; date: string; enrollmentId: string; note: string };
const AUTO = "auto";
const blank = (): Form => ({ amount: null, methodId: "", date: todayIso(), enrollmentId: "", note: "" });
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

export function PaymentDialog({ open, onClose, onSaved, studentId: fixedStudent, kind = "payment", enrollmentId: presetCourse }: { open: boolean; onClose: () => void; onSaved?: () => void; studentId?: string | null; kind?: "payment" | "refund"; enrollmentId?: string }) {
  const refund = kind === "refund";
  const [studentId, setStudentId] = useState<string | null>(fixedStudent ?? null);
  const [f, setF] = useState<Form>(blank);
  const [tried, setTried] = useState(false);
  const [more, setMore] = useState(false);
  const requestId = useRef(newRequestId());
  const amountRef = useRef<HTMLDivElement>(null);
  const { data: methods = [] } = usePaymentMethods(open);
  const m = useApiMutation((input: PaymentInput) => api.finance.pay(input), { invalidate: MONEY, success: (r) => `${refund ? tl("Qaytarildi") : tl("Qabul qilindi")}: ${fmt.money(r.payment.amount)} · ${r.payment.receiptNo}`, onSuccess: () => onSaved?.() });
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
  // One active course: preselect it.
  useEffect(() => { if (open && !refund && active.length === 1 && !f.enrollmentId) setF((x) => ({ ...x, enrollmentId: active[0].id })); }, [open, refund, active.length, f.enrollmentId]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Open (started, unpaid) balance per course. */
  const balanceOf = (enrollmentId: string) => (a?.obligations ?? []).filter((o) => o.enrollmentId === enrollmentId && o.status !== "frozen" && o.periodStart <= today && o.balance > 0).reduce((t, o) => t + o.balance, 0);

  // Facts for the header: whole student, or the chosen course.
  const facts = useMemo(() => {
    if (!a) return null;
    const obs = a.obligations.filter((o) => (!course || o.enrollmentId === course.id) && o.status !== "frozen");
    const started = obs.filter((o) => o.periodStart <= today && o.balance > 0);
    // Overdue (past due date + grace) and the next scheduled month are separate facts.
    const late = started.filter((o) => o.status === "overdue").sort((x, y) => x.dueDate.localeCompare(y.dueDate));
    const next = obs.filter((o) => o.balance > 0 && o.status !== "overdue").sort((x, y) => x.dueDate.localeCompare(y.dueDate))[0];
    const monthly = (course ? [course] : active).reduce((t, e) => t + e.currentFee - discountValue(e.currentFee, e.currentDiscount), 0);
    return {
      debt: started.reduce((t, o) => t + o.balance, 0), monthly,
      overdue: late.reduce((t, o) => t + o.balance, 0), overdueDueDate: late[0]?.dueDate ?? null, overdueDays: late[0]?.overdueDays ?? 0,
      nextDueDate: next?.dueDate ?? null, nextAmount: next?.balance ?? 0,
    };
  }, [a, course, active, today]);
  const grace = a?.graceDays ?? 0;

  /** The one shortcut: the open debt of the selected course (or of all courses), or the whole advance for a refund. */
  const fillValue = !a || !facts ? 0 : refund ? a.refundable : f.enrollmentId === AUTO ? a.debt : facts.debt;
  const errors = {
    course: !refund && active.length > 1 && !f.enrollmentId ? tl("Kursni tanlang") : null,
    amount: f.amount === null ? tl("Summani kiriting") : f.amount <= 0 ? tl("Summa 0 dan katta bo'lishi kerak") : refund && a && f.amount > a.refundable ? tl("Ko'pi bilan {0}", fmt.money(a.refundable)) : null,
    method: !f.methodId ? tl("To'lov usulini tanlang") : null,
    note: refund && !f.note.trim() ? tl("Qaytarish sababini yozing") : null,
    date: f.date > today ? tl("Kelgusi sana bo'lmaydi") : null,
  };
  const ok = !Object.values(errors).some(Boolean);
  const target = f.enrollmentId && f.enrollmentId !== AUTO ? f.enrollmentId : null;
  const preview = a && f.amount && f.amount > 0 && !refund ? previewAllocation(a, f.amount, target) : null;
  const submit = () => {
    setTried(true);
    if (!ok || !studentId || m.isPending) { if (errors.date || errors.note) setMore(true); return; }
    m.mutate({ studentId, amount: f.amount!, methodId: f.methodId, date: f.date, enrollmentId: target, note: f.note, kind, requestId: requestId.current });
  };
  const done = m.data;
  const name = student.data ? fmt.name(student.data) : "…";

  return (
    <Modal open={open} onClose={onClose} wide title={done ? (refund ? tl("Pul qaytarildi") : tl("To'lov qabul qilindi")) : refund ? tl("Pul qaytarish") : tl("To'lov qabul qilish")}
      description={done ? undefined : !studentId ? tl("O'quvchini ism, telefon yoki ID bo'yicha toping.") : undefined}
      footer={done ? (
        <><Button variant="outline" onClick={printReceipt}><Printer />{tl("Chekni chop etish")}</Button>{!fixedStudent && <Button variant="outline" onClick={() => reset(null)}>{tl("Keyingi to'lov")}</Button>}<Button onClick={onClose}>{tl("Tayyor")}</Button></>
      ) : studentId ? (
        <><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button>
          <Button onClick={submit} disabled={m.isPending || !a} className="min-w-[200px]">{m.isPending && <Spinner />}{f.amount && f.amount > 0 ? `${refund ? tl("Qaytarish") : tl("Qabul qilish")}: ${fmt.money(f.amount)}` : refund ? tl("Qaytarishni saqlash") : tl("To'lovni saqlash")}</Button></>
      ) : <Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button>}>
      {done ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-success-soft px-3 py-2.5 text-[13px] text-success">
            <CheckCircle2 className="h-5 w-5" aria-hidden /><b>{tlx("{0} saqlandi · {1}", fmt.money(done.payment.amount), done.payment.receiptNo)}</b>
            <span className="text-foreground">{tl("Qoldiq qarz:")}{" "}<b className="num">{fmt.money(done.account.debt)}</b>{done.account.credit > 0 && <>{" "}{tl("· avans")}{" "}<b className="num">{fmt.money(done.account.credit)}</b></>}</span>
          </div>
          <Receipt p={done.payment} after={done.account} />
        </div>
      ) : !studentId ? <StudentPicker onPick={(s) => setStudentId(s.id)} /> : (
        <div className="flex flex-col gap-4">
          {/* who and what is owed */}
          <section className="rounded-lg border bg-muted/40 p-3" aria-label={tl("O'quvchi va qarz")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><b className="block text-[15px]">{name}</b><span className="text-xs text-muted-foreground">{student.data?.code} · {student.data?.phone}</span></div>
              {!fixedStudent && <Button size="sm" variant="ghost" onClick={() => reset(null)}>{tl("Boshqa o'quvchi")}</Button>}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {(refund ? [[tl("Qaytarish mumkin"), a ? fmt.money(a.refundable) : "…", "", ""], [tl("Qarz"), a ? fmt.money(a.debt) : "…", "", ""]] : [
                [tl("Qarz"), facts ? fmt.money(facts.debt) : "…", facts?.debt ? "text-destructive" : "", ""],
                [tl("Muddati o'tgan"), facts ? (facts.overdue ? fmt.money(facts.overdue) : tl("Yo'q")) : "…", facts?.overdue ? "text-destructive" : "",
                  facts?.overdue ? `${tl("{0} kun kechikkan", facts.overdueDays)} · ${graceNote(facts.overdueDueDate, grace)}` : ""],
                [tl("Keyingi to'lov"), facts ? (facts.nextDueDate ? fmt.date(facts.nextDueDate) : "—") : "…", "",
                  facts?.nextDueDate ? `${fmt.money(facts.nextAmount)} · ${dueText(facts.nextDueDate, grace)}` : ""],
                [tl("Oylik to'lov"), facts ? fmt.money(facts.monthly) : "…", "", ""],
              ]).map(([k, v, cls, sub]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className={cn("num text-[15px] font-bold", cls)}>{v}</dd>{sub && <dd className="text-xs text-muted-foreground">{sub}</dd>}</div>)}
            </dl>
          </section>

          {/* 1. course */}
          {!refund && active.length === 1 && <p className="text-[13px]"><span className="font-semibold">{tl("1. Kurs:")}</span> <b>{active[0].courseName}</b> <span className="text-muted-foreground">· {active[0].groupName}</span></p>}
          {!refund && active.length > 1 && (
            <Field label={tl("1. Kurs")} group error={tried ? errors.course : null}>
              <div role="radiogroup" aria-label={tl("Qaysi kurs uchun")} className="grid gap-1.5 sm:grid-cols-2">
                {[...active.map((e) => ({ id: e.id, label: e.courseName, sub: e.groupName, debt: balanceOf(e.id) })), { id: AUTO, label: tl("Barcha kurslar bo'yicha"), sub: tl("Eng eski qarzdan boshlab taqsimlanadi"), debt: a?.debt ?? 0 }].map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={f.enrollmentId === o.id} onClick={() => set({ enrollmentId: o.id, amount: null })}
                    className={cn("flex min-h-11 items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-2 text-left hover:bg-muted", f.enrollmentId === o.id && "border-2 border-primary bg-accent")}>
                    <span className="min-w-0"><b className="block truncate text-[13px]">{o.label}</b><span className="block truncate text-xs text-muted-foreground">{o.sub}</span></span>
                    <span className="shrink-0 text-right text-xs">{o.debt > 0 ? <><span className="block text-muted-foreground">{tl("Qarz")}</span><Money value={o.debt} tone="debt" /></> : <span className="text-success">{tl("Qarz yo'q")}</span>}</span>
                  </button>
                ))}
              </div>
            </Field>
          )}

          {/* 2. amount */}
          <Field label={refund ? tl("1. Qaytariladigan summa") : tl("2. Summa")} group error={tried || (f.amount !== null && f.amount <= 0) ? errors.amount : null}>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center" ref={amountRef}>
              <MoneyInput className="min-w-0 flex-1" value={f.amount} onChange={(v) => set({ amount: v })} invalid={(tried || (f.amount !== null && f.amount <= 0)) && !!errors.amount} placeholder={tl("Summa")} aria-label={tl("Summa")} />
              <Button type="button" variant="outline" className="min-h-11 shrink-0 justify-between gap-3" disabled={fillValue <= 0} onClick={() => set({ amount: fillValue })}>
                <span>{refund ? tl("Butun avansni qo'yish") : tl("Qarz summasini qo'yish")}</span>{fillValue > 0 && <span className="num font-bold">{fmt.amount(fillValue)}</span>}
              </Button>
            </div>
            {!refund && fillValue <= 0 && a && <span className="text-xs text-muted-foreground">{tl("Tanlangan kurs bo'yicha qarz yo'q — oldindan to'lov avans bo'ladi.")}</span>}
          </Field>

          {/* 3. method */}
          <Field label={refund ? tl("2. To'lov usuli") : tl("3. To'lov usuli")} group error={tried ? errors.method : null}><MethodPicker value={f.methodId} onChange={(id) => set({ methodId: id })} /></Field>

          {/* secondary: date and note */}
          <button type="button" onClick={() => setMore((x) => !x)} aria-expanded={more} className="flex items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("h-4 w-4 transition-transform", more && "rotate-180")} aria-hidden />{tl("Qo'shimcha")}<span className="font-normal">{" ("}{tl("sana:")}{" "}{f.date === today ? tl("bugun") : fmt.date(f.date)}{f.note && tl(" · izoh bor")}{")"}</span>
          </button>
          {more && (
            <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
              <Field label={tl("To'lov sanasi")} error={tried ? errors.date : null}><Input type="date" value={f.date} max={today} onChange={(e) => set({ date: e.target.value })} /></Field>
              <Field label={refund ? tl("Sabab") : tl("Izoh")} required={refund} error={tried ? errors.note : null}><Textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder={refund ? tl("Masalan: o'qishni to'xtatdi") : tl("Ixtiyoriy")} /></Field>
            </div>
          )}

          {/* preview before saving */}
          {f.amount && f.amount > 0 && f.methodId ? (
            <section aria-label={tl("Saqlashdan oldin tekshiring")} className="rounded-lg border-2 border-primary/25 bg-accent/40 p-3 text-[13px]">
              <p className="font-semibold">{tl("Tekshiring va saqlang")}</p>
              <p className="mt-1"><b className="num">{fmt.money(f.amount)}</b> · {method?.name}{f.date !== today && ` · ${fmt.date(f.date)}`}</p>
              {preview && (
                <>
                  <ul className="mt-1.5 space-y-0.5">
                    {preview.items.map(({ o, take, full }) => (
                      <li key={o.id} className="flex justify-between gap-3"><span>{fmt.month(o.month)} · {a!.enrollments.find((e) => e.id === o.enrollmentId)?.courseName}{!full && tl(" (qisman)")}</span><span className="num">{fmt.amount(take)}</span></li>
                    ))}
                    {preview.advance > 0 && <li className="flex justify-between gap-3 text-success"><span>{tl("Avans (keyingi oylar uchun)")}</span><span className="num">{fmt.amount(preview.advance)}</span></li>}
                  </ul>
                  <p className="mt-1.5 border-t pt-1.5">{tl("Qoldiq qarz:")}{" "}<b className={cn("num", preview.debtAfter > 0 && "text-destructive")}>{fmt.money(preview.debtAfter)}</b>{preview.debtAfter === 0 && tl(" — qarz yopiladi")}</p>
                </>
              )}
              {refund && a && <p className="mt-1">{tl("Qolgan avans:")}{" "}<b className="num">{fmt.money(Math.max(0, a.refundable - f.amount))}</b></p>}
            </section>
          ) : null}
          {m.error && (
            <p role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span><b>{tl("Saqlanmadi.")}</b> {m.error.message}{" "}{tl("Ma'lumotlar saqlanib qoldi — qayta urinib ko'ring.")}</span></p>
          )}
        </div>
      )}
    </Modal>
  );
}
