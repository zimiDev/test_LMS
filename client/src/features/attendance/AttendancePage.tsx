/**
 * Davomat — the teacher's whole workspace (the only menu item and the landing page).
 *  - Darslar: today's lessons, lessons still missing attendance, recently saved ones → open a lesson, mark, save.
 *  - Jadval: this week's lessons grouped by weekday.
 *  - Guruhlarim: assigned groups → roster and attendance summary per student.
 *  - Tarix: the last 30 days, saved vs not entered.
 * The API returns only lessons and groups assigned to the signed-in teacher.
 */
import { Link } from "wouter";
import { ChevronRight } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useSession } from "@/app/auth";
import { EmptyState, ErrorState, Page, PageHeader, RateBadge, Segmented, Skeleton, fmt, shiftIso, todayIso, useUrlState } from "@/components/kit";
import { WeekSchedule } from "@/features/teachers/TeachersPage";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { tl, tlx } from "@/lib/i18n";
const nowHm = () => new Date().toTimeString().slice(0, 5);

function LessonCard({ l, showDate }: { l: LessonRow; showDate?: boolean }) {
  const today = todayIso();
  const started = l.date < today || l.start <= nowHm();
  const cancelled = l.status === "cancelled";
  const badge = cancelled ? <Badge variant="destructive">{tl("Bekor qilingan")}</Badge>
    : l.attendanceTaken ? <Badge variant="success">{tl("Saqlangan")}</Badge>
    : started ? <Badge variant="warning">{tl("Kiritilmagan")}</Badge> : <Badge variant="secondary">{tlx("{0} da boshlanadi", l.start)}</Badge>;
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><b className="num text-[15px]">{showDate && `${fmt.relative(l.date)}, `}{l.start}–{l.end}</b>{badge}</div>
        <b className="mt-0.5 block truncate text-base">{l.groupName}</b>
        <span className="line-clamp-2 block text-[13px] text-muted-foreground">{tlx("{0} · {1} · {2} o'quvchi", l.courseName, l.roomName, l.studentCount)}</span>
      </div>
      {started && !cancelled && <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-primary">{l.attendanceTaken ? tl("Ochish") : tl("Davomat")}<ChevronRight className="h-5 w-5" aria-hidden /></span>}
    </>
  );
  const cls = "flex min-h-[76px] items-center gap-3 rounded-lg border bg-card p-4";
  return started && !cancelled
    ? <Link href={`/lessons/${l.id}`} className={cn(cls, "hover:border-primary/50", !l.attendanceTaken && "border-warning/60")}>{body}</Link>
    : <div className={cn(cls, "opacity-75")} aria-disabled>{body}</div>;
}

type Tab = "lessons" | "week" | "groups" | "history";

export default function AttendancePage() {
  const { user } = useSession();
  const [state, setState] = useUrlState({ tab: "lessons", group: "" });
  const tab = state.tab as Tab;
  return (
    <Page className="max-w-3xl">
      <PageHeader title={tl("Davomat")} subtitle={fmt.weekdayFirst(todayIso())} />
      <div className="max-w-full overflow-x-auto">
        <Segmented<Tab> label={tl("Davomat bo'limlari")} value={tab} onChange={(v) => setState({ tab: v, group: "" })}
          options={[{ value: "lessons", label: tl("Darslar") }, { value: "week", label: tl("Jadval") }, { value: "groups", label: tl("Guruhlarim") }, { value: "history", label: tl("Tarix") }]} />
      </div>
      {tab === "week" ? <WeekSchedule teacherId={user.personId ?? ""} />
        : tab === "groups" ? <MyGroups open={state.group} onOpen={(id) => setState({ group: id })} />
        : tab === "history" ? <History teacherId={user.personId ?? ""} />
        : <Lessons teacherId={user.personId ?? ""} />}
    </Page>
  );
}

