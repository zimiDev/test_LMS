/**
 * Qarzdorlar — answers at a glance: who, how much, which course, since when, how late, last payment, and what to do.
 * Everything is computed from enrollments and payments; nothing here is typed in.
 */
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Download, Phone } from "lucide-react";
import { Link } from "wouter";
import type { DebtRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, FilterSelect, Money, Page, PageHeader, Panel, SearchInput, Segmented, Toolbar, fmt, useDebounced, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { exportXlsx } from "@/lib/exportXlsx";
import { useBranches } from "@/features/shared/refs";
import { cn } from "@/lib/utils";
import { DebtBadge, PaymentDialog, Stat, dueText } from "./components";

type Filter = "overdue" | "today" | "due_soon" | "all";

export default function DebtsPage() {
  const { can, session } = useAuth();
  const [s, set] = useUrlState({ q: "", filter: "overdue", days: "", sort: "days", branch: "", page: "1" });
  const q = useDebounced(s.q);
  const multiBranch = !session?.user.branchId;
  const { data: branches = [] } = useBranches();
  const query = { q, filter: s.filter === "all" ? "" : s.filter, minDays: s.days, sort: s.sort, branchId: s.branch, page: s.page, pageSize: 50 };
  const list = useApi(["debts", query], () => api.finance.debts(query), { placeholderData: keepPreviousData });
  const [paying, setPaying] = useState<string | null>(null);

  const columns: Column<DebtRow>[] = [
    { key: "n", header: "O'quvchi", cell: (r) => <span><Link href={`/students/${r.studentId}?tab=money`} className="font-semibold hover:text-primary hover:underline">{r.studentName}</Link>
      <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="num flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><Phone className="h-3 w-3" aria-hidden />{r.phone}{multiBranch && ` · ${r.branchName}`}</a></span>, sortValue: (r) => r.studentName },
    { key: "c", header: "Kurs", cell: (r) => <span className="text-[13px]">{r.courses || r.groups || "—"}</span> },
    { key: "d", header: "Qarz summasi", align: "right", cell: (r) => <span className="flex flex-col items-end"><Money value={r.debt || r.nextDueAmount} tone={r.overdue ? "debt" : undefined} />{r.overdue > 0 && r.overdue !== r.debt && <span className="num text-xs text-destructive">{fmt.amount(r.overdue)} kechikkan</span>}</span>, sortValue: (r) => r.debt },
    { key: "m", header: "To'lov muddati", cell: (r) => <span className="num text-[13px]">{r.oldestDueDate ? fmt.date(r.oldestDueDate) : "—"}</span>, sortValue: (r) => r.oldestDueDate ?? "" },
    { key: "k", header: "Kechikish", cell: (r) => <span className="flex flex-col items-start gap-1"><span className={cn("text-[13px] font-semibold", r.overdueDays ? "text-destructive" : r.dueToday ? "text-warning" : "text-muted-foreground")}>{dueText(r.oldestDueDate, r.overdueDays)}</span><DebtBadge r={r} /></span>, sortValue: (r) => r.overdueDays },
    { key: "l", header: "Oxirgi to'lov", cell: (r) => r.lastPaymentDate ? <span className="num text-[13px]">{fmt.date(r.lastPaymentDate)}<span className="block text-xs text-muted-foreground">{fmt.money(r.lastPaymentAmount)}</span></span> : <span className="text-[13px] text-muted-foreground">To'lamagan</span>, sortValue: (r) => r.lastPaymentDate ?? "" },
    { key: "x", header: "Amal", align: "right", cell: (r) => <span className="flex justify-end gap-1">{can("payments.write") && <Button size="sm" onClick={() => setPaying(r.studentId)}>To'lov</Button>}<Button asChild size="sm" variant="ghost"><Link href={`/students/${r.studentId}?tab=money`}>Profil</Link></Button></span> },
  ];
  const exportRows = async () => {
    const all = await api.finance.debts({ ...query, page: 1, pageSize: 500 });
    exportXlsx([["O'quvchi ID", "O'quvchi", "Filial", "Telefon", "Vasiy telefoni", "Kurs", "Qarz", "Muddati o'tgan", "To'lov muddati", "Kechikish (kun)", "Qarz boshlangan", "Oxirgi to'lov", "Oxirgi to'lov summasi"],
      ...all.items.map((r) => [r.studentCode, r.studentName, r.branchName, r.phone, r.guardianPhone, r.courses, r.debt, r.overdue, r.oldestDueDate ? fmt.date(r.oldestDueDate) : "", r.overdueDays, r.debtStartDate ? fmt.date(r.debtStartDate) : "", r.lastPaymentDate ? fmt.date(r.lastPaymentDate) : "", r.lastPaymentAmount])], "qarzdorlar.xlsx");
  };

  return (
    <Page>
      <PageHeader title="Qarzdorlar" subtitle="Qarz va kechikish avtomatik hisoblanadi — kursga yozilish, to'lovlar va chegirmalardan." actions={<Button variant="outline" onClick={exportRows}><Download />Excel</Button>} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Jami qarz (ro'yxatda)" tone="danger">{list.data ? fmt.money(list.data.totalDebt) : "…"}</Stat>
        <Stat label="Muddati o'tgan" tone="danger">{list.data ? fmt.money(list.data.totalOverdue) : "…"}</Stat>
        <Stat label="O'quvchilar">{list.data?.total ?? "…"}</Stat>
      </div>
      <Toolbar>
        <Segmented<Filter> label="Qaysilar" value={s.filter as Filter} onChange={(v) => set({ filter: v, page: "1" })} options={[{ value: "overdue", label: "Muddati o'tgan" }, { value: "today", label: "Bugun to'lanadi" }, { value: "due_soon", label: "Muddati yaqin" }, { value: "all", label: "Barcha qarzdorlar" }]} />
        <SearchInput value={s.q} onChange={(v) => set({ q: v, page: "1" })} placeholder="Ism, telefon, ID yoki guruh" />
        {s.filter !== "today" && s.filter !== "due_soon" && <FilterSelect label="Kechikish" value={s.days} onChange={(v) => set({ days: v, page: "1" })} allLabel="Har qanday kechikish" options={[{ value: "7", label: "7 kundan ko'p" }, { value: "30", label: "30 kundan ko'p" }, { value: "60", label: "60 kundan ko'p" }]} />}
        {multiBranch && <FilterSelect label="Filial" value={s.branch} onChange={(v) => set({ branch: v, page: "1" })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterSelect label="Tartib" value={s.sort} onChange={(v) => set({ sort: v || "days" })} options={[{ value: "days", label: "Eng uzoq kechikkan" }, { value: "amount", label: "Eng katta qarz" }, { value: "name", label: "Ism bo'yicha" }]} />
      </Toolbar>
      <Panel>
        <DataTable caption="Qarzdorlar" columns={columns} rows={list.data?.items} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={(r) => r.studentId}
          server={list.data ? { total: list.data.total, page: list.data.page, pageSize: list.data.pageSize, onPage: (p) => set({ page: String(p) }) } : undefined} />
      </Panel>
      {can("payments.write") && <PaymentDialog open={!!paying} studentId={paying} onClose={() => setPaying(null)} />}
    </Page>
  );
}
