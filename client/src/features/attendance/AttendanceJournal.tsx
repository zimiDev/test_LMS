/**
 * Davomat jurnali — the manager's (and director's) read-only attendance review.
 *  - Defaults to today and all branches; date or date range (up to 62 days, e.g. a whole month), branch and group filters.
 *  - One compact row per lesson: time, group, branch, Kiritilgan / Kiritilmagan / Hali boshlanmagan, absences.
 *  - A row opens the lesson roster (read-only for anyone without attendance.write); the group name opens the
 *    group's attendance history (/groups/:id?tab=journal).
 * Filters live in the URL. Data: GET /attendance/journal (attendance.read).
 */
import { Link, useLocation } from "wouter";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import type { AttendanceJournalRow, JournalStatus } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { EmptyState, ErrorState, FilterSelect, Kpi, KpiRow, Page, PageHeader, Panel, Skeleton, Toolbar, fmt, shiftIso, todayIso, useUrlState } from "@/components/kit";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBranches, useGroups } from "@/features/shared/refs";
import { tl, tlx, tmap } from "@/lib/i18n";

const STATUS: Record<JournalStatus, [string, BadgeProps["variant"]]> = tmap({
  taken: ["Kiritilgan", "success"],
  missing: ["Kiritilmagan", "warning"],
  not_started: ["Hali boshlanmagan", "secondary"],
} as const, ["taken", "missing", "not_started"]);

const monthStartIso = (iso: string) => `${iso.slice(0, 8)}01`;

export default function AttendanceJournal() {
  const { session } = useAuth();
  const [, navigate] = useLocation();
  const today = todayIso();
  const [s, set] = useUrlState({ from: today, to: "", branch: "", group: "" });
  const to = s.to && s.to >= s.from ? s.to : s.from;
  const multiBranch = !session?.user.branchId;
  const { data: branches = [] } = useBranches();
  const groups = useGroups(s.branch ? { branchId: s.branch } : {});
  const query = { from: s.from, to, branchId: s.branch, groupId: s.group };
  const journal = useApi(["attendance", "journal", query], () => api.attendance.journal(query), { placeholderData: keepPreviousData });
  const rows = journal.data?.rows;
  const t = journal.data?.totals;
  const range = to !== s.from;
  const byDate = new Map<string, AttendanceJournalRow[]>();
  (rows ?? []).forEach((r) => byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]));

  return (
    <Page>
      <PageHeader title={tl("Davomat")} subtitle={tl("Darslar bo'yicha davomat: kiritilganmi, nechta o'quvchi kelmadi. Faqat ko'rish uchun.")} />
      <Toolbar className="items-end">
        <div className="flex flex-col gap-1">
          <Label htmlFor="j-from" className="text-xs text-muted-foreground">{range ? tl("Davr boshi") : tl("Sana")}</Label>
          <Input id="j-from" type="date" className="h-9 w-[150px]" value={s.from} max={today} onChange={(e) => e.target.value && set({ from: e.target.value, to: s.to && s.to < e.target.value ? "" : s.to })} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="j-to" className="text-xs text-muted-foreground">{tl("Davr oxiri (ixtiyoriy)")}</Label>
          <Input id="j-to" type="date" className="h-9 w-[150px]" value={s.to} min={s.from} onChange={(e) => set({ to: e.target.value })} />
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant={s.from === today && !range ? "secondary" : "outline"} onClick={() => set({ from: today, to: "" })}>{tl("Bugun")}</Button>
          <Button size="sm" variant="outline" onClick={() => set({ from: shiftIso(s.from, -1), to: "" })}>{tl("Kecha")}</Button>
          <Button size="sm" variant={range && s.from === monthStartIso(today) ? "secondary" : "outline"} onClick={() => set({ from: monthStartIso(today), to: today })}>{tl("Shu oy")}</Button>
        </div>
        {multiBranch && <FilterSelect label={tl("Filial")} value={s.branch} onChange={(v) => set({ branch: v, group: "" })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterSelect label={tl("Guruh")} value={s.group} onChange={(v) => set({ group: v })} allLabel={tl("Barcha guruhlar")} options={(groups.data ?? []).filter((g) => g.status === "active").map((g) => ({ value: g.id, label: g.name }))} />
      </Toolbar>

      <KpiRow>
        <Kpi label={tl("Darslar")} value={t ? t.lessons : "…"} />
        <Kpi label={tl("Kiritilgan")} value={t ? t.taken : "…"} />
        <Kpi label={tl("Kiritilmagan")} value={t ? t.missing : "…"} tone={t && t.missing ? "warning" : undefined} />
        <Kpi label={tl("Kelmaganlar")} value={t ? t.absent : "…"} hint={tl("kiritilgan darslar bo'yicha")} />
      </KpiRow>

      <Panel title={range ? tlx("{0} – {1}", fmt.date(s.from), fmt.date(to)) : fmt.date(s.from)}>
        {journal.error ? <ErrorState error={journal.error} onRetry={() => journal.refetch()} />
          : !rows ? <div className="flex flex-col gap-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
          : rows.length === 0 ? <EmptyState title={tl("Bu kunlarda dars yo'q")} text={tl("Boshqa sana, filial yoki guruhni tanlang.")} />
          : [...byDate.entries()].map(([date, list]) => (
            <section key={date} aria-label={fmt.date(date)}>
              {range && <h3 className="sticky top-0 border-b bg-muted px-4 py-1.5 text-xs font-semibold text-muted-foreground">{fmt.date(date)} · {fmt.weekday(date)}</h3>}
              <ul className="divide-y">
                {list.map((r) => <JournalRow key={r.lessonId} r={r} multiBranch={multiBranch} onOpen={() => navigate(`/lessons/${r.lessonId}`)} />)}
              </ul>
            </section>
          ))}
      </Panel>
    </Page>
  );
}

function JournalRow({ r, multiBranch, onOpen }: { r: AttendanceJournalRow; multiBranch: boolean; onOpen: () => void }) {
  const [label, variant] = STATUS[r.status];
  return (
    <li role="link" tabIndex={0} aria-label={tl("{0}, {1} — ro'yxatni ochish", r.groupName, r.start)}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) onOpen(); }}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(); } }}
      className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <span className="num w-[86px] shrink-0 font-semibold">{r.start}–{r.end}</span>
      <span className="min-w-0 flex-1">
        <Link href={`/groups/${r.groupId}?tab=journal`} className="block truncate font-bold hover:text-primary hover:underline">{r.groupName}</Link>
        <span className="block truncate text-xs text-muted-foreground">{multiBranch ? `${r.branchName} · ` : ""}{r.teacherName} · {r.roomName}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <Badge variant={variant}>{label}</Badge>
        {r.status === "taken" && <span className={r.absent ? "text-xs font-semibold text-destructive" : "text-xs text-muted-foreground"}>{r.absent ? tl("{0} kelmadi", r.absent) : tl("Hamma keldi")}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </li>
  );
}
