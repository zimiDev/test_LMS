/**
 * Yangi o'quvchi — compact intake:
 *  A) Ism, familiya, telefon (the rest folded under "Qo'shimcha ma'lumotlar");
 *     a phone that already belongs to a student offers "enroll that student" instead of a duplicate profile.
 *  B) Course → compact group table → per-course start date, fee, discount and the computed first deadline.
 *  C) Optional first payment.
 * A summary sits above the single primary button "Ro'yxatga olish". Form state survives validation errors.
 * The server creates the ID, enrollments, timetable access, payment schedule, receipt and login in one step.
 */
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { CheckCircle2, ChevronDown, Printer, UserCheck } from "lucide-react";
import type { PaymentRow } from "@/api/contracts";
import { api, type RegisterInput } from "@/api/endpoints";
import { MONEY, useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Drawer, Field, FilterSelect, MoneyInput, Spinner, fmt, todayIso, useDebounced } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AccountLine, MethodPicker, Receipt, discountValue, printReceipt } from "@/features/finance/components";
import { useBillingSettings, useBranches, useCourses, useGroups, usePaymentMethods } from "@/features/shared/refs";
import { cn } from "@/lib/utils";
import { BillingFields, GroupPicker, draftFor, draftInvalid, firstDue, toInput, type BillingDraft } from "./EnrollmentDialogs";

import { tl, tlx } from "@/lib/i18n";
type Person = { lastName: string; firstName: string; middleName: string; birthDate: string; phone: string; guardianName: string; guardianPhone: string; notes: string };
const EMPTY: Person = { lastName: "", firstName: "", middleName: "", birthDate: "", phone: "", guardianName: "", guardianPhone: "", notes: "" };
type Pay = { on: boolean; amount: number | null; methodId: string; date: string; target: string };
const NO_PAY: Pay = { on: false, amount: null, methodId: "", date: todayIso(), target: "" };

function Section({ letter, title, hint, children }: { letter: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{letter}</span><h3 className="text-[15px] font-bold">{title}</h3>{hint && <span className="text-xs text-muted-foreground">{hint}</span>}</div>
      {children}
    </section>
  );
}

