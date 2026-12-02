/**
 * One lesson's attendance. Teachers mark and save their own lessons within the editing window (phone-first);
 * directors can correct any held lesson; managers open the same sheet read-only. No grades, topics or homework.
 * A lesson without saved attendance shows nobody marked — opening it never creates records; saving needs every student marked.
 * If saving fails, the marks stay on screen and can be saved again.
 */
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CircleDashed, CircleCheck, Lock } from "lucide-react";
import type { AttendanceMark, AttendanceRecord, SheetRecord } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ErrorState, MARK, Page, PageHeader, PageLoading, Panel, Spinner, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { tl } from "@/lib/i18n";
const MARKS: AttendanceMark[] = ["present", "late", "absent", "excused"];
const TONE: Record<AttendanceMark, string> = { present: "bg-success-soft text-success", late: "bg-warning-soft text-warning", absent: "bg-danger-soft text-destructive", excused: "bg-muted text-foreground" };

export default function LessonPage({ params }: { params: { id: string } }) {
  const { role } = useAuth();
  const sheet = useApi(["lessons", params.id, "sheet"], () => api.lessons.sheet(params.id));
  const [records, setRecords] = useState<SheetRecord[]>([]);
  const [dirty, setDirty] = useState(false);
  // Load what the server has, but never overwrite marks the teacher has not saved yet.
  useEffect(() => { if (sheet.data && !dirty) setRecords(sheet.data.records); }, [sheet.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useApiMutation(() => api.lessons.saveSheet(params.id, { records: records as AttendanceRecord[], topic: sheet.data!.lesson.topic, homework: sheet.data!.lesson.homework }),
    { invalidate: ["lessons", "groups", "students", "reports"], success: tl("Davomat saqlandi"), onSuccess: () => setDirty(false), onError: () => true });
  const counts = useMemo(() => MARKS.reduce((acc, m) => ({ ...acc, [m]: records.filter((r) => r.mark === m).length }), {} as Record<AttendanceMark, number>), [records]);

  if (sheet.error) return <Page><ErrorState error={sheet.error} onRetry={() => sheet.refetch()} /></Page>;
  if (!sheet.data) return <PageLoading />;
  const { lesson, students, editable, saved, editableUntil } = sheet.data;
  const unmarked = records.filter((r) => !r.mark).length;
  const update = (studentId: string, patch: Partial<AttendanceRecord>) => { setRecords((rs) => rs.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r))); setDirty(true); save.reset(); };
  const teacher = role === "teacher";

  return (
    <Page className={cn("max-w-3xl", editable && "pb-32")}>
      <PageHeader back={teacher ? { href: "/attendance", label: tl("Davomat") } : { href: "/dashboard", label: tl("Bosh sahifa") }}
        title={lesson.groupName} subtitle={<span>{fmt.weekdayFirst(lesson.date)} · {lesson.start}–{lesson.end} · {lesson.roomName}{!teacher && ` · ${lesson.teacherName}`}</span>} />
      {lesson.status !== "cancelled" && lesson.date <= todayIso() && (saved ? (
        <p role="status" className="flex items-center gap-2 rounded-md bg-success-soft px-4 py-3 text-[13px] text-success"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
          <span><b>{tl("Davomat saqlangan.")}</b>{editable && editableUntil && <span className="text-foreground"> {tl("{0} gacha o'zgartirish mumkin.", fmt.date(editableUntil))}</span>}{editable && !editableUntil && !teacher && <span className="text-foreground"> {tl("Direktor sifatida tuzatishingiz mumkin.")}</span>}</span></p>
      ) : (
        <p role="status" className="flex items-center gap-2 rounded-md border-2 border-dashed border-warning/60 bg-warning-soft px-4 py-3 text-[13px] text-warning"><CircleDashed className="h-4 w-4 shrink-0" aria-hidden />
          <span><b>{tl("Davomat hali kiritilmagan.")}</b> <span className="text-foreground">{editable ? tl("Har bir o'quvchini belgilang va saqlang.") : tl("Bu dars uchun yozuv yo'q.")}</span></span></p>
      ))}
      {!editable && (
        <p className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-[13px]"><Lock className="h-4 w-4 shrink-0" aria-hidden />
          {lesson.status === "cancelled" ? tl("Dars bekor qilingan: {0}", lesson.cancelReason) : lesson.date > todayIso() ? tl("Dars hali bo'lmagan — davomatni dars kuni kiritasiz.") : teacher ? tl("Tahrirlash muddati o'tgan — faqat ko'rish.") : tl("Faqat ko'rish.")}</p>
      )}
      <Panel title={tl("O'quvchilar ({0})", students.length)} actions={editable && <Button size="sm" variant="outline" onClick={() => { setRecords((rs) => rs.map((r) => ({ ...r, mark: "present" }))); setDirty(true); }}><Check />{tl("Hammasi keldi")}</Button>}>
        <p className="border-b px-4 py-2 text-xs text-muted-foreground" aria-live="polite">{MARKS.map((m) => `${MARK[m][0]}: ${counts[m] ?? 0}`).join(" · ")}{unmarked > 0 && ` · ${tl("Belgilanmagan: {0}", unmarked)}`}</p>
        {students.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{tl("Bu darsda o'quvchi yo'q.")}</p>}
        <ul className="divide-y">
          {students.map((s) => {
            const r = records.find((x) => x.studentId === s.id);
            if (!r) return null;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="min-w-[150px] flex-1 font-semibold">{fmt.name(s)}{!r.mark && editable && <span className="ml-2 text-xs font-normal text-warning">{tl("belgilanmagan")}</span>}</span>
                <div role="radiogroup" aria-label={tl("{0} davomati", fmt.name(s))} className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto">
                  {MARKS.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={r.mark === m} disabled={!editable} onClick={() => update(s.id, { mark: m })}
                      className={cn("h-10 rounded-md border px-2 text-xs font-semibold pointer-coarse:h-11 sm:px-3", r.mark === m ? cn(TONE[m], "border-transparent") : "border-border text-muted-foreground hover:bg-muted", !editable && "cursor-default")}>{MARK[m][0]}</button>
                  ))}
                </div>
                {editable && r.mark && r.mark !== "present" && <Input aria-label={tl("{0} izohi", fmt.name(s))} placeholder={tl("Izoh (ixtiyoriy)")} value={r.note} onChange={(e) => update(s.id, { note: e.target.value })} className="h-9 w-full" />}
                {!editable && r.note && <span className="w-full text-xs text-muted-foreground">{r.note}</span>}
              </li>
            );
          })}
        </ul>
      </Panel>
      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:left-60">
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            {save.error && (
              <p role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span><b>{tl("Saqlanmadi.")}</b> {save.error.message}{" "}{tl("Belgilaringiz o'chmadi — qayta saqlang.")}</span></p>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-muted-foreground">{unmarked ? tl("Yana {0} ta o'quvchini belgilang", unmarked) : dirty ? tl("Saqlanmagan o'zgarishlar bor") : saved ? tl("Davomat saqlangan") : tl("Davomat hali kiritilmagan")}</span>
              <Button size="lg" onClick={() => save.mutate(undefined)} disabled={save.isPending || unmarked > 0 || (!dirty && saved)}>{save.isPending && <Spinner />}{save.error ? tl("Qayta saqlash") : tl("Saqlash")}</Button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
