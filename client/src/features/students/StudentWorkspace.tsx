/**
 * Student profile (/students/:id) — the one place every student name in the app opens.
 * Top: who (name, contacts, branch), what they study (active courses and groups) and,
 * for finance roles, total debt, overdue debt and the next payment date.
 * Frequent actions are buttons; rare ones live in "Boshqa amallar".
 */
import { useMemo, useState, type ReactNode } from "react";
import { Archive, ArrowRightLeft, MoreHorizontal, Pause, Pencil, Phone, Play, Plus, StopCircle, Wallet } from "lucide-react";
import type { EnrollmentRow, Obligation, Student, StudentAccount, StudentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Money, PageLoading, RateBadge, StatusBadge, fmt, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { discountValue, dueText, graceNote, ObligationBadge, PaymentDialog } from "@/features/finance/components";
import { StudentMoney } from "@/features/finance/StudentMoney";
import { useNames } from "@/features/shared/refs";
import { AttendanceHistoryTable } from "@/features/attendance/AttendanceHistory";
import { cn } from "@/lib/utils";
import { EnrollDialog, StatusDialog, TransferDialog } from "./EnrollmentDialogs";

import { tl, tlx, tmap, useLang } from "@/lib/i18n";
const ACTION = tmap({ enrolled: "Kursga yozildi", transferred: "Ko'chirildi", frozen: "Muzlatildi", resumed: "Davom ettirildi", terminated: "O'qish yakunlandi", completed: "Kursni tugatdi", billing: "To'lov sharti o'zgardi" }, ["enrolled","transferred","frozen","resumed","terminated","completed","billing"]);

/** Money facts of one course: what is open, the next deadline and the badge to show. */
export function courseMoney(a: StudentAccount | undefined, enrollmentId: string) {
  if (!a) return null;
  const obs = a.obligations.filter((o) => o.enrollmentId === enrollmentId && o.status !== "frozen");
  const open = obs.filter((o) => o.balance > 0).sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const started = open.filter((o) => o.status !== "upcoming");
  const e = a.enrollments.find((x) => x.id === enrollmentId);
  const focus: Obligation | undefined = started[0] ?? open[0];
  return {
    debt: started.reduce((t, o) => t + o.balance, 0),
    overdue: started.filter((o) => o.status === "overdue").reduce((t, o) => t + o.balance, 0),
    next: focus ?? null,
    monthly: e ? e.currentFee - discountValue(e.currentFee, e.currentDiscount) : 0,
  };
}

function useStudent(id: string) {
  const { can } = useAuth();
  const money = can("finance.read");
  const student = useApi(["students", id], () => api.students.get(id));
  const enrollments = useApi(["enrollments", { studentId: id }], () => api.enrollments.list({ studentId: id }));
  const account = useApi(["accounts", id], () => api.students.account(id), { enabled: money });
  return { student, enrollments, account, money };
}

type Dialogs = { pay: boolean; payCourse: string; enroll: boolean; edit: boolean; archive: boolean; transfer: EnrollmentRow | null; status: { id: string; status: "frozen" | "active" | "terminated"; label: string } | null };
const CLOSED: Dialogs = { pay: false, payCourse: "", enroll: false, edit: false, archive: false, transfer: null, status: null };

function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0", className)}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold">{children}</dd></div>;
}