function Lessons({ teacherId }: { teacherId: string }) {
  const today = todayIso();
  const from = shiftIso(today, -7);
  const lessons = useApi(["lessons", "teacher", from, today], () => api.lessons.list({ from, to: today, teacherId }), { refetchInterval: 60_000 });
  const all = lessons.data ?? [];
  const todays = all.filter((l) => l.date === today);
  const missing = all.filter((l) => l.date < today && l.status !== "cancelled" && !l.attendanceTaken).reverse();
  const recent = all.filter((l) => l.date < today && l.attendanceTaken).reverse().slice(0, 5);

  return (
    <>
      {lessons.error ? <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} /> : lessons.isLoading ? <div className="flex flex-col gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /></div> : (
        <>
          <section aria-labelledby="today-h" className="flex flex-col gap-2">
            <h2 id="today-h" className="text-[15px] font-bold">{tl("Bugungi darslar")}</h2>
            {todays.length ? todays.map((l) => <LessonCard key={l.id} l={l} />) : <div className="rounded-lg border bg-card"><EmptyState title={tl("Bugun darsingiz yo'q")} /></div>}
          </section>
          {missing.length > 0 && (
            <section aria-labelledby="missing-h" className="flex flex-col gap-2">
              <h2 id="missing-h" className="text-[15px] font-bold text-warning">{tlx("Davomat kiritilmagan ({0})", missing.length)}</h2>
              {missing.map((l) => <LessonCard key={l.id} l={l} showDate />)}
            </section>
          )}
          {recent.length > 0 && (
            <section aria-labelledby="recent-h" className="flex flex-col gap-2">
              <h2 id="recent-h" className="text-[15px] font-bold text-muted-foreground">{tl("Yaqinda saqlangan")}</h2>
              {recent.map((l) => <LessonCard key={l.id} l={l} showDate />)}
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Last 30 days: every held lesson with its state. */
function History({ teacherId }: { teacherId: string }) {
  const today = todayIso();
  const from = shiftIso(today, -30);
  const lessons = useApi(["lessons", "teacher-history", from, today], () => api.lessons.list({ from, to: today, teacherId }));
  if (lessons.error) return <ErrorState error={lessons.error} onRetry={() => lessons.refetch()} />;
  if (!lessons.data) return <Skeleton className="h-40" />;
  const held = lessons.data.filter((l) => l.date < today || l.start <= nowHm()).reverse();
  const saved = held.filter((l) => l.attendanceTaken).length;
  const open = held.filter((l) => !l.attendanceTaken && l.status !== "cancelled").length;
  return (
    <section aria-labelledby="hist-h" className="flex flex-col gap-2">
      <h2 id="hist-h" className="text-[15px] font-bold">{tl("Oxirgi 30 kun")}</h2>
      <p className="text-[13px] text-muted-foreground">{tl("Saqlangan: {0} · Kiritilmagan: {1}", saved, open)}</p>
      {held.length ? held.map((l) => <LessonCard key={l.id} l={l} showDate />) : <div className="rounded-lg border bg-card"><EmptyState title={tl("Bu davrda dars yo'q")} /></div>}
    </section>
  );
}

/** Assigned groups; opening one shows its roster with each student's attendance summary. */
function MyGroups({ open, onOpen }: { open: string; onOpen: (id: string) => void }) {
  const groups = useApi(["groups", "mine"], () => api.groups.list({}));
  if (groups.error) return <ErrorState error={groups.error} onRetry={() => groups.refetch()} />;
  if (!groups.data) return <Skeleton className="h-40" />;
  if (!groups.data.length) return <div className="rounded-lg border bg-card"><EmptyState title={tl("Sizga guruh biriktirilmagan")} /></div>;
  return (
    <div className="flex flex-col gap-2">
      {groups.data.map((g) => (
        <section key={g.id} className="rounded-lg border bg-card">
          <button type="button" onClick={() => onOpen(open === g.id ? "" : g.id)} aria-expanded={open === g.id} className="flex w-full min-h-[64px] items-center gap-3 p-4 text-left hover:bg-muted/50">
            <span className="min-w-0 flex-1"><b className="block text-base">{g.name}</b><span className="block text-[13px] text-muted-foreground">{tlx("{0} · {1} · {2} o'quvchi", g.courseName, g.roomName, g.enrolled)}</span></span>
            <ChevronRight className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", open === g.id && "rotate-90")} aria-hidden />
          </button>
          {open === g.id && <GroupSummary groupId={g.id} />}
        </section>
      ))}
    </div>
  );
}

function GroupSummary({ groupId }: { groupId: string }) {
  const j = useApi(["groups", groupId, "journal"], () => api.groups.journal(groupId));
  if (j.error) return <ErrorState error={j.error} onRetry={() => j.refetch()} />;
  if (!j.data) return <div className="p-4"><Skeleton className="h-24" /></div>;
  const lessons = j.data.lessons;
  const taken = lessons.filter((l) => l.attendanceTaken);
  const rows = j.data.students.map((s) => {
    const recs = taken.map((l) => j.data!.cells[`${l.id}:${s.id}`]).filter(Boolean);
    const c = (m: string) => recs.filter((r) => r.mark === m).length;
    const counted = recs.length - c("excused");
    return { ...s, present: c("present"), late: c("late"), absent: c("absent"), excused: c("excused"), rate: counted ? Math.round(((c("present") + c("late")) / counted) * 100) : null };
  });
  return (
    <div className="border-t">
      <p className="px-4 py-2 text-xs text-muted-foreground">{tl("Davomat saqlangan darslar: {0} / {1}", taken.length, lessons.length)}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <caption className="sr-only">{tl("Guruh davomati")}</caption>
          <thead><tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="px-4 py-2 font-semibold">{tl("O'quvchi")}</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold" title={tl("Keldi")}>{tl("Keldi")}</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">{tl("Kechikdi")}</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">{tl("Kelmadi")}</th>
            <th scope="col" className="px-2 py-2 text-right font-semibold">{tl("Sababli")}</th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">%</th>
          </tr></thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2 font-semibold">{r.name}</td>
                <td className="num px-2 py-2 text-right">{r.present}</td><td className="num px-2 py-2 text-right">{r.late}</td>
                <td className="num px-2 py-2 text-right">{r.absent}</td><td className="num px-2 py-2 text-right">{r.excused}</td>
                <td className="px-4 py-2 text-right"><RateBadge value={r.rate} /></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="px-4 py-4 text-center text-muted-foreground">{tl("Guruhda o'quvchi yo'q")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