export function RegisterDrawer({ open, onClose, onOpenStudent, prefill }: { open: boolean; onClose: () => void; onOpenStudent: (id: string) => void; prefill?: Partial<Person> & { courseId?: string; applicationId?: string } }) {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const money = can("finance.read");
  const canPay = can("payments.write");
  const pinned = !!session?.user.branchId;
  const [p, setP] = useState<Person>({ ...EMPTY, ...prefill });
  const [extra, setExtra] = useState(false);
  const [branchId, setBranchId] = useState(session?.user.branchId ?? "");
  const [course, setCourse] = useState(prefill?.courseId ?? "");
  const [drafts, setDrafts] = useState<BillingDraft[]>([]);
  const [pay, setPay] = useState<Pay>(NO_PAY);
  const [tried, setTried] = useState(false);
  const [allowDupe, setAllowDupe] = useState(false);
  const { data: branches = [] } = useBranches();
  const { data: courses = [] } = useCourses();
  const { data: groups = [] } = useGroups(branchId ? { branchId } : {});
  const { data: rules } = useBillingSettings(money);
  const { data: methods = [] } = usePaymentMethods(canPay);
  const set = (patch: Partial<Person>) => setP((x) => ({ ...x, ...patch }));

  // Existing student with this phone? Offer to enroll them instead of creating a duplicate.
  const digits = useDebounced(p.phone.replace(/\D/g, ""), 300);
  const lookup = useApi(["students", "phone", digits], () => api.students.list({ q: digits.slice(-9), pageSize: 3 }), { enabled: open && digits.length >= 9 });
  const existing = digits.length >= 9 ? lookup.data?.items[0] : undefined;

  const monthly = drafts.reduce((t, d) => t + (d.monthlyFee ?? 0) - discountValue(d.monthlyFee ?? 0, d.discount), 0);
  const firstDeadline = drafts.map((d) => firstDue(d, rules)).filter(Boolean).sort((a, b) => a!.dueDate.localeCompare(b!.dueDate))[0] ?? null;
  const method = methods.find((m) => m.id === pay.methodId);
  const errors = {
    firstName: !p.firstName.trim() ? tl("Ismni kiriting") : null,
    lastName: !p.lastName.trim() ? tl("Familiyani kiriting") : null,
    phone: p.phone.replace(/\D/g, "").length < 9 ? tl("Telefon raqamini to'liq kiriting") : null,
    dupe: existing && !allowDupe ? tl("Bu raqam bilan o'quvchi bor — kursga yozing yoki 'boshqa odam' deb belgilang") : null,
    branch: !branchId ? tl("Filialni tanlang") : null,
    drafts: drafts.some((d) => draftInvalid(d, money)) ? tl("Tanlangan kurs ma'lumotlarini to'ldiring") : null,
    payAmount: pay.on && !pay.amount ? tl("Summani kiriting") : null,
    payMethod: pay.on && !pay.methodId ? tl("To'lov usulini tanlang") : null,
    payDate: pay.on && pay.date > todayIso() ? tl("Kelgusi sana bo'lmaydi") : null,
  };
  const m = useApiMutation((input: RegisterInput) => api.students.register(input), {
    invalidate: ["students", "enrollments", "groups", "applications", "lessons", ...MONEY], success: (r) => tl("{0} {1} ro'yxatga olindi ({2})", r.student.lastName, r.student.firstName, r.student.code),
  });
  const reset = () => { setP({ ...EMPTY }); setDrafts([]); setPay({ ...NO_PAY, date: todayIso() }); setTried(false); setAllowDupe(false); setExtra(false); m.reset(); };
  const close = () => { reset(); onClose(); };
  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) { if (errors.payDate) setExtra(true); return; }
    m.mutate({
      ...p, birthDate: p.birthDate || null, branchId, enrollments: drafts.map((d) => toInput(d, money)), applicationId: prefill?.applicationId, allowDuplicate: allowDupe || undefined,
      firstPayment: pay.on && pay.amount ? { amount: pay.amount, methodId: pay.methodId, date: pay.date, enrollmentIndex: pay.target === "" ? null : Number(pay.target) } : null,
    });
  };
  const toggleGroup = (id: string) => setDrafts((list) => {
    if (list.some((d) => d.groupId === id)) return list.filter((d) => d.groupId !== id);
    const g = groups.find((x) => x.id === id)!;
    return [...list, draftFor(g, courses.find((c) => c.id === g.courseId)?.monthlyFee, rules?.defaultMode ?? "enrollment")];
  });
  const courseGroups = useMemo(() => groups.filter((g) => g.courseId === course), [groups, course]);
  const groupOf = (id: string) => groups.find((g) => g.id === id);
  const done = m.data;
  const receipt = useMemo<PaymentRow | null>(() => {
    if (!done?.payment) return null;
    const e = done.enrollments.find((x) => x.id === done.payment!.enrollmentId);
    return { ...done.payment, studentName: `${done.student.lastName} ${done.student.firstName}`, studentCode: done.student.code, methodName: methods.find((x) => x.id === done.payment!.methodId)?.name ?? "", branchName: branches.find((b) => b.id === done.student.branchId)?.name ?? "", courseName: e ? courses.find((c) => c.id === e.courseId)?.name ?? "" : tl("Eng eski qarzdan") };
  }, [done, methods, branches, courses]);
  const err = (k: keyof typeof errors) => (tried ? errors[k] : null);

  return (
    <Drawer open={open} onClose={close} wide title={done ? tl("Ro'yxatga olindi") : tl("Yangi o'quvchi")} description={done ? undefined : tl("Majburiy: ism, familiya, telefon. Kurs va to'lovni hozir yoki keyin qo'shish mumkin.")}
      footer={done ? (
        <>{receipt && <Button variant="outline" onClick={printReceipt}><Printer />{tl("Chekni chop etish")}</Button>}<Button variant="outline" onClick={() => { onOpenStudent(done.student.id); reset(); }}>{tl("Profilni ochish")}</Button><Button onClick={reset}>{tl("Yana o'quvchi qo'shish")}</Button></>
      ) : <><Button variant="outline" onClick={close}>{tl("Bekor qilish")}</Button><Button onClick={submit} disabled={m.isPending} className="min-w-[160px]">{m.isPending && <Spinner />}{tl("Ro'yxatga olish")}</Button></>}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 rounded-md bg-success-soft px-4 py-3 font-semibold text-success"><CheckCircle2 className="h-5 w-5" />{done.student.lastName} {done.student.firstName}{" "}{tl("ro'yxatga olindi")}</p>
          <dl className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">{tl("O'quvchi ID")}</dt><dd className="num font-semibold">{done.student.code}</dd>
            <dt className="text-muted-foreground">{tl("Kurslar")}</dt><dd>{done.enrollments.length ? done.enrollments.map((e) => tl("{0} — {1} dan", groupOf(e.groupId)?.name ?? e.groupId, fmt.date(e.startDate))).join("; ") : tl("Hali kursga yozilmagan")}</dd>
            <dt className="text-muted-foreground">{tl("Login")}</dt><dd className="num font-semibold">{done.login.username}</dd>
            <dt className="text-muted-foreground">{tl("Vaqtinchalik parol")}</dt><dd className="num font-semibold">{done.login.temporaryPassword}</dd>
          </dl>
          {money && done.account && <AccountLine a={done.account} />}
          {receipt && <Receipt p={receipt} after={done.account} />}
          <p className="text-[13px] text-muted-foreground">{tl("Login va parolni o'quvchiga bering — u telefonida dars jadvali, kurslari va materiallari, davomati, to'lovlari va qarzini ko'radi.")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Section letter="A" title={tl("O'quvchi")}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tl("Ism")} required error={err("firstName")}><Input value={p.firstName} onChange={(e) => set({ firstName: e.target.value })} aria-invalid={!!err("firstName")} autoFocus /></Field>
              <Field label={tl("Familiya")} required error={err("lastName")}><Input value={p.lastName} onChange={(e) => set({ lastName: e.target.value })} aria-invalid={!!err("lastName")} /></Field>
              <Field label={tl("Telefon raqami")} required error={err("phone")}><Input value={p.phone} inputMode="tel" placeholder="+998 90 123 45 67" onChange={(e) => { set({ phone: e.target.value }); setAllowDupe(false); }} aria-invalid={!!err("phone")} /></Field>
            </div>
            {existing && (
              <div role="alert" className={cn("flex flex-col gap-2 rounded-md border px-3 py-2.5 text-[13px]", allowDupe ? "border-border bg-muted/40" : "border-warning/40 bg-warning-soft")}>
                <span className="flex items-start gap-2"><UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden /><span><b>{tlx("Bu raqam bilan o'quvchi bor: {0} ({1})", fmt.name(existing), existing.code)}</b><span className="block text-muted-foreground">{existing.groupNames.join(", ") || tl("Hozir kursi yo'q")}</span></span></span>
                {!allowDupe && <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => { close(); navigate(`/students/${existing.id}?enroll=1`); }}>{tl("Shu o'quvchini yangi kursga yozish")}</Button>
                  <Button size="sm" variant="outline" onClick={() => { close(); navigate(`/students/${existing.id}`); }}>{tl("Profilini ochish")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAllowDupe(true)}>{tl("Bu boshqa odam (masalan, aka-uka)")}</Button>
                </div>}
                {allowDupe && <span className="text-muted-foreground">{tl("Yangi o'quvchi sifatida davom etiladi.")}</span>}
              </div>
            )}
            {!pinned && <Field label={tl("Filial")} required error={err("branch")} className="sm:max-w-xs"><FilterSelect label={tl("Filial")} className="w-full" value={branchId} onChange={(v) => { setBranchId(v); setDrafts([]); }} options={branches.filter((b) => b.active).map((b) => ({ value: b.id, label: b.name }))} /></Field>}
            <button type="button" onClick={() => setExtra((x) => !x)} aria-expanded={extra} className="flex items-center gap-1 self-start text-[13px] font-semibold text-muted-foreground hover:text-foreground">
              <ChevronDown className={cn("h-4 w-4 transition-transform", extra && "rotate-180")} aria-hidden />{tl("Qo'shimcha ma'lumotlar")}{" "}<span className="font-normal">{tl("(otasining ismi, tug'ilgan sana, vasiy, izoh)")}</span>
            </button>
            {extra && (
              <div className="grid gap-3 rounded-md bg-muted/30 p-3 sm:grid-cols-2">
                <Field label={tl("Otasining ismi")}><Input value={p.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
                <Field label={tl("Tug'ilgan sana")}><Input type="date" value={p.birthDate} onChange={(e) => set({ birthDate: e.target.value })} /></Field>
                <Field label={tl("Ota-ona yoki vasiy")}><Input value={p.guardianName} onChange={(e) => set({ guardianName: e.target.value })} /></Field>
                <Field label={tl("Vasiy telefoni")}><Input value={p.guardianPhone} inputMode="tel" onChange={(e) => set({ guardianPhone: e.target.value })} /></Field>
                <Field label={tl("Izoh")} className="sm:col-span-2"><Textarea rows={2} value={p.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
              </div>
            )}
          </Section>

          <Section letter="B" title={tl("Kurs va guruh")} hint={tl("Bir nechta kurs tanlash mumkin")}>
            {!branchId ? <p className="text-[13px] text-muted-foreground">{tl("Avval filialni tanlang.")}</p> : (
              <>
                <Field label={tl("1. Kursni tanlang")} group>
                  <div role="radiogroup" aria-label={tl("Kurs")} className="flex flex-wrap gap-1.5">
                    {courses.filter((c) => c.active).map((c) => {
                      const picked = drafts.some((d) => groupOf(d.groupId)?.courseId === c.id);
                      return (
                        <button key={c.id} type="button" role="radio" aria-checked={course === c.id} onClick={() => setCourse(c.id)}
                          className={cn("flex min-h-10 flex-col items-start rounded-md border border-input px-3 py-1 text-left hover:bg-muted pointer-coarse:min-h-11", course === c.id && "border-2 border-primary bg-accent")}>
                          <span className="text-[13px] font-semibold">{c.name}{picked && " ✓"}</span>
                          {money && c.monthlyFee ? <span className="num text-xs text-muted-foreground">{fmt.money(c.monthlyFee)}{tl("/oy")}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </Field>
                {course && <p className="-mb-1 text-[13px] font-semibold">{tl("2. Guruhni belgilang")}</p>}
                {course && <GroupPicker multi groups={courseGroups} selected={drafts.map((d) => d.groupId)} onToggle={toggleGroup} />}
              </>
            )}
            {drafts.map((d, i) => { const g = groupOf(d.groupId); return (
              <BillingFields key={d.groupId} title={`${g?.courseName ?? ""} · ${g?.name ?? ""}`} subtitle={g ? `${g.teacherName} · ${g.days.length} kun/hafta, ${g.startTime} · ${g.roomName}` : undefined}
                draft={d} tried={tried} onRemove={() => setDrafts((list) => list.filter((_, j) => j !== i))} onChange={(next) => setDrafts((list) => list.map((x, j) => (j === i ? next : x)))} />
            ); })}
            {err("drafts") && <p role="alert" className="text-xs font-semibold text-destructive">{errors.drafts}</p>}
          </Section>

          {canPay && (
            <Section letter="C" title={tl("Birinchi to'lov")} hint={tl("Ixtiyoriy")}>
              <label className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5 text-[13px]">
                <span><b>{tl("Hozir to'lov qabul qilish")}</b><span className="block text-muted-foreground">{pay.on ? tl("To'lov ro'yxatga olish bilan birga saqlanadi va chek chiqadi.") : tl("To'lovsiz ro'yxatga olish ham mumkin.")}</span></span>
                <Switch checked={pay.on} onCheckedChange={(on) => setPay((x) => ({ ...x, on, amount: on && !x.amount ? (firstDeadline?.amount ?? monthly) || null : x.amount }))} aria-label={tl("Hozir to'lov qabul qilish")} />
              </label>
              {pay.on && (
                <div className="flex flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label={tl("To'lov summasi")} required error={err("payAmount")}><MoneyInput value={pay.amount} onChange={(v) => setPay((x) => ({ ...x, amount: v }))} /></Field>
                    <Field label={tl("To'lov sanasi")} error={err("payDate")}><Input type="date" value={pay.date} max={todayIso()} onChange={(e) => setPay((x) => ({ ...x, date: e.target.value }))} /></Field>
                    {drafts.length > 1 && <Field label={tl("Qaysi kurs uchun")}><FilterSelect label={tl("Qaysi kurs uchun")} className="w-full" value={pay.target} onChange={(v) => setPay((x) => ({ ...x, target: v }))} allLabel={tl("Avtomatik")} options={drafts.map((d, i) => ({ value: String(i), label: groupOf(d.groupId)?.name ?? d.groupId }))} /></Field>}
                  </div>
                  <Field label={tl("To'lov usuli")} required group error={err("payMethod")}><MethodPicker value={pay.methodId} onChange={(id) => setPay((x) => ({ ...x, methodId: id }))} /></Field>
                </div>
              )}
            </Section>
          )}

          <section aria-label={tl("Saqlashdan oldin")} className="rounded-lg border-2 border-primary/25 bg-accent/40 p-3 text-[13px]">
            <p className="font-semibold">{tl("Saqlanadi:")}</p>
            <ul className="mt-1 space-y-0.5">
              <li>{tl("O'quvchi:")}{" "}<b>{[p.lastName, p.firstName].filter(Boolean).join(" ") || "—"}</b>{p.phone && <span className="num"> · {p.phone}</span>}</li>
              <li>{tl("Kurslar:")}{" "}{drafts.length ? drafts.map((d) => groupOf(d.groupId)?.name).join(", ") : <span className="text-muted-foreground">{tl("hozircha yo'q (keyin qo'shish mumkin)")}</span>}</li>
              {money && drafts.length > 0 && <li>{tl("Har oy:")}{" "}<b className="num">{fmt.money(monthly)}</b>{firstDeadline && <>{" "}{tl("· birinchi to'lov muddati")}{" "}<b>{fmt.date(firstDeadline.dueDate)}</b></>}</li>}
              {pay.on && <li>{tl("Birinchi to'lov:")}{" "}<b className="num">{pay.amount ? fmt.money(pay.amount) : "—"}</b>{method && ` · ${method.name}`}{pay.amount && monthly ? (pay.amount >= (firstDeadline?.amount ?? monthly) ? tl(" — birinchi oy yopiladi") : tl(" — qisman")) : ""}</li>}
            </ul>
            {tried && Object.values(errors).some(Boolean) && <p role="alert" className="mt-2 font-semibold text-destructive">{tl("Belgilangan maydonlarni to'ldiring — kiritilgan ma'lumotlar saqlanib qoladi.")}</p>}
          </section>
        </div>
      )}
    </Drawer>
  );
}
