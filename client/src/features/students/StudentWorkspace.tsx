/**
 * Student workspace. Same header and actions in two sizes:
 *  - compact (side drawer from the list) for quick inspection,
 *  - full page (/students/:id) with tabs for real work.
 * Frequent actions are buttons; rare ones live in "Boshqa amallar".
 */
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Archive, ArrowRightLeft, ExternalLink, MoreHorizontal, Pause, Pencil, Phone, Play, Plus, StopCircle, Wallet } from "lucide-react";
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
import { discountValue, dueText, ObligationBadge, PaymentDialog } from "@/features/finance/components";
import { StudentMoney } from "@/features/finance/StudentMoney";
import { cn } from "@/lib/utils";
import { EnrollDialog, StatusDialog, TransferDialog } from "./EnrollmentDialogs";

const ACTION = { enrolled: "Kursga yozildi", transferred: "Ko'chirildi", frozen: "Muzlatildi", resumed: "Davom ettirildi", terminated: "O'qish yakunlandi", completed: "Kursni tugatdi", billing: "To'lov sharti o'zgardi" };

/** Money facts of one course: what is open, the next deadline and the badge to show. */
export function courseMoney(a: StudentAccount | undefined, enrollmentId: string) {
  if (!a) return null;
  const obs = a.obligations.filter((o) => o.enrollmentId === enrollmentId && o.status !== "frozen");
  const open = obs.filter((o) => o.balance > 0).sort((x, y) => x.dueDate.localeCompare(y.dueDate));
  const started = open.filter((o) => o.status !== "upcoming");
  const e = a.enrollments.find((x) => x.id === enrollmentId);
  const focus: Obligation | undefined = started[0] ?? open[0];
  return { debt: started.reduce((t, o) => t + o.balance, 0), next: focus ?? null, monthly: e ? e.currentFee - discountValue(e.currentFee, e.currentDiscount) : 0 };
}

function useStudent(id: string) {
  const { can } = useAuth();
  const money = can("finance.read");
  const student = useApi(["students", id], () => api.students.get(id));
  const enrollments = useApi(["enrollments", { studentId: id }], () => api.enrollments.list({ studentId: id }));
  const account = useApi(["accounts", id], () => api.students.account(id), { enabled: money });
  return { student, enrollments, account, money };
}

type Dialogs = { pay: boolean; enroll: boolean; edit: boolean; archive: boolean; transfer: EnrollmentRow | null; status: { id: string; status: "frozen" | "active" | "terminated"; label: string } | null };
const CLOSED: Dialogs = { pay: false, enroll: false, edit: false, archive: false, transfer: null, status: null };

