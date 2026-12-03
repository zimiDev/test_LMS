/**
 * Hisobotlar — the single entry point for reports. First section: the monthly accounting report
 * (month, branch, totals, Excel workbook — AccountingSection). Then seven operational sections: students & enrollments, courses & groups, lessons, attendance,
 * payments, debts, expenses. A section shows only if the role may see it (attendance: director/manager;
 * money: director/administrator). The same period and branch filter drives the cards, the table and the Excel file.
 * Network roles see a per-branch breakdown and drill down by clicking a branch.
 */
import { useMemo } from "react";
import { Link } from "wouter";
import { Download, Info } from "lucide-react";
import type { ReportCard, ReportSectionKey, SectionReport, SheetColumn, SheetRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import type { Permission } from "@/app/permissions";
import { DataTable, EmptyState, ErrorState, FilterSelect, Page, PageHeader, Panel, Segmented, Skeleton, fmt, shiftIso, todayIso, useUrlState, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches } from "@/features/shared/refs";
import { AccountingSection, lastMonth } from "./AccountingSection";
import { cn } from "@/lib/utils";

import { tl, tlx, tmap } from "@/lib/i18n";
type SectionKey = ReportSectionKey | "accounting";
const SECTIONS: { key: SectionKey; label: string; needs: Permission[] }[] = tmap([
  { key: "accounting", label: "Oylik hisobot", needs: ["accounting.export"] },
  { key: "students", label: "O'quvchilar va yozilishlar", needs: [] },
  { key: "courses", label: "Kurslar va guruhlar", needs: [] },
  { key: "lessons", label: "Jadval va o'tilgan darslar", needs: [] },
  { key: "attendance", label: "Davomat", needs: ["attendance.read"] },
  { key: "payments", label: "To'lovlar", needs: ["finance.read"] },
  { key: "debts", label: "Qarzlar", needs: ["finance.read"] },
  { key: "expenses", label: "Xarajatlar", needs: ["finance.read"] },
], ["label"]);
type Preset = "month" | "last" | "30" | "custom";

function periodOf(preset: Preset, from: string, to: string) {
  const today = todayIso();
  if (preset === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (preset === "30") return { from: shiftIso(today, -29), to: today };
  if (preset === "last") { const end = shiftIso(`${today.slice(0, 8)}01`, -1); return { from: `${end.slice(0, 8)}01`, to: end }; }
  return { from: from || `${today.slice(0, 8)}01`, to: to || today };
}

const show = (v: string | number | null, type: SheetColumn["type"]) => {
  if (v === null || v === "") return "—";
  if (type === "money") return fmt.money(Number(v));
  if (type === "pct") return fmt.pct(Number(v));
  if (type === "date") return fmt.date(String(v));
  if (type === "datetime") return fmt.dateTime(String(v));
  return String(v);
};
const cardText = (c: ReportCard) => (c.value === null ? "—" : c.kind === "money" ? fmt.money(c.value) : c.kind === "pct" ? fmt.pct(c.value) : String(c.value));

function toColumns(cols: SheetColumn[]): Column<SheetRow>[] {
  return cols.map((c) => ({
    key: c.key, header: c.label, align: ["money", "int", "pct"].includes(c.type) ? "right" as const : undefined,
    sortValue: (r: SheetRow) => r[c.key] ?? "",
    cell: (r: SheetRow) => {
      const text = show(r[c.key], c.type);
      const id = c.link ? r[`${c.link}Id`] : null;
      if (id) return <Link href={c.link === "student" ? `/students/${id}` : `/groups/${id}`} className="font-semibold hover:text-primary hover:underline">{text}</Link>;
      return <span className={cn(["money", "int", "pct", "date"].includes(c.type) && "num")}>{text}</span>;
    },
  }));
}

export default function ReportsPage() {
  const { can, session } = useAuth();
  const network = can("reports.network");
  const sections = SECTIONS.filter((s) => s.needs.every((p) => can(p)));
  const [state, setState] = useUrlState({ section: "", period: "month", from: "", to: "", branch: "", month: "", detail: "" });
  const section = (sections.find((s) => s.key === state.section) ?? sections[0]).key;
  const { from, to } = periodOf(state.period as Preset, state.from, state.to);
  const { data: branches = [] } = useBranches();
  const branchId = network ? state.branch : session?.user.branchId ?? "";
  const monthly = section === "accounting";
  const r = useApi(["reports", "section", section, from, to, branchId], () => api.reports.section(section as ReportSectionKey, { from, to, branchId: branchId || undefined }), { enabled: from <= to && !monthly });
  const branchName = branches.find((b) => b.id === (r.data?.branchId ?? branchId))?.name;
  const scopeText = branchName ? tl("{0} filiali", branchName) : tl("Barcha filiallar");
  const label = sections.find((s) => s.key === section)!.label;

  const exportRows = async (rep: SectionReport) => {
    const { downloadWorksheet } = await import("@/lib/excel");
    const header = rep.columns.map((c) => c.label);
    const body = rep.rows.map((row) => rep.columns.map((c) => row[c.key] ?? null));
    await downloadWorksheet([header, ...body], `${section}-${from}-${to}.xlsx`, label, [
      [label], [tl("Davr: {0} – {1}", fmt.date(from), fmt.date(to))], [tl("Filial: {0}", scopeText)],
      ...rep.cards.map((c) => [c.label, c.value ?? "—"] as (string | number)[]), [],
    ]);
  };

  return (
    <Page>
      <PageHeader title={tl("Hisobotlar")} subtitle={monthly ? tl("Oylik buxgalteriya hisoboti") : `${fmt.date(from)} – ${fmt.date(to)} · ${scopeText}`}
        actions={!monthly && r.data && !r.data.missingSource && <Button variant="outline" onClick={() => exportRows(r.data!)} disabled={!r.data.rows.length}><Download />{tl("Excel")}</Button>} />
      {!(monthly && state.detail) && sections.length > 1 && <div className="sm:hidden">
        <FilterSelect label={tl("Hisobot bo'limi")} className="w-full" value={section} onChange={(v) => v && setState({ section: v, detail: "" })} options={sections.map((x) => ({ value: x.key, label: x.label }))} />
      </div>}
      {!(monthly && state.detail) && <nav aria-label={tl("Hisobot bo'limlari")} className="hidden flex-wrap gap-1.5 sm:flex">
        {sections.map((s) => (
          <button key={s.key} type="button" aria-current={s.key === section ? "page" : undefined} onClick={() => setState({ section: s.key, detail: "" })}
            className={cn("h-9 shrink-0 rounded-md border px-3 text-[13px] font-semibold hover:bg-muted pointer-coarse:h-10", s.key === section && "border-primary bg-primary text-primary-foreground hover:bg-primary")}>{s.label}</button>
        ))}
      </nav>}
      {monthly ? <AccountingSection month={state.month || lastMonth()} branch={state.branch} detail={state.detail} onChange={(p) => setState(p)} /> : <>
      <div role="search" className="flex flex-wrap items-end gap-2">
        <Segmented<Preset> label={tl("Davr")} value={state.period as Preset} onChange={(v) => setState({ period: v })}
          options={[{ value: "month", label: tl("Shu oy") }, { value: "last", label: tl("O'tgan oy") }, { value: "30", label: tl("30 kun") }, { value: "custom", label: tl("Tanlash") }]} />
        {state.period === "custom" && <>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">{tl("Dan")}<Input type="date" className="h-9 w-[150px]" value={from} max={to} onChange={(e) => setState({ from: e.target.value })} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">{tl("Gacha")}<Input type="date" className="h-9 w-[150px]" value={to} min={from} onChange={(e) => setState({ to: e.target.value })} /></label>
        </>}
        {network && <FilterSelect label={tl("Filial")} value={state.branch} onChange={(v) => setState({ branch: v })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
      </div>
      {from > to ? <p role="alert" className="text-[13px] text-destructive">{tl("Davr boshi oxiridan keyin bo'lmasin.")}</p>
        : r.error ? <ErrorState error={r.error} onRetry={() => r.refetch()} />
        : !r.data ? <div className="flex flex-col gap-3"><Skeleton className="h-20" /><Skeleton className="h-64" /></div>
        : <SectionView rep={r.data} label={label} onBranch={network && !state.branch ? (id) => setState({ branch: id }) : undefined} />}
      </>}
    </Page>
  );
}

function SectionView({ rep, label, onBranch }: { rep: SectionReport; label: string; onBranch?: (id: string) => void }) {
  const columns = useMemo(() => toColumns(rep.columns), [rep.columns]);
  const branchColumns = useMemo(() => (rep.branches ? toColumns(rep.branches.columns) : []), [rep.branches]);
  if (rep.missingSource) {
    return (
      <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4 text-[13px]"><Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <span><b className="block text-[15px]">{tlx("{0}: ma'lumot manbasi yo'q", label)}</b>{rep.missingSource}</span></div>
    );
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {rep.cards.map((c) => (
          <div key={c.key} className="rounded-lg border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className={cn("num mt-1 text-xl font-bold", c.tone === "danger" && "text-destructive", c.tone === "warning" && "text-warning", c.tone === "success" && "text-success")}>{cardText(c)}</p>
            {c.hint && <p className="text-xs text-muted-foreground">{c.hint}</p>}
          </div>
        ))}
      </div>
      {rep.branches && (
        <Panel title={tl("Filiallar bo'yicha")} actions={onBranch && <span className="text-xs text-muted-foreground">{tl("Filialni bosing — faqat shu filial")}</span>}>
          <DataTable caption={tl("Filiallar bo'yicha")} columns={branchColumns} rows={rep.branches.rows} rowKey={(r) => String(r.branchId)} onRowClick={onBranch ? (r) => onBranch(String(r.branchId)) : undefined} />
        </Panel>
      )}
      <Panel title={`${label} (${rep.rows.length})`}>
        <DataTable caption={label} columns={columns} rows={rep.rows} rowKey={(r) => String(r.id ?? JSON.stringify(r))} pageSize={50}
          empty={<EmptyState title={tl("Bu davrda ma'lumot yo'q")} text={tl("Davrni yoki filialni o'zgartirib ko'ring.")} />} />
      </Panel>
    </>
  );
}
