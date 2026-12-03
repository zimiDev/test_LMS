/**
 * Shared building blocks used by every LMS screen (the code side of the
 * "Kingdom Education" design system). Keep page code to data + layout.
 */
import { cloneElement, isValidElement, memo, useEffect, useId, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Link, useLocation, useSearch, Redirect } from "wouter";
import {
  AlertCircle, AlertTriangle, BookOpen, Building2, CalendarDays, CheckSquare, ChevronLeft, ChevronRight, ClipboardList, DoorOpen, FileSpreadsheet, FileText, GraduationCap,
  Home, Inbox, Layers, Loader2, RotateCw, ScrollText, Search, Settings, ShieldCheck, Star, UserPlus, Users, BarChart3, Wallet, X,
} from "lucide-react";
import type { ApiError } from "@/api/client";
import type { AccountStatus, AttendanceMark, EnrollmentStatus, LessonStatus, ObligationStatus, Person, ReportStatus } from "@/api/contracts";
import type { NavIcon } from "@/app/permissions";
import { tashkentTodayIso } from "@/domain/billing";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { uzDate, uzMoney, uzMonth, uzNumber } from "@/lib/format";

import { tl, tmap } from "@/lib/i18n";
// ---- formatting ------------------------------------------------------------------------
const parse = (iso: string) => (iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso));
export const fmt = {
  /** 02.12.2026 */
  date: (iso: string | null | undefined) => uzDate.numeric(iso),
  /** 02.12.2026, 14:05 */
  dateTime: (iso: string) => uzDate.dateTime(iso),
  /** 2-dekabr */
  dayMonth: (iso: string) => uzDate.dayMonth(iso),
  /** chorshanba */
  weekday: (iso: string) => uzDate.weekday(iso),
  /** 2-dekabr, chorshanba */
  dayLong: (iso: string) => uzDate.dayLong(iso),
  /** Chorshanba, 2-dekabr — at the start of a line */
  weekdayFirst: (iso: string) => uzDate.weekdayFirst(iso),
  /** bugun / ertaga / kecha / 2-dekabr */
  relative: (iso: string) => uzDate.relative(iso),
  pct: (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v}%`),
  grade: (v: number | null | undefined) => (v === null || v === undefined ? "—" : String(v).replace(".", ",")),
  name: (p: Pick<Person, "firstName" | "lastName">) => `${p.lastName} ${p.firstName}`.trim(),
  fullName: (p: Person) => `${p.lastName} ${p.firstName} ${p.middleName}`.trim(),
  initials: (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(),
  number: (v: number) => uzNumber(v),
  /** 1 250 000 so'm */
  money: (v: number | null | undefined) => uzMoney(v),
  /** 1 250 000 */
  amount: (v: number | null | undefined) => uzMoney(v, false),
  /** Noyabr 2026 */
  month: (ym: string) => uzMonth(ym),
};
export const WEEKDAYS = tmap(["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"]);
/** Today on the Tashkent calendar (see domain/billing.ts). */
export const todayIso = () => tashkentTodayIso();
export const shiftIso = (iso: string, days: number) => { const d = parse(iso); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---- icons -------------------------------------------------------------------------------
const ICONS: Record<NavIcon, typeof Home> = {
  home: Home, calendar: CalendarDays, check: CheckSquare, users: Users, "user-plus": UserPlus, layers: Layers, book: BookOpen, teacher: GraduationCap,
  door: DoorOpen, chart: BarChart3, settings: Settings, shield: ShieldCheck, building: Building2, log: ScrollText, file: FileText, star: Star, clipboard: ClipboardList,
  wallet: Wallet, alert: AlertCircle, sheet: FileSpreadsheet,
};
export function NavGlyph({ name, className }: { name: NavIcon; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={cn("h-4 w-4 shrink-0", className)} aria-hidden />;
}

// ---- URL state (filters survive reloads and back/forward) ------------------------------------
export function useUrlState<T extends Record<string, string>>(defaults: T): [T, (patch: Partial<T>) => void] {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const values = useMemo(() => {
    const params = new URLSearchParams(search);
    return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v])) as T;
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (patch: Partial<T>) => {
    const params = new URLSearchParams(search);
    Object.entries(patch).forEach(([k, v]) => { if (v === undefined || v === "" || v === defaults[k]) params.delete(k); else params.set(k, v as string); });
    const qs = params.toString();
    navigate(`${location}${qs ? `?${qs}` : ""}`, { replace: true });
  };
  return [values, update];
}

export function useDebounced<T>(value: T, ms = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const t = setTimeout(() => setDebounced(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return debounced;
}

// ---- layout -------------------------------------------------------------------------------
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 pb-12 pt-5 md:px-8 md:pt-6", className)}>{children}</div>;
}
export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" />{back.label}</Link>}
        <h1 className="text-[22px] leading-8 md:text-[26px]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div role="search" className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>;
}
export function Panel({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card", className)}>
      {(title || actions) && <div className="flex items-center justify-between gap-3 border-b px-4 py-3"><h2 className="text-[15px] font-bold">{title}</h2>{actions}</div>}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

// ---- inputs -------------------------------------------------------------------------------
export function SearchInput({ value, onChange, placeholder = tl("Qidirish"), className, label }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string }) {
  return (
    <label className={cn("relative flex w-full items-center sm:w-72", className)}>
      <span className="sr-only">{label ?? placeholder}</span>
      <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9 pl-9 pr-8" />
      {value && <button type="button" onClick={() => onChange("")} className="absolute right-2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={tl("Tozalash")}><X className="h-3.5 w-3.5" /></button>}
    </label>
  );
}
export type Option = { value: string; label: string };
export function FilterSelect({ value, onChange, options, allLabel, label, className }: { value: string; onChange: (v: string) => void; options: Option[]; allLabel?: string; label: string; className?: string }) {
  return (
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger aria-label={label} className={cn("h-9 w-auto min-w-[150px] gap-2", className)}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        {allLabel && <SelectItem value="all">{allLabel}</SelectItem>}
        {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
export function Field({ label, hint, error, children, required, className, htmlFor, group }: { label: string; hint?: string; error?: string | null; children: ReactNode; required?: boolean; className?: string; htmlFor?: string; /** Label a group of buttons/chips instead of one input. */ group?: boolean }) {
  // Associate the label (and hint/error) with the control even when the caller passes no id.
  const autoId = useId();
  if (group) {
    const labelId = `g${autoId}`;
    return (
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)} role="group" aria-labelledby={labelId}>
        <span id={labelId} className="text-[13px] font-semibold">{label}{required && <span className="text-destructive"> *</span>}</span>
        {children}
        {error ? <span className="text-xs font-semibold text-destructive" role="alert">{error}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
    );
  }
  const child = isValidElement(children) ? (children as ReactElement<{ id?: string; "aria-describedby"?: string }>) : null;
  const controlId = htmlFor ?? child?.props.id ?? `f${autoId}`;
  const msgId = `${controlId}-msg`;
  const control = child && !htmlFor ? cloneElement(child, { id: controlId, "aria-describedby": error || hint ? msgId : undefined }) : children;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={controlId} className="text-[13px] font-semibold">{label}{required && <span className="text-destructive"> *</span>}</Label>
      {control}
      {error ? <span id={msgId} className="text-xs font-semibold text-destructive" role="alert">{error}</span> : hint ? <span id={msgId} className="text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  );
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-md bg-muted p-[3px]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn("h-[30px] shrink-0 whitespace-nowrap rounded-[6px] px-3 text-[13px] font-semibold text-muted-foreground transition-colors pointer-coarse:h-10", value === o.value && "bg-card text-primary shadow-sm")}>{o.label}</button>
      ))}
    </div>
  );
}

// ---- data display ------------------------------------------------------------------------------
export function Kpi({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: "danger" | "warning" | "success" }) {
  const body = (
    <>
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className={cn("num text-[26px] font-bold leading-8 tracking-tight", tone === "danger" && "text-destructive", tone === "warning" && "text-warning", tone === "success" && "text-success")}>{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </>
  );
  const cls = "flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-4 py-3";
  return href ? <Link href={href} className={cn(cls, "outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link> : <div className={cls}>{body}</div>;
}
export function KpiRow({ children }: { children: ReactNode }) {
  return <section aria-label={tl("Ko'rsatkichlar")} className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">{children}</section>;
}
export function Meter({ value, max = 100, tone, label }: { value: number | null; max?: number; tone?: "warning"; label?: string }) {
  const width = value === null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return <span className="inline-flex items-center gap-2"><span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" role="presentation"><span className={cn("block h-full rounded-full bg-primary", tone === "warning" && "bg-warning")} style={{ width: `${width}%` }} /></span>{label !== undefined && <span className="num text-[13px]">{label}</span>}</span>;
}
export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return <span aria-hidden className={cn("inline-grid shrink-0 place-items-center rounded-full bg-accent font-bold text-accent-foreground", size === "lg" ? "h-12 w-12 text-base" : "h-8 w-8 text-xs")}>{fmt.initials(name)}</span>;
}

const ENROLLMENT: Record<EnrollmentStatus, [string, BadgeProps["variant"]]> = tmap({ active: ["Faol", "success"], frozen: ["Muzlatilgan", "warning"], terminated: ["To'xtatilgan", "secondary"], completed: ["Tugatgan", "default"] }, ["0"]);
const LESSON: Record<LessonStatus, [string, BadgeProps["variant"]]> = tmap({ scheduled: ["Rejada", "secondary"], done: ["O'tildi", "success"], cancelled: ["Bekor qilindi", "destructive"] }, ["0"]);
export const MARK: Record<AttendanceMark, [string, BadgeProps["variant"]]> = tmap({ present: ["Keldi", "success"], late: ["Kechikdi", "warning"], absent: ["Kelmadi", "destructive"], excused: ["Sababli", "secondary"] }, ["0"]);
export function StatusBadge({ kind, value }: { kind: "enrollment"; value: EnrollmentStatus } | { kind: "lesson"; value: LessonStatus } | { kind: "mark"; value: AttendanceMark }) {
  const [label, variant] = kind === "enrollment" ? ENROLLMENT[value] : kind === "lesson" ? LESSON[value] : MARK[value];
  return <Badge variant={variant}>{label}</Badge>;
}
const ACCOUNT: Record<AccountStatus, [string, BadgeProps["variant"]]> = tmap({ clear: ["To'langan", "success"], due_soon: ["To'lov kutilmoqda", "warning"], overdue: ["Qarzdor", "destructive"], advance: ["Avans", "gold"] }, ["0"]);
const OBLIGATION: Record<ObligationStatus, [string, BadgeProps["variant"]]> = tmap({ paid: ["To'langan", "success"], partial: ["Qisman", "warning"], pending: ["Kutilmoqda", "secondary"], overdue: ["Muddati o'tgan", "destructive"], frozen: ["Muzlatilgan", "secondary"], upcoming: ["Kelgusi oy", "outline"] }, ["0"]);
const REPORT: Record<ReportStatus, [string, BadgeProps["variant"]]> = tmap({ live: ["Tayyorlanmagan", "outline"], draft: ["Qoralama", "warning"], approved: ["Tasdiqlangan", "success"], archived: ["Arxivda", "secondary"], superseded: ["Eskirgan versiya", "outline"] }, ["0"]);
/** Document status of a monthly report: one word (screen badge, Excel banner) and what it means. Reconciliation checks are separate. */
export const reportStatusLabel = (s: ReportStatus) => REPORT[s][0];
const REPORT_MEANING: Record<ReportStatus, string> = tmap({
  live: "Hisobot tayyorlanmagan — raqamlar joriy yozuvlardan hisoblangan va o'zgarishi mumkin.",
  draft: "Tasdiqlanmagan qoralama — raqamlar hali o'zgarishi mumkin.",
  approved: "Tasdiqlangan — oy yopilgan, raqamlar o'zgarmaydi.",
  archived: "Arxivdagi tasdiqlangan versiya.",
  superseded: "Bu versiya yangi tuzatish versiyasi bilan almashtirilgan.",
});
export const reportStatusMeaning = (s: ReportStatus) => REPORT_MEANING[s];
export const ACCOUNT_LABEL = Object.fromEntries(Object.entries(ACCOUNT).map(([k, [l]]) => [k, l])) as Record<AccountStatus, string>;
export function MoneyBadge({ kind, value }: { kind: "account"; value: AccountStatus } | { kind: "obligation"; value: ObligationStatus } | { kind: "report"; value: ReportStatus }) {
  const [label, variant] = kind === "account" ? ACCOUNT[value] : kind === "obligation" ? OBLIGATION[value] : REPORT[value];
  return <Badge variant={variant} className="whitespace-nowrap">{label}</Badge>;
}
/** Right-aligned money cell; debts in red. */
export function Money({ value, tone, className }: { value: number | null | undefined; tone?: "debt" | "credit" | "muted"; className?: string }) {
  return <span className={cn("num whitespace-nowrap", tone === "debt" && (value ?? 0) > 0 && "font-semibold text-destructive", tone === "credit" && (value ?? 0) > 0 && "text-success", tone === "muted" && "text-muted-foreground", className)}>{uzMoney(value)}</span>;
}
/** Integer so'm input that shows thousands separators while typing. */
/** Integer so'm. A leading minus is kept (value < 0) so forms can refuse it — "-1" never silently becomes 1. */
export function MoneyInput({ value, onChange, id, invalid, placeholder = "0", autoFocus, "aria-describedby": describedBy, "aria-label": ariaLabel, className }: { value: number | null; onChange: (v: number | null) => void; id?: string; invalid?: boolean; placeholder?: string; autoFocus?: boolean; "aria-describedby"?: string; "aria-label"?: string; className?: string }) {
  return (
    <span className={cn("relative flex items-center", className)}>
      <Input id={id} inputMode="numeric" autoComplete="off" autoFocus={autoFocus} aria-describedby={describedBy} aria-invalid={invalid || undefined} placeholder={placeholder} className="num pr-14 text-right"
        aria-label={ariaLabel} value={value === null ? "" : value < 0 ? `-${uzNumber(-value)}` : uzNumber(value)} onChange={(e) => { const raw = e.target.value; const neg = /^\s*[-−]/.test(raw); const digits = raw.replace(/\D/g, "").slice(0, 10); onChange(digits ? (neg ? -Number(digits) : Number(digits)) : neg ? -0 || null : null); }} />
      <span className="pointer-events-none absolute right-3 text-[13px] text-muted-foreground">{tl("so'm")}</span>
    </span>
  );
}
export function RateBadge({ value, warnBelow = 80 }: { value: number | null; warnBelow?: number }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return <Badge variant={value < warnBelow ? "warning" : "success"} className="num">{value}%</Badge>;
}

// ---- states -------------------------------------------------------------------------------------
export function EmptyState({ title, text, action, icon: Icon = Inbox }: { title: string; text?: string; action?: ReactNode; icon?: typeof Inbox }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-muted-foreground">
      <Icon className="h-5 w-5" aria-hidden />
      <p className="text-[15px] font-bold text-foreground">{title}</p>
      {text && <p className="max-w-md text-[13px]">{text}</p>}
      {action}
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: ApiError | Error | null; onRetry?: () => void }) {
  // A record outside the caller's role or branch (e.g. opened by URL): go to the role's landing page, no access-denied screen.
  if (error && (error as ApiError).status === 403) return <Redirect to="/" replace />;
  return (
    <div role="alert" className="m-4 flex flex-wrap items-center gap-3 rounded-md bg-danger-soft px-4 py-3 text-[13px] text-destructive">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1"><b>{tl("Ma'lumot yuklanmadi.")}</b> {error?.message}</span>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RotateCw />{tl("Qayta urinish")}</Button>}
    </div>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block h-3 animate-pulse rounded-sm bg-muted", className)} />;
}
export function PageLoading() {
  return <div className="flex flex-1 items-center justify-center p-10 text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />{tl("Yuklanmoqda")}</div>;
}

// ---- table --------------------------------------------------------------------------------------
export type Column<T> = { key: string; header: ReactNode; cell: (row: T) => ReactNode; className?: string; align?: "right"; sortValue?: (row: T) => string | number | null };
type TableProps<T> = {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: ApiError | null;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  /** Accessible name of a clickable row (what Enter opens). */
  rowLabel?: (row: T) => string;
  selectedKey?: string | null;
  empty?: ReactNode;
  pageSize?: number;
  /** Server paging: pass total + page + onPage. Without it the table pages on the client. */
  server?: { total: number; page: number; pageSize: number; onPage: (page: number) => void };
  caption: string;
  /**
   * Phones (< 640 px): one card per row instead of the wide table, so the key facts and the main
   * action fit without sideways scrolling. Same click rule as table rows: the card opens, inner
   * buttons/links keep their own action.
   */
  mobile?: (row: T) => ReactNode;
};
/** Ignore clicks that started on an inner control (the row/card itself opens the record). */
const fromControl = (e: { target: EventTarget }) => !!(e.target as HTMLElement).closest("a,button,input,select,label");
function DataTableInner<T>({ columns, rows, rowKey, loading, error, onRetry, onRowClick, rowLabel, selectedKey, empty, pageSize = 50, server, caption, mobile }: TableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [rows?.length]);
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? [];
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    return [...rows].sort((a, b) => { const x = col.sortValue!(a) ?? ""; const y = col.sortValue!(b) ?? ""; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, sort, columns]);
  const total = server ? server.total : sorted.length;
  const size = server ? server.pageSize : pageSize;
  const current = server ? server.page : page;
  const visible = server ? sorted : sorted.slice((page - 1) * size, page * size);
  const pages = Math.max(1, Math.ceil(total / size));
  const goto = (p: number) => (server ? server.onPage(p) : setPage(p));

  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  return (
    <div>
      {mobile && (
        <ul className="divide-y sm:hidden" aria-label={caption}>
          {loading && !rows ? Array.from({ length: 6 }, (_, i) => <li key={i} className="px-4 py-3"><Skeleton className="w-3/4" /></li>)
            : visible.map((row) => (
              <li key={rowKey(row)} tabIndex={onRowClick ? 0 : undefined} aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                onClick={onRowClick ? (e) => { if (!fromControl(e)) onRowClick(row); } : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return; e.preventDefault(); onRowClick(row); } : undefined}
                className={cn("px-4 py-3", onRowClick && "cursor-pointer active:bg-muted focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}>
                {mobile(row)}
              </li>
            ))}
        </ul>
      )}
      <div className={cn("overflow-x-auto", mobile && "hidden sm:block")}>
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("sticky top-0 whitespace-nowrap border-b bg-muted px-3 py-2 text-left text-xs font-semibold text-muted-foreground", c.align === "right" && "text-right", c.className)}
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  {c.sortValue ? <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: 1 }))}>{c.header}{sort?.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</button> : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && !rows ? Array.from({ length: 6 }, (_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className="border-b px-3 py-3"><Skeleton className="w-3/4" /></td>)}</tr>
            )) : visible.map((row) => {
              const key = rowKey(row);
              return (
                <tr key={key} aria-selected={selectedKey === key || undefined}
                  // Clickable rows: whole row opens, inner links/buttons keep their own action; Enter/Space from the keyboard.
                  onClick={onRowClick ? (e) => { if (fromControl(e)) return; onRowClick(row); } : undefined}
                  onKeyDown={onRowClick ? (e) => { if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return; e.preventDefault(); onRowClick(row); } : undefined}
                  tabIndex={onRowClick ? 0 : undefined} aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                  className={cn("border-b last:border-b-0 hover:bg-muted/60", onRowClick && "cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", selectedKey === key && "bg-accent hover:bg-accent")}>
                  {columns.map((c) => <td key={c.key} className={cn("px-3 py-2.5 align-middle", c.align === "right" && "text-right", c.className)}>{c.cell(row)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!loading && rows && rows.length === 0 && (empty ?? <EmptyState title={tl("Hech narsa topilmadi")} text={tl("Qidiruv yoki filtrlarni o'zgartirib ko'ring.")} />)}
      {total > size && (
        <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-[13px] text-muted-foreground">
          <span className="num">{(current - 1) * size + 1}–{Math.min(current * size, total)} / {total}</span>
          <span className="flex gap-1">
            <Button size="icon" variant="outline" className="h-8 w-8" disabled={current <= 1} onClick={() => goto(current - 1)} aria-label={tl("Oldingi sahifa")}><ChevronLeft /></Button>
            <Button size="icon" variant="outline" className="h-8 w-8" disabled={current >= pages} onClick={() => goto(current + 1)} aria-label={tl("Keyingi sahifa")}><ChevronRight /></Button>
          </span>
        </div>
      )}
    </div>
  );
}
export const DataTable = memo(DataTableInner) as typeof DataTableInner;

/** Table cell that opens a record: a real button so it is keyboard reachable. */
export function RowLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} className="text-left font-semibold hover:text-primary hover:underline">{children}</button>;
}

// ---- overlays ------------------------------------------------------------------------------------
export function Drawer({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className={cn("flex w-full flex-col gap-0 p-0 sm:max-w-[520px]", wide && "sm:max-w-[640px]")}>
        <SheetHeader className="border-b px-6 py-4 text-left">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : <SheetDescription className="sr-only">{typeof title === "string" ? title : tl("Tafsilotlar")}</SheetDescription>}
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-6 py-3">{footer}</div>}
      </SheetContent>
    </Sheet>
  );
}
export function Modal({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children?: ReactNode; footer: ReactNode; wide?: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("flex max-h-[92vh] flex-col max-w-[560px]", wide && "max-w-[720px]")}>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}</DialogHeader>
        {children && <div className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-1">{children}</div>}
        <DialogFooter className="gap-2">{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
/** Confirmation with an optional required reason (cancel lesson, freeze, terminate). */
export function ConfirmDialog({ open, onClose, title, description, confirmLabel, onConfirm, pending, reason, destructive }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; confirmLabel: string; onConfirm: (reason: string) => void; pending?: boolean; reason?: { label: string; placeholder?: string }; destructive?: boolean;
}) {
  const [text, setText] = useState("");
  useEffect(() => { if (open) setText(""); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} description={description}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button variant={destructive ? "destructive" : "default"} disabled={pending || (!!reason && !text.trim())} onClick={() => onConfirm(text.trim())}>{pending && <Loader2 className="animate-spin" />}{confirmLabel}</Button></>}>
      {reason && <Field label={reason.label} required><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={reason.placeholder} rows={3} /></Field>}
    </Modal>
  );
}
export function Spinner() { return <Loader2 className="animate-spin" aria-hidden />; }