function Header({ s, account, current, onAction }: { s: StudentRow; account?: StudentAccount; current: EnrollmentRow[]; onAction: (d: Partial<Dialogs>) => void }) {
  const { can } = useAuth();
  const names = useNames();
  const write = can("enrollments.write");
  const archived = s.status === "archived";
  const tel = (p: string) => `tel:${p.replace(/\s/g, "")}`;
  return (
    <section className="flex flex-col gap-3" aria-label={tl("O'quvchi")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight md:text-[24px]">{fmt.fullName(s)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <span className="num font-semibold text-foreground">{s.code}</span>
            <span>{tl("{0} filiali", names.branch(s.branchId))}</span>
            {archived ? <Badge variant="secondary">{tl("Arxivda")}</Badge> : current.length ? <Badge variant="success">{tl("O'qiydi")}</Badge> : <Badge variant="warning">{tl("Kursi yo'q")}</Badge>}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
            <a href={tel(s.phone)} className="num inline-flex items-center gap-1 hover:text-primary"><Phone className="h-3.5 w-3.5" aria-hidden />{s.phone}</a>
            {s.guardianPhone && <a href={tel(s.guardianPhone)} className="num inline-flex items-center gap-1 text-muted-foreground hover:text-primary"><Phone className="h-3.5 w-3.5" aria-hidden />{tl("Vasiy")}{s.guardianName && ` (${s.guardianName})`}: {s.guardianPhone}</a>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("payments.write") && !archived && <Button onClick={() => onAction({ pay: true })}><Wallet />{tl("To'lov qabul qilish")}</Button>}
          {write && !archived && <Button variant="outline" onClick={() => onAction({ enroll: true })}><Plus />{tl("Kurs qo'shish")}</Button>}
          {can("students.write") && <Button variant="outline" onClick={() => onAction({ edit: true })}><Pencil />{tl("Tahrirlash")}</Button>}
          {write && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={tl("Boshqa amallar")}><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {current.map((e) => (
                  <div key={e.id}>
                    <DropdownMenuLabel className="text-xs text-muted-foreground">{e.courseName} · {e.groupName}</DropdownMenuLabel>
                    {e.status === "active" && <DropdownMenuItem onSelect={() => onAction({ transfer: e })}><ArrowRightLeft className="mr-2 h-4 w-4" />{tl("Guruhni almashtirish")}</DropdownMenuItem>}
                    {e.status === "active" && <DropdownMenuItem onSelect={() => onAction({ status: { id: e.id, status: "frozen", label: `${e.courseName} · ${e.groupName}` } })}><Pause className="mr-2 h-4 w-4" />{tl("O'qishni muzlatish")}</DropdownMenuItem>}
                    {e.status === "frozen" && <DropdownMenuItem onSelect={() => onAction({ status: { id: e.id, status: "active", label: `${e.courseName} · ${e.groupName}` } })}><Play className="mr-2 h-4 w-4" />{tl("O'qishni davom ettirish")}</DropdownMenuItem>}
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onAction({ status: { id: e.id, status: "terminated", label: `${e.courseName} · ${e.groupName}` } })}><StopCircle className="mr-2 h-4 w-4" />{tl("O'qishni yakunlash")}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </div>
                ))}
                {can("students.write") && <DropdownMenuItem onSelect={() => onAction({ archive: true })}><Archive className="mr-2 h-4 w-4" />{archived ? tl("Arxivdan chiqarish") : tl("Arxivlash")}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border bg-muted/30 px-4 py-3 lg:grid-cols-4">
        <Fact label={tl("Faol kurslar va guruhlar")} className="col-span-2 lg:col-span-1">
          {current.length ? <ul className="space-y-0.5">{current.map((e) => <li key={e.id}>{e.courseName} <span className="font-normal text-muted-foreground">· {e.groupName}{e.status === "frozen" && " (muzlatilgan)"}</span></li>)}</ul> : "—"}
        </Fact>
        {account ? <>
          <Fact label={tl("Jami qarz")}><span className={cn("num text-[17px]", account.debt > 0 && "text-destructive")}>{fmt.money(account.debt)}</span>{account.credit > 0 && <span className="block text-xs text-success">{tlx("Avans {0}", fmt.money(account.credit))}</span>}</Fact>
          <Fact label={tl("Muddati o'tgan")}><span className={cn("num text-[17px]", account.overdue > 0 && "text-destructive")}>{fmt.money(account.overdue)}</span>{account.overdueDays > 0 && <span className="block text-xs text-destructive">{tlx("{0} kun kechikkan", account.overdueDays)} <span className="font-normal text-muted-foreground">· {graceNote(account.overdueDueDate, account.graceDays)}</span></span>}</Fact>
          <Fact label={tl("Keyingi to'lov")}>{account.nextDueDate ? <><span className="num">{fmt.date(account.nextDueDate)}</span><span className="block text-xs font-normal text-muted-foreground">{fmt.money(account.nextDueAmount)} · {dueText(account.nextDueDate, account.graceDays)}</span></> : "—"}</Fact>
        </> : can("attendance.read") ? <Fact label={tl("Davomat")}><RateBadge value={s.attendanceRate} /></Fact> : null}
      </dl>
    </section>
  );
}

function CourseCards({ list, account, onPay }: { list: EnrollmentRow[]; account?: StudentAccount; onPay: (enrollmentId: string) => void }) {
  const { can } = useAuth();
  if (!list.length) return <EmptyState title={tl("Faol kurs yo'q")} text={tl("Kurs qo'shish tugmasi bilan yozing.")} />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {list.map((e) => {
        const m = courseMoney(account, e.id);
        return (
          <article key={e.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <div className="flex items-start justify-between gap-2"><span className="min-w-0"><b>{e.courseName}</b><span className="block text-[13px] text-muted-foreground">{e.groupName}</span></span><StatusBadge kind="enrollment" value={e.status} /></div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-muted-foreground">{tl("Boshlagan")}</dt><dd className="num">{fmt.date(e.startDate)}</dd>
              {m && <><dt className="text-muted-foreground">{tl("Oylik to'lov")}</dt><dd className="num">{fmt.money(m.monthly)}</dd>
                <dt className="text-muted-foreground">{tl("Qarz")}</dt><dd><Money value={m.debt} tone="debt" />{m.overdue > 0 && m.overdue !== m.debt && <span className="block text-xs text-destructive">{tlx("{0} muddati o'tgan", fmt.money(m.overdue))}</span>}</dd>
                <dt className="text-muted-foreground">{tl("Holat")}</dt><dd>{m.next ? <ObligationBadge o={m.next} /> : <ObligationBadge o={{ status: "paid", dueDate: "", paidAmount: 0, balance: 0 }} />}</dd>
                <dt className="text-muted-foreground">{tl("Keyingi muddat")}</dt><dd className="num">{m.next ? `${fmt.date(m.next.dueDate)} · ${dueText(m.next.dueDate, account?.graceDays ?? 0)}` : "—"}</dd></>}
            </dl>
            {m && m.debt > 0 && can("payments.write") && <Button size="sm" className="self-start" onClick={() => onPay(e.id)}><Wallet />{tl("To'lov qabul qilish")}</Button>}
          </article>
        );
      })}
    </div>
  );
}

function RecentPayments({ account, onAll }: { account?: StudentAccount; onAll: () => void }) {
  if (!account) return null;
  const list = account.payments.slice(0, 5);
  return (
    <section className="flex flex-col gap-2" aria-labelledby="recent-pay">
      <div className="flex items-center justify-between"><h2 id="recent-pay" className="text-[15px] font-bold">{tl("To'lovlar tarixi")}</h2>{account.payments.length > 0 && <Button size="sm" variant="ghost" onClick={onAll}>{tlx("Barchasi ({0})", account.payments.length)}</Button>}</div>
      {list.length ? (
        <ul className="divide-y rounded-lg border text-[13px]">{list.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-2">
            <span className="min-w-0"><span className="num">{fmt.date(p.date)}</span> · {p.courseName} <span className="text-muted-foreground">· {p.methodName}</span></span>
            <span className={cn("num font-semibold", p.status === "voided" && "text-muted-foreground line-through")}>{p.kind === "refund" ? "−" : ""}{fmt.money(p.amount)}</span>
          </li>
        ))}</ul>
      ) : <p className="rounded-lg border px-3 py-3 text-[13px] text-muted-foreground">{tl("Hali to'lov yo'q.")}</p>}
    </section>
  );
}

