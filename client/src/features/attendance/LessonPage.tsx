/**
 * One lesson, one screen: attendance, grades, topic, homework and materials.
 * Built phone-first for teachers; administrators use the same screen.
 */
import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import type { AttendanceMark, AttendanceRecord } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ErrorState, Field, MARK, Page, PageHeader, PageLoading, Panel, Spinner, fmt } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Materials } from "@/features/courses/CoursesPage";
import { cn } from "@/lib/utils";

const MARKS: AttendanceMark[] = ["present", "late", "absent", "excused"];
const TONE: Record<AttendanceMark, string> = { present: "bg-success-soft text-success", late: "bg-warning-soft text-warning", absent: "bg-danger-soft text-destructive", excused: "bg-muted text-foreground" };

export default function LessonPage({ params }: { params: { id: string } }) {
  const { can, role } = useAuth();
  const sheet = useApi(["lessons", params.id, "sheet"], () => api.lessons.sheet(params.id));
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [topic, setTopic] = useState("");
  const [homework, setHomework] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (sheet.data) { setRecords(sheet.data.records); setTopic(sheet.data.lesson.topic); setHomework(sheet.data.lesson.homework); setDirty(false); } }, [sheet.data]);
  const save = useApiMutation(() => api.lessons.saveSheet(params.id, { records, topic, homework }), { invalidate: ["lessons", "groups", "students", "reports"], success: "Saqlandi", onSuccess: () => setDirty(false) });
  const counts = useMemo(() => MARKS.reduce((acc, m) => ({ ...acc, [m]: records.filter((r) => r.mark === m).length }), {} as Record<AttendanceMark, number>), [records]);

  if (sheet.error) return <Page><ErrorState error={sheet.error} onRetry={() => sheet.refetch()} /></Page>;
  if (!sheet.data) return <PageLoading />;
  const { lesson, students, editable } = sheet.data;
  const grades = editable && can("grades.write") && role === "teacher";
  const content = editable && can("lessons.content");
  const update = (studentId: string, patch: Partial<AttendanceRecord>) => { setRecords((rs) => rs.map((r) => (r.studentId === studentId ? { ...r, ...patch, ...(patch.mark === "absent" ? { grade: null } : {}) } : r))); setDirty(true); };

  return (
    <Page className="max-w-4xl pb-28">
      <PageHeader back={{ href: role === "teacher" ? "/dashboard" : "/attendance", label: role === "teacher" ? "Bugun" : "Davomat" }}
        title={`${lesson.courseName} · ${lesson.groupName}`} subtitle={<span>{fmt.weekdayFirst(lesson.date)} · {lesson.start}–{lesson.end} · {lesson.roomName} · {lesson.teacherName}</span>} />
      {!editable && (
        <p className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-[13px]"><Lock className="h-4 w-4" aria-hidden />
          {lesson.status === "cancelled" ? `Dars bekor qilingan: ${lesson.cancelReason}` : lesson.date > new Date().toISOString().slice(0, 10) ? "Dars hali bo'lmagan — davomatni dars kuni kiritasiz." : "Faqat ko'rish: tahrirlash muddati o'tgan yoki ruxsat yo'q."}</p>
      )}
      <Panel title={`O'quvchilar (${students.length})`} actions={editable && <Button size="sm" variant="outline" onClick={() => { setRecords((rs) => rs.map((r) => ({ ...r, mark: "present" }))); setDirty(true); }}>Hammasi keldi</Button>}>
        <p className="border-b px-4 py-2 text-xs text-muted-foreground" aria-live="polite">{MARKS.map((m) => `${MARK[m][0]}: ${counts[m] ?? 0}`).join(" · ")}</p>
        <ul className="divide-y">
          {students.map((s) => {
            const r = records.find((x) => x.studentId === s.id)!;
            if (!r) return null;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                <span className="min-w-[160px] flex-1 font-semibold">{fmt.name(s)}</span>
                <div role="radiogroup" aria-label={`${fmt.name(s)} davomati`} className="flex gap-1">
                  {MARKS.map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={r.mark === m} disabled={!editable} onClick={() => update(s.id, { mark: m })}
                      className={cn("h-9 rounded-md border px-2.5 text-xs font-semibold pointer-coarse:h-11 sm:px-3", r.mark === m ? cn(TONE[m], "border-transparent") : "border-border text-muted-foreground hover:bg-muted", !editable && "cursor-default")}>{MARK[m][0]}</button>
                  ))}
                </div>
                {(grades || r.grade !== null) && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Baho
                    <select value={r.grade ?? ""} disabled={!grades || r.mark === "absent" || r.mark === "excused"} onChange={(e) => update(s.id, { grade: e.target.value ? Number(e.target.value) : null })}
                      className="h-9 w-16 rounded-md border border-input bg-card px-2 text-sm text-foreground pointer-coarse:h-11" aria-label={`${fmt.name(s)} bahosi`}>
                      <option value="">—</option>{Array.from({ length: 12 }, (_, i) => 12 - i).map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </label>
                )}
                {editable && (r.mark !== "present" || r.note) && <Input aria-label={`${fmt.name(s)} izohi`} placeholder="Izoh" value={r.note} onChange={(e) => update(s.id, { note: e.target.value })} className="h-9 w-full sm:w-48" />}
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title="Mavzu va uy vazifasi" bodyClassName="flex flex-col gap-3 p-4">
        <Field label="Mavzu"><Input value={topic} disabled={!content} onChange={(e) => { setTopic(e.target.value); setDirty(true); }} /></Field>
        <Field label="Uy vazifasi" hint="O'quvchilar buni o'z sahifasida ko'radi"><Textarea rows={2} value={homework} disabled={!content} onChange={(e) => { setHomework(e.target.value); setDirty(true); }} /></Field>
      </Panel>
      <Panel bodyClassName="p-4"><Materials courseId={lesson.courseId} canAdd={can("lessons.content")} /></Panel>
      {editable && (
        <div className="fixed inset-x-0 bottom-14 z-20 border-t bg-card px-4 py-3 md:bottom-0 md:left-60">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <span className="text-[13px] text-muted-foreground">{dirty ? "Saqlanmagan o'zgarishlar bor" : lesson.attendanceTaken ? "Davomat kiritilgan" : "Davomat hali kiritilmagan"}</span>
            <Button size="lg" onClick={() => save.mutate(undefined)} disabled={save.isPending || (!dirty && lesson.attendanceTaken)}>{save.isPending && <Spinner />}Saqlash</Button>
          </div>
        </div>
      )}
    </Page>
  );
}