function Header({ s, account, current, compact, onAction }: { s: StudentRow; account?: StudentAccount; current: EnrollmentRow[]; compact?: boolean; onAction: (d: Partial<Dialogs>) => void }) {
  const { can } = useAuth();
  const write = can("enrollments.write");
  const archived = s.status === "archived";
  const next = account?.nextDueDate ? { date: account.nextDueDate, amount: account.nextDueAmount } : null;
  return (
    <section className="flex flex-col gap-3" aria-label="O'quvchi">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={cn("leading-tight", compact ? "text-lg" : "text-[24px]")}>{fmt.fullName(s)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <span className="num font-semibold text-foreground">{s.code}</span>
            <a href={`tel:${s.phone.replace(/\s/g, "")}`} className="num inline-flex items-center gap-1 hover:text-primary"><Phone className="h-3.5 w-3.5" aria-hidden />{s.phone}</a>
            {archived ? <Badge variant="secondary">Arxivda</Badge> : current.length ? <Badge variant="success">O'qiydi</Badge> : <Badge variant="warning">Kursi yo'q</Badge>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("payments.write") && !archived && <Button onClick={() => onAction({ pay: true })}><Wallet />To'lov qabul qilish</Button>}
          {write && !archived && <Button variant="outline" onClick={() => onAction({ enroll: true })}><Plus />Kurs qo'shish</Button>}
          {can("students.write") && <Button variant="outline" onClick={() => onAction({ edit: true })}><Pencil />Tahrirlash</Button>}
          {write && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Boshqa amallar"><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {current.map((e) => (
                  <div key={e.id}>
                    <DropdownMenuLabel className="text-xs text-muted-foreground">{e.courseName} · {e.groupName}</DropdownMenuLabel>
                    {e.status === "active" && <DropdownMenuItem onSelect={() => onAction({ transfer: e })}><ArrowRightLeft className="mr-2 h-4 w-4" />Guruhni almashtirish</DropdownMenuItem>}
                    {e.status === "active" && <DropdownMenuItem onSelect={() => onAction({ status: { id: e.id, status: "frozen", label: `${e.courseName} · ${e.groupName}` } })}><Pause className="mr-2 h-4 w-4" />O'qishni muzlatish</DropdownMenuItem>}
                    {e.status === "frozen" && <DropdownMenuItem onSelect={() => onAction({ status: { id: e.id, status: "active", label: `${e.courseName} · ${e.groupName}` } })}><Play className="mr-2 h-4 w-4" />O'qishni davom ettirish</DropdownMenuItem>}
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onAction({ status: { id: e.id, status: "terminated", label: `${e.courseName} · ${e.groupName}` } })}><StopCircle className="mr-2 h-4 w-4" />O'qishni yakunlash</DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </div>
                ))}
                {can("students.write") && <DropdownMenuItem onSelect={() => onAction({ archive: true })}><Archive className="mr-2 h-4 w-4" />{archived ? "Arxivdan chiqarish" : "Arxivlash"}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg border bg-muted/30 px-4 py-3 sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Faol kurslar</dt><dd className="font-semibold">{current.length ? current.map((e) => e.courseName).join(", ") : "—"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Davomat</dt><dd><RateBadge value={s.attendanceRate} /></dd></div>
        {account ? <>
          <div><dt className="text-xs text-muted-foreground">Qarz</dt><dd className={cn("num font-bold", account.debt > 0 && "text-destructive")}>{fmt.money(account.debt)}{account.overdueDays > 0 && <span className="block text-xs font-semibold">{account.overdueDays} kun kechikkan</span>}{account.credit > 0 && <span className="block text-xs font-semibold text-success">Avans {fmt.money(account.credit)}</span>}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Keyingi to'lov</dt><dd className="num font-semibold">{next ? <>{fmt.date(next.date)}<span className="block text-xs font-normal text-muted-foreground">{fmt.money(next.amount)} · {dueText(next.date)}</span></> : "—"}</dd></div>
        </> : <div><dt className="text-xs text-muted-foreground">O'rtacha baho</dt><dd className="num font-semibold">{fmt.grade(s.averageGrade)}</dd></div>}
      </dl>
    </section>
  );
}

function CourseCards({ list, account, onAction }: { list: EnrollmentRow[]; account?: StudentAccount; onAction: (d: Partial<Dialogs>) => void }) {
  const { can } = useAuth();
  if (!list.length) return <EmptyState title="Faol kurs yo'q" text="Kurs qo'shish tugmasi bilan yozing." />;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {list.map((e) => {
        const m = courseMoney(account, e.id);
        return (
          <article key={e.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <div className="flex items-start justify-between gap-2"><span><b>{e.courseName}</b><span className="block text-[13px] text-muted-foreground">{e.groupName}</span></span><StatusBadge kind="enrollment" value={e.status} /></div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-muted-foreground">Boshlagan</dt><dd className="num">{fmt.date(e.startDate)}</dd>
              {m && <><dt className="text-muted-foreground">Oylik to'lov</dt><dd className="num">{fmt.money(m.monthly)}</dd>
                <dt className="text-muted-foreground">To'lov holati</dt><dd>{m.next ? <ObligationBadge o={m.next} /> : <ObligationBadge o={{ status: "paid", dueDate: "", paidAmount: 0, balance: 0 }} />}</dd>
                <dt className="text-muted-foreground">Keyingi muddat</dt><dd className="num">{m.next ? `${fmt.date(m.next.dueDate)} · ${dueText(m.next.dueDate, m.next.overdueDays)}` : "—"}</dd></>}
            </dl>
            {m && m.debt > 0 && can("payments.write") && <Button size="sm" className="self-start" onClick={() => onAction({ pay: true })}><Wallet />{fmt.money(m.debt)} qabul qilish</Button>}
          </article>
        );
      })}
    </div>
  );
}

function Timeline({ s, enrollments, account }: { s: Student; enrollments: EnrollmentRow[]; account?: StudentAccount }) {
  const items = useMemo(() => {
    const out: { at: string; title: string; text: string; by: string }[] = [{ at: s.registeredAt, title: "Ro'yxatga olindi", text: s.code, by: s.registeredByName }];
    enrollments.forEach((e) => e.history.forEach((h) => out.push({ at: h.at, title: ACTION[h.action], text: `${e.courseName}${h.note ? ` · ${h.note}` : ""}`, by: h.by })));
    account?.payments.forEach((p) => out.push({ at: p.createdAt, title: p.status === "voided" ? "To'lov bekor qilindi" : p.kind === "refund" ? "Pul qaytarildi" : "To'lov qabul qilindi", text: `${fmt.money(p.amount)} · ${p.methodName} · ${p.receiptNo}${p.status === "voided" ? ` · ${p.voidReason}` : ""}`, by: p.createdByName }));
    account?.adjustments.forEach((a) => out.push({ at: a.createdAt, title: "Oylik to'lov kamaytirildi", text: `${fmt.money(a.amount)} · ${a.reason}`, by: a.createdByName }));
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [s, enrollments, account]);
  return (
    <ol className="flex flex-col">
      {items.map((it, i) => (
        <li key={i} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 border-b py-2.5 text-[13px] last:border-b-0">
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
    { invalidate: ["students"], success: "Saqlandi", onSuccess: onDone });
  const set = (p: Partial<Student>) => setF((x) => ({ ...x, ...p }));
  return (
    <form className="flex flex-col gap-3 rounded-lg border p-3" onSubmit={(e) => { e.preventDefault(); m.mutate(undefined); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Familiya" required><Input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} /></Field>
        <Field label="Ism" required><Input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
        <Field label="Telefon" required><Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" /></Field>
        <Field label="Otasining ismi"><Input value={f.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
        <Field label="Tug'ilgan sana"><Input type="date" value={f.birthDate ?? ""} onChange={(e) => set({ birthDate: e.target.value || null })} /></Field>
        <Field label="Vasiy"><Input value={f.guardianName} onChange={(e) => set({ guardianName: e.target.value })} /></Field>
        <Field label="Vasiy telefoni"><Input value={f.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} inputMode="tel" /></Field>
      </div>
      <Field label="Izoh"><Textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      <div className="flex gap-2"><Button type="submit" disabled={m.isPending || !f.firstName.trim() || !f.lastName.trim()}>Saqlash</Button><Button type="button" variant="outline" onClick={onDone}>Bekor qilish</Button></div>
    </form>
  );
}

function Overview({ s, editing, onEdited }: { s: Student; editing: boolean; onEdited: () => void }) {
  if (editing) return <EditStudent s={s} onDone={onEdited} />;
  const row = (k: string, v: ReactNode) => <><dt className="text-muted-foreground">{k}</dt><dd>{v || "—"}</dd></>;
  return (
    <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px] sm:grid-cols-[140px_minmax(0,1fr)_140px_minmax(0,1fr)]">
      {row("Otasining ismi", s.middleName)}{row("Tug'ilgan sana", s.birthDate && fmt.date(s.birthDate))}
      {row("Vasiy", s.guardianName)}{row("Vasiy telefoni", s.guardianPhone && <a className="num hover:text-primary" href={`tel:${s.guardianPhone.replace(/\s/g, "")}`}>{s.guardianPhone}</a>)}
      {row("Ro'yxatdan o'tgan", `${fmt.date(s.registeredAt)} · ${s.registeredByName}`)}{row("Izoh", <span className="whitespace-pre-line">{s.notes}</span>)}
    </dl>
  );
}

export function StudentWorkspace({ id, compact, initialTab = "overview", onTab, startEnroll, onDialogClosed }: { id: string; compact?: boolean; initialTab?: string; onTab?: (t: string) => void; startEnroll?: boolean; onDialogClosed?: () => void }) {
  const { can } = useAuth();
  const { student, enrollments, account, money } = useStudent(id);
  const [d, setDialogs] = useState<Dialogs>(startEnroll ? { ...CLOSED, enroll: true } : CLOSED);
  const setD = (next: Dialogs) => { setDialogs(next); if (next === CLOSED) onDialogClosed?.(); };
  const [tab, setTabState] = useState(initialTab === "money" && !money ? "overview" : initialTab);
  const setTab = (t: string) => { setTabState(t); onTab?.(t); };
  const progress = useApi(["students", id, "progress"], () => api.students.progress(id), { enabled: !compact && (tab === "attendance" || tab === "results") });
  const archive = useApiMutation(() => api.students.update(id, { status: student.data?.status === "archived" ? "active" : "archived" }), { invalidate: ["students"], success: () => (student.data?.status === "archived" ? "Arxivdan chiqarildi" : "Arxivlandi"), onSuccess: () => setD(CLOSED) });
  const open = (p: Partial<Dialogs>) => { if (p.edit) { setTab("overview"); } setD({ ...CLOSED, ...p }); };

  if (student.error) return <ErrorState error={student.error} onRetry={() => student.refetch()} />;
  const s = student.data;
  if (!s) return <PageLoading />;
  const all = enrollments.data ?? [];
  const current = all.filter((e) => e.status === "active" || e.status === "frozen");
  const past = all.filter((e) => e.status === "terminated" || e.status === "completed");
  const name = fmt.name(s);

  const attendanceColumns: Column<{ date: string; courseName: string; mark: "present" | "late" | "absent" | "excused"; topic: string }>[] = [
    { key: "d", header: "Sana", cell: (a) => fmt.date(a.date) }, { key: "c", header: "Kurs", cell: (a) => a.courseName }, { key: "t", header: "Mavzu", cell: (a) => a.topic || "—" }, { key: "m", header: "Holat", cell: (a) => <StatusBadge kind="mark" value={a.mark} /> },
  ];

  const body = compact ? (
    <div className="flex flex-col gap-4">
      <CourseCards list={current} account={account.data} onAction={open} />
      {d.edit ? <EditStudent s={s} onDone={() => setD(CLOSED)} /> : <Overview s={s} editing={false} onEdited={() => undefined} />}
      <Button asChild variant="outline" className="self-start"><Link href={`/students/${s.id}`}><ExternalLink />To'liq profilni ochish</Link></Button>
    </div>
  ) : (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="w-full justify-start overflow-x-auto">
        <TabsTrigger value="overview">Umumiy</TabsTrigger>
        <TabsTrigger value="courses">Kurslar ({current.length})</TabsTrigger>
        {money && <TabsTrigger value="money">To'lovlar</TabsTrigger>}
        <TabsTrigger value="attendance">Davomat</TabsTrigger>
        <TabsTrigger value="results">Natijalar</TabsTrigger>
        <TabsTrigger value="history">Faoliyat tarixi</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="flex flex-col gap-4 pt-2">
        <Overview s={s} editing={d.edit} onEdited={() => setD(CLOSED)} />
        <CourseCards list={current} account={account.data} onAction={open} />
      </TabsContent>
      <TabsContent value="courses" className="flex flex-col gap-3 pt-2">
        <CourseCards list={current} account={account.data} onAction={open} />
        {current.map((e) => (
          <details key={e.id} className="rounded-md border px-3 py-2 text-[13px]"><summary className="cursor-pointer font-semibold">{e.courseName}: tarix ({e.history.length}) · <span className="num font-normal text-muted-foreground">{e.id}</span></summary>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">{e.history.map((h, i) => <li key={i}>{fmt.date(h.at)} — {ACTION[h.action]}{h.note && `: ${h.note}`} ({h.by})</li>)}</ul></details>
        ))}
        {past.length > 0 && <p className="text-[13px] text-muted-foreground">Avvalgi kurslar: {past.map((e) => `${e.courseName} (${e.status === "completed" ? "tugatgan" : "yakunlangan"}, ${fmt.date(e.endDate)})`).join("; ")}</p>}
      </TabsContent>
      {money && <TabsContent value="money" className="pt-2"><StudentMoney studentId={s.id} /></TabsContent>}
      <TabsContent value="attendance" className="pt-2">
        <div className="rounded-lg border"><DataTable caption="Davomat tarixi" rows={progress.data?.attendance} loading={progress.isLoading} error={progress.error} rowKey={(a) => a.date + a.courseName} pageSize={20} columns={attendanceColumns} /></div>
      </TabsContent>
      <TabsContent value="results" className="flex flex-col gap-3 pt-2">
        {progress.isLoading ? <PageLoading /> : progress.data?.courses.length === 0 ? <EmptyState title="Hali natija yo'q" /> : progress.data?.courses.map((c) => (
          <div key={c.enrollment.id} className="rounded-lg border p-3">
            <div className="flex flex-wrap justify-between gap-2"><b>{c.courseName} · {c.groupName}</b><span className="text-[13px]">O'rtacha baho <b className="num">{fmt.grade(c.averageGrade)}</b> · davomat <b className="num">{fmt.pct(c.attendanceRate)}</b></span></div>
            <div className="mt-2 flex flex-wrap gap-1.5">{c.grades.length ? c.grades.slice(0, 20).map((g) => <span key={g.date} className="rounded-sm bg-muted px-2 py-0.5 text-xs" title={g.topic}>{fmt.date(g.date).slice(0, 5)} · <b>{g.value}</b></span>) : <span className="text-[13px] text-muted-foreground">Hali baho yo'q</span>}</div>
          </div>
        ))}
      </TabsContent>
      <TabsContent value="history" className="pt-2"><Timeline s={s} enrollments={all} account={account.data} /></TabsContent>
    </Tabs>
  );

  return (
    <div className="flex flex-col gap-4">
      <Header s={s} account={account.data} current={current} compact={compact} onAction={open} />
      {body}
      <PaymentDialog open={d.pay} studentId={s.id} onClose={() => setD(CLOSED)} />
      <EnrollDialog open={d.enroll} onClose={() => setD(CLOSED)} studentId={s.id} exclude={current.map((e) => e.groupId)} />
      <TransferDialog open={!!d.transfer} onClose={() => setD(CLOSED)} enrollment={d.transfer ? { ...d.transfer, studentName: name, branchId: s.branchId } : null} />
      <StatusDialog target={d.status} onClose={() => setD(CLOSED)} />
      {can("students.write") && <ConfirmDialog open={d.archive} onClose={() => setD(CLOSED)} title={s.status === "archived" ? "Arxivdan chiqarish" : "O'quvchini arxivlash"} confirmLabel={s.status === "archived" ? "Chiqarish" : "Arxivlash"}
        description={s.status === "archived" ? "O'quvchi yana ro'yxatlarda ko'rinadi." : "Arxivdagi o'quvchi ro'yxatlarda ko'rinmaydi. Ma'lumot, to'lovlar va tarix saqlanadi. Faol kursi bo'lsa, avval o'qishni yakunlang."}
        pending={archive.isPending} onConfirm={() => archive.mutate(undefined)} />}
    </div>
  );
}
