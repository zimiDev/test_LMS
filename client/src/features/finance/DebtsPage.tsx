/**
 * Qarzdorlar — answers at a glance: who, how much, which course, since when, how late, last payment, and what to do.
 * Everything is computed from enrollments and payments; nothing here is typed in.
 */
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Download, Phone } from "lucide-react";
import { Link, useLocation } from "wouter";
import type { DebtRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, FilterSelect, Money, Page, PageHeader, Panel, SearchInput, Segmented, Toolbar, fmt, useDebounced, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { downloadWorksheet } from "@/lib/excel";
import { useBranches } from "@/features/shared/refs";
import { cn } from "@/lib/utils";
import { DebtBadge, PaymentDialog, Stat, accountDueText, graceNote } from "./components";

import { tl } from "@/lib/i18n";
type Filter = "overdue" | "today" | "due_soon" | "all";

export default function DebtsPage() {
  const { can, session } = useAuth();
  const [, navigate] = useLocation();
  const [s, set] = useUrlState({ q: "", filter: "overdue", days: "", sort: "days", branch: "", page: "1" });
  const q = useDebounced(s.q);
  const multiBranch = !session?.user.branchId;
  const { data: branches = [] } = useBranches();
  const query = { q, filter: s.filter === "all" ? "" : s.filter, minDays: s.days, sort: s.sort, branchId: s.branch, page: s.page, pageSize: 50 };
  const list = useApi(["debts", query], () => api.finance.debts(query), { placeholderData: keepPreviousData });
  const [paying, setPaying] = useState<string | null>(null);

  const columns: Column<DebtRow>[] = [
    { key: "n", header: tl("O'quvchi"), cell: (r) => <span><Link href={`/students/${r.studentId}?tab=money`} className="font-semibold hover:text-primary hover:underline">{r.studentName}</Link>
      <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="num flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><Phone className="h-3 w-3" aria-hidden />{r.phone}{multiBranch && ` · ${r.branchName}`}</a></span>, sortValue: (r) => r.studentName },
    { key: "c", header: tl("Kurs"), cell: (r) => <span className="text-[13px]">{r.courses || r.groups || "—"}</span> },
    { key: "d", header: tl("Qarz summasi"), align: "right", cell: (r) => <span className="flex flex-col items-end"><Money value={r.debt || r.nextDueAmount} tone={r.overdue ? "debt" : undefined} />{r.overdue > 0 && r.overdue !== r.debt && <span className="num text-xs text-destructive">{tl("{0} kechikkan", fmt.amount(r.overdue))}</span>}</span>, sortValue: (r) => r.debt },
    { key: "m", header: tl("To'lov muddati"), cell: (r) => <span className="num text-[13px]">{r.oldestDueDate ? fmt.date(r.oldestDueDate) : "—"}</span>, sortValue: (r) => r.oldestDueDate ?? "" },
    { key: "k", header: tl("Kechikish"), cell: (r) => <span className="flex flex-col items-start gap-1"><span className={cn("text-[13px] font-semibold", r.overdueDays ? "text-destructive" : r.dueToday ? "text-warning" : "text-muted-foreground")}>{accountDueText(r, r.oldestDueDate)}</span>{r.overdue > 0 && <span className="text-xs text-muted-foreground">{graceNote(r.overdueDueDate, r.graceDays)}</span>}<DebtBadge r={r} /></span>, sortValue: (r) => r.overdueDays },
    { key: "l", header: tl("Oxirgi to'lov"), cell: (r) => r.lastPaymentDate ? <span className="num text-[13px]">{fmt.date(r.lastPaymentDate)}<span className="block text-xs text-muted-foreground">{fmt.money(r.lastPaymentAmount)}</span></span> : <span className="text-[13px] text-muted-foreground">{tl("To'lamagan")}</span>, sortValue: (r) => r.lastPaymentDate ?? "" },
    { key: "x", header: tl("Amal"), align: "right", cell: (r) => <span className="flex justify-end gap-1">{can("payments.write") && <Button size="sm" onClick={() => setPaying(r.studentId)}>{tl("To'lov")}</Button>}<Button asChild size="sm" variant="ghost"><Link href={`/students/${r.studentId}?tab=money`}>{tl("Profil")}</Link></Button></span> },
  ];
  const exportRows = async () => {
    const all = await api.finance.debts({ ...query, page: 1, pageSize: 500 });
    downloadWorksheet([[tl("O'quvchi ID"), tl("O'quvchi"), tl("Filial"), tl("Telefon"), tl("Vasiy telefoni"), tl("Kurs"), tl("Qarz"), tl("Muddati o'tgan"), tl("To'lov muddati"), tl("Kechikish (kun)"), tl("Qarz boshlangan"), tl("Oxirgi to'lov"), tl("Oxirgi to'lov summasi")],
      ...all.items.map((r) => [r.studentCode, r.studentName, r.branchName, r.phone, r.guardianPhone, r.courses, r.debt, r.overdue, r.oldestDueDate ? fmt.date(r.oldestDueDate) : "", r.overdueDays, r.debtStartDate ? fmt.date(r.debtStartDate) : "", r.lastPaymentDate ? fmt.date(r.lastPaymentDate) : "", r.lastPaymentAmount])], "qarzdorlar.xlsx");
  };

  return (
    <Page>
      <PageHeader title={tl("Qarzdorlar")} subtitle={tl("Qarz va kechikish avtomatik hisoblanadi — kursga yozilish, to'lovlar va chegirmalardan.")} actions={<Button variant="outline" onClick={exportRows}><Download />{tl("Excel")}</Button>} />
      <div className="grid grid-cols-3 gap-3">
        <Stat label={tl("Jami qarz (ro'yxatda)")} tone="danger">{list.data ? fmt.money(list.data.totalDebt) : "…"}</Stat>
        <Stat label={tl("Muddati o'tgan")} tone="danger">{list.data ? fmt.money(list.data.totalOverdue) : "…"}</Stat>
        <Stat label={tl("O'quvchilar")}>{list.data?.total ?? "…"}</Stat>
      </div>
      <Toolbar>
        <Segmented<Filter> label={tl("Qaysilar")} value={s.filter as Filter} onChange={(v) => set({ filter: v, page: "1" })} options={[{ value: "overdue", label: tl("Muddati o'tgan") }, { value: "today", label: tl("Bugun to'lanadi") }, { value: "due_soon", label: tl("Muddati yaqin") }, { value: "all", label: tl("Barcha qarzdorlar") }]} />
        <SearchInput value={s.q} onChange={(v) => set({ q: v, page: "1" })} placeholder={tl("Ism, telefon, ID yoki guruh")} />
        {s.filter !== "today" && s.filter !== "due_soon" && <FilterSelect label={tl("Kechikish")} value={s.days} onChange={(v) => set({ days: v, page: "1" })} allLabel={tl("Har qanday kechikish")} options={[{ value: "7", label: tl("7 kundan ko'p") }, { value: "30", label: tl("30 kundan ko'p") }, { value: "60", label: tl("60 kundan ko'p") }]} />}
        {multiBranch && <FilterSelect label={tl("Filial")} value={s.branch} onChange={(v) => set({ branch: v, page: "1" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterSelect label={tl("Tartib")} value={s.sort} onChange={(v) => set({ sort: v || "days" })} options={[{ value: "days", label: tl("Eng uzoq kechikkan") }, { value: "amount", label: tl("Eng katta qarz") }, { value: "name", label: tl("Ism bo'yicha") }]} />
      </Toolbar>
      <Panel>
        <DataTable caption={tl("Qarzdorlar")} columns={columns} rows={list.data?.items} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()} rowKey={(r) => r.studentId} onRowClick={(r) => navigate(`/students/${r.studentId}?tab=money`)} rowLabel={(r) => r.studentName}
          server={list.data ? { total: list.data.total, page: list.data.page, pageSize: list.data.pageSize, onPage: (p) => set({ page: String(p) }) } : undefined} />
      </Panel>
      {can("payments.write") && <PaymentDialog open={!!paying} studentId={paying} onClose={() => setPaying(null)} />}
    </Page>
  );
}