function Timeline({ s, enrollments, account }: { s: Student; enrollments: EnrollmentRow[]; account?: StudentAccount }) {
  const lang = useLang();
  const items = useMemo(() => {
    const out: { at: string; title: string; text: string; by: string }[] = [{ at: s.registeredAt, title: tl("Ro'yxatga olindi"), text: s.code, by: s.registeredByName }];
    enrollments.forEach((e) => e.history.forEach((h) => out.push({ at: h.at, title: ACTION[h.action], text: `${e.courseName}${h.note ? ` · ${h.note}` : ""}`, by: h.by })));
    account?.payments.forEach((p) => out.push({ at: p.createdAt, title: p.status === "voided" ? tl("To'lov bekor qilindi") : p.kind === "refund" ? tl("Pul qaytarildi") : tl("To'lov qabul qilindi"), text: `${fmt.money(p.amount)} · ${p.methodName} · ${p.receiptNo}${p.status === "voided" ? ` · ${p.voidReason}` : ""}`, by: p.createdByName }));
    account?.adjustments.forEach((a) => out.push({ at: a.createdAt, title: tl("Oylik to'lov kamaytirildi"), text: `${fmt.money(a.amount)} · ${a.reason}`, by: a.createdByName }));
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [s, enrollments, account, lang]);
  return (
    <ol className="flex flex-col">
      {items.map((it, i) => (
        <li key={i} className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 border-b py-2.5 text-[13px] last:border-b-0 sm:grid-cols-[120px_minmax(0,1fr)]">
          <span className="num text-muted-foreground">{fmt.dateTime(it.at)}</span>
          <span><b>{it.title}</b> <span className="text-muted-foreground">· {it.by}</span><span className="block">{it.text}</span></span>
        </li>
      ))}
    </ol>
  );
}

function EditStudent({ s, onDone }: { s: Student; onDone: () => void }) {
  const [f, setF] = useState(s);
  const m = useApiMutation(() => api.students.update(s.id, { firstName: f.firstName, lastName: f.lastName, middleName: f.middleName, phone: f.phone, guardianName: f.guardianName, guardianPhone: f.guardianPhone, birthDate: f.birthDate, notes: f.notes }),
    { invalidate: ["students"], success: tl("Saqlandi"), onSuccess: onDone });
  const set = (p: Partial<Student>) => setF((x) => ({ ...x, ...p }));
  return (
    <form className="flex flex-col gap-3 rounded-lg border p-3" onSubmit={(e) => { e.preventDefault(); m.mutate(undefined); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tl("Familiya")} required><Input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} /></Field>
        <Field label={tl("Ism")} required><Input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
        <Field label={tl("Telefon")} required><Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" /></Field>
        <Field label={tl("Otasining ismi")}><Input value={f.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
        <Field label={tl("Tug'ilgan sana")}><Input type="date" value={f.birthDate ?? ""} onChange={(e) => set({ birthDate: e.target.value || null })} /></Field>
        <Field label={tl("Vasiy")}><Input value={f.guardianName} onChange={(e) => set({ guardianName: e.target.value })} /></Field>
        <Field label={tl("Vasiy telefoni")}><Input value={f.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} inputMode="tel" /></Field>
      </div>
      <Field label={tl("Izoh")}><Textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <div className="flex gap-2"><Button type="submit" disabled={m.isPending || !f.firstName.trim() || !f.lastName.trim()}>{tl("Saqlash")}</Button><Button type="button" variant="outline" onClick={onDone}>{tl("Bekor qilish")}</Button></div>
    </form>
  );
}

function Details({ s }: { s: Student }) {
  const row = (k: string, v: ReactNode) => <><dt className="text-muted-foreground">{k}</dt><dd>{v || "—"}</dd></>;
  return (
    <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px] sm:grid-cols-[140px_minmax(0,1fr)_140px_minmax(0,1fr)]">
      {row(tl("Otasining ismi"), s.middleName)}{row(tl("Tug'ilgan sana"), s.birthDate && fmt.date(s.birthDate))}
      {row(tl("Ro'yxatdan o'tgan"), `${fmt.date(s.registeredAt)} · ${s.registeredByName}`)}{row(tl("Izoh"), <span className="whitespace-pre-line">{s.notes}</span>)}
    </dl>
  );
}

export function StudentWorkspace({ id, initialTab = "overview", onTab, startEnroll, onDialogClosed }: { id: string; initialTab?: string; onTab?: (t: string) => void; startEnroll?: boolean; onDialogClosed?: () => void }) {
  const { can } = useAuth();
  const attendance = can("attendance.read");
  const { student, enrollments, account, money } = useStudent(id);
  const [d, setDialogs] = useState<Dialogs>(startEnroll ? { ...CLOSED, enroll: true } : CLOSED);
  const setD = (next: Dialogs) => { setDialogs(next); if (next === CLOSED) onDialogClosed?.(); };
  const allowed = (t: string) => (t === "money" ? money : t === "attendance" ? attendance : ["overview", "courses", "history"].includes(t));
  const [tab, setTabState] = useState(allowed(initialTab) ? initialTab : "overview");
  const setTab = (t: string) => { setTabState(t); onTab?.(t); };
  const progress = useApi(["students", id, "progress"], () => api.students.progress(id), { enabled: attendance && tab === "attendance" });
  const archive = useApiMutation(() => api.students.update(id, { status: student.data?.status === "archived" ? "active" : "archived" }), { invalidate: ["students"], success: () => (student.data?.status === "archived" ? tl("Arxivdan chiqarildi") : tl("Arxivlandi")), onSuccess: () => setD(CLOSED) });
  const open = (p: Partial<Dialogs>) => { if (p.edit) setTab("overview"); setD({ ...CLOSED, ...p }); };

  if (student.error) return <ErrorState error={student.error} onRetry={() => student.refetch()} />;
  const s = student.data;
  if (!s) return <PageLoading />;
  const all = enrollments.data ?? [];
  const current = all.filter((e) => e.status === "active" || e.status === "frozen");
  const name = fmt.name(s);

  return (
    <div className="flex flex-col gap-4">
      <Header s={s} account={account.data} current={current} onAction={open} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">{tl("Umumiy")}</TabsTrigger>
          {money && <TabsTrigger value="money">{tl("To'lovlar")}</TabsTrigger>}
          <TabsTrigger value="courses">{tlx("Kurslar tarixi ({0})", all.length)}</TabsTrigger>
          {attendance && <TabsTrigger value="attendance">{tl("Davomat")}</TabsTrigger>}
          <TabsTrigger value="history">{tl("Faoliyat")}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="flex flex-col gap-4 pt-2">
          {d.edit ? <EditStudent s={s} onDone={() => setD(CLOSED)} /> : null}
          <section className="flex flex-col gap-2" aria-labelledby="courses-h">
            <h2 id="courses-h" className="text-[15px] font-bold">{money ? tl("Kurslar bo'yicha qarz") : tl("Kurslar")}</h2>
            <CourseCards list={current} account={account.data} onPay={(payCourse) => open({ pay: true, payCourse })} />
          </section>
          {money && <RecentPayments account={account.data} onAll={() => setTab("money")} />}
          {!d.edit && <Details s={s} />}
        </TabsContent>
        {money && <TabsContent value="money" className="pt-2"><StudentMoney studentId={s.id} /></TabsContent>}
        <TabsContent value="courses" className="pt-2">
          {all.length === 0 ? <EmptyState title={tl("Hali kursga yozilmagan")} /> : (
            <ul className="flex flex-col gap-2">
              {all.map((e) => (
                <li key={e.id} className="rounded-lg border px-3 py-2 text-[13px]">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{e.courseName}</b> · {e.groupName} <span className="num text-muted-foreground">· {fmt.date(e.startDate)}{e.endDate && ` – ${fmt.date(e.endDate)}`}</span></span><StatusBadge kind="enrollment" value={e.status} /></div>
                  <ul className="mt-1 space-y-0.5 text-muted-foreground">{e.history.map((h, i) => <li key={i}>{fmt.date(h.at)} — {ACTION[h.action]}{h.note && `: ${h.note}`} ({h.by})</li>)}</ul>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
        {attendance && (
          <TabsContent value="attendance" className="pt-2">
            <div className="rounded-lg border"><AttendanceHistoryTable rows={progress.data?.attendance} loading={progress.isLoading} error={progress.error} /></div>
          </TabsContent>
        )}
        <TabsContent value="history" className="pt-2"><Timeline s={s} enrollments={all} account={account.data} /></TabsContent>
      </Tabs>
      <PaymentDialog open={d.pay} studentId={s.id} enrollmentId={d.payCourse || undefined} onClose={() => setD(CLOSED)} />
      <EnrollDialog open={d.enroll} onClose={() => setD(CLOSED)} studentId={s.id} exclude={current.map((e) => e.groupId)} />
      <TransferDialog open={!!d.transfer} onClose={() => setD(CLOSED)} enrollment={d.transfer ? { ...d.transfer, studentName: name, branchId: s.branchId } : null} />
      <StatusDialog target={d.status} onClose={() => setD(CLOSED)} />
      {can("students.write") && <ConfirmDialog open={d.archive} onClose={() => setD(CLOSED)} title={s.status === "archived" ? tl("Arxivdan chiqarish") : tl("O'quvchini arxivlash")} confirmLabel={s.status === "archived" ? tl("Chiqarish") : tl("Arxivlash")}
        description={s.status === "archived" ? tl("O'quvchi yana ro'yxatlarda ko'rinadi.") : tl("Arxivdagi o'quvchi ro'yxatlarda ko'rinmaydi. Ma'lumot, to'lovlar va tarix saqlanadi. Faol kursi bo'lsa, avval o'qishni yakunlang.")}
        pending={archive.isPending} onConfirm={() => archive.mutate(undefined)} />}
    </div>
  );
}
