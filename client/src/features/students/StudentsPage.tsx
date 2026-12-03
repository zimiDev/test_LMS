import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Download, UserPlus, Wallet } from "lucide-react";
import { keepPreviousData } from "@tanstack/react-query";
import type { StudentRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { Avatar, DataTable, FilterSelect, Money, MoneyBadge, Page, PageHeader, Panel, RateBadge, SearchInput, Segmented, Toolbar, fmt, useDebounced, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { downloadWorksheet } from "@/lib/excel";
import { useBranches, useCourses, useGroups } from "@/features/shared/refs";
import { PaymentDialog } from "@/features/finance/components";
import { RegisterDrawer } from "./RegisterDrawer";

import { tl } from "@/lib/i18n";
type Filter = "all" | "new" | "debtors" | "risk" | "frozen";

export default function StudentsPage() {
  const { can, session } = useAuth();
  const money = can("finance.read");
  const attendance = can("attendance.read");
  const [, navigate] = useLocation();
  const [state, setState] = useUrlState({ q: "", group: "", course: "", filter: "all", page: "1", new: "", branch: "", sort: "name" });
  const q = useDebounced(state.q);
  const { data: groups = [] } = useGroups(state.branch ? { branchId: state.branch } : {});
  const { data: courses = [] } = useCourses();
  const multiBranch = !session?.user.branchId;
  const { data: branches = [] } = useBranches();
  const [paying, setPaying] = useState<string | null>(null);
  const sort = state.filter === "new" ? "registered" : state.filter === "debtors" ? "debt" : state.sort;
  const query = { q, groupId: state.group, courseId: state.course, filter: state.filter === "all" ? "" : state.filter, page: state.page, pageSize: 25, branchId: state.branch, sort };
  const list = useApi(["students", query], () => api.students.list(query), { placeholderData: keepPreviousData });

  const columns: Column<StudentRow>[] = [
    { key: "name", header: tl("O'quvchi"), cell: (s) => <span className="flex items-center gap-2.5"><Avatar name={fmt.name(s)} /><span><Link href={`/students/${s.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-primary hover:underline">{fmt.name(s)}</Link><span className="block text-xs text-muted-foreground">{s.code}{multiBranch && ` · ${branches.find((b) => b.id === s.branchId)?.name ?? ""}`}</span></span></span> },
    { key: "phone", header: tl("Telefon"), cell: (s) => <span className="num text-muted-foreground">{s.phone}</span> },
    { key: "groups", header: tl("Guruhlar"), cell: (s) => s.groupNames.join(", ") || <span className="text-muted-foreground">{tl("Guruhsiz")}</span> },
    ...(attendance ? [{ key: "att", header: tl("Davomat"), cell: (s: StudentRow) => <RateBadge value={s.attendanceRate} /> }] : []),
    ...(money ? [
      { key: "pay", header: tl("To'lov holati"), cell: (s: StudentRow) => s.account ? <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/students/${s.id}?tab=money`); }} className="flex flex-col items-start gap-0.5 text-left"><MoneyBadge kind="account" value={s.account.status} />{s.account.debt > 0 && <Money value={s.account.debt} tone="debt" className="text-xs" />}</button> : null },
      { key: "act", header: <span className="sr-only">{tl("Amal")}</span>, align: "right" as const, cell: (s: StudentRow) => can("payments.write") ? <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); setPaying(s.id); }}><Wallet />{tl("To'lov")}</Button> : null },
    ] : [
      { key: "reg", header: tl("Ro'yxatdan o'tgan"), cell: (s: StudentRow) => <span className="num text-muted-foreground">{fmt.date(s.registeredAt)}</span> },
    ]),
  ];

  const exportRows = async () => {
    const all = await api.students.list({ ...query, page: 1, pageSize: 500 });
    downloadWorksheet([["ID", tl("Familiya"), tl("Ism"), tl("Telefon"), tl("Guruhlar"), ...(attendance ? [tl("Davomat %")] : []), ...(money ? [tl("Qarz"), tl("Muddati o'tgan"), tl("Avans")] : [])],
      ...all.items.map((s) => [s.code, s.lastName, s.firstName, s.phone, s.groupNames.join(", "), ...(attendance ? [s.attendanceRate] : []), ...(money && s.account ? [s.account.debt, s.account.overdue, s.account.credit] : [])])], "oquvchilar.xlsx");
  };
  const filters: { value: Filter; label: string }[] = [{ value: "all", label: tl("Hammasi") }, { value: "new", label: tl("Yangi") }, ...(money ? [{ value: "debtors" as Filter, label: tl("Qarzdorlar") }] : []), ...(attendance ? [{ value: "risk" as Filter, label: tl("Davomati past") }] : []), { value: "frozen", label: tl("Muzlatilgan") }];

  return (
    <Page>
      <PageHeader title={tl("O'quvchilar")} subtitle={list.data ? tl("{0} ta topildi", list.data.total) : tl("Yuklanmoqda")}
        actions={<><Button variant="outline" onClick={exportRows}><Download />{tl("Excel")}</Button>{can("students.write") && <Button onClick={() => setState({ new: "1" })}><UserPlus />{tl("Yangi o'quvchi")}</Button>}</>} />
      <Toolbar>
        <SearchInput value={state.q} onChange={(v) => setState({ q: v, page: "1" })} placeholder={tl("Ism, telefon yoki ID")} />
        {multiBranch && <FilterSelect label={tl("Filial")} value={state.branch} onChange={(v) => setState({ branch: v, group: "", page: "1" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterSelect label={tl("Kurs")} value={state.course} onChange={(v) => setState({ course: v, page: "1" })} allLabel={tl("Barcha kurslar")} options={courses.map((c) => ({ value: c.id, label: c.name }))} />
        <FilterSelect label={tl("Guruh")} value={state.group} onChange={(v) => setState({ group: v, page: "1" })} allLabel={tl("Barcha guruhlar")} options={groups.map((g) => ({ value: g.id, label: g.name }))} />
        <Segmented<Filter> label={tl("Holat")} value={state.filter as Filter} onChange={(v) => setState({ filter: v, page: "1" })} options={filters} />
        {state.filter === "all" && <FilterSelect label={tl("Tartib")} value={state.sort} onChange={(v) => setState({ sort: v || "name" })} options={[{ value: "name", label: tl("Ism bo'yicha") }, { value: "registered", label: tl("Yangi qo'shilganlar") }, ...(attendance ? [{ value: "attendance", label: tl("Davomati past") }] : []), ...(money ? [{ value: "debt", label: tl("Qarzi katta") }] : [])]} />}
      </Toolbar>
      <Panel>
        <DataTable caption={tl("O'quvchilar ro'yxati")} columns={columns} rows={list.data?.items} loading={list.isLoading} error={list.error} onRetry={() => list.refetch()}
          rowKey={(s) => s.id} onRowClick={(s) => navigate(`/students/${s.id}`)}
          server={list.data ? { total: list.data.total, page: list.data.page, pageSize: list.data.pageSize, onPage: (p) => setState({ page: String(p) }) } : undefined} />
      </Panel>
      {can("students.write") && <RegisterDrawer open={state.new === "1"} onClose={() => setState({ new: "" })} onOpenStudent={(id) => navigate(`/students/${id}`)} />}
      {can("payments.write") && <PaymentDialog open={!!paying} studentId={paying} onClose={() => setPaying(null)} />}
    </Page>
  );
}
