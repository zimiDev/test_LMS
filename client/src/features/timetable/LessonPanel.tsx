/** Lesson details: grouped sections, main actions up front, rescheduling options on request. */
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { AlertTriangle, CalendarClock, ClipboardCheck, DoorOpen, Pencil, Users, X } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { useAuth } from "@/app/auth";
import { StatusBadge } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { uzDate, uzDuration } from "@/lib/format";
import { KIND_LABEL, type Clash } from "./schedule";

import { tl, tlx } from "@/lib/i18n";
type Suggestion = { label: string; note: string; patch: { date: string; start: string; end: string; roomId: string } };

function Section({ title, icon: Icon, children }: { title: string; icon: typeof Users; children: ReactNode }) {
  return (
    <section className="flex gap-3 border-t py-3 first:border-t-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1"><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>{children}</div>
    </section>
  );
}

export function LessonPanel({ lesson, clashes, suggestions, onApply, onEdit, onCancel, onClose, applying }: {
  lesson: LessonRow; clashes: Clash[]; suggestions: Suggestion[]; applying: boolean;
  onApply: (s: Suggestion) => void; onEdit: () => void; onCancel: () => void; onClose: () => void;
}) {
  const { can, role } = useAuth();
  const [rescheduling, setRescheduling] = useState(false);
  const editable = can("lessons.write");
  const cancelled = lesson.status === "cancelled";
  const now = new Date(); const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const started = lesson.date < todayIso || (lesson.date === todayIso && lesson.start <= now.toTimeString().slice(0, 5));
  const attendance = can("attendance.read");
  const canOpenSheet = !cancelled && attendance;
  const unique = clashes.filter((c, i) => clashes.findIndex((x) => x.other.id === c.other.id) === i);

  return (
    <div className="flex flex-col">
      <header className="flex items-start justify-between gap-2 pb-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-1.5">
            <StatusBadge kind="lesson" value={lesson.status} />
            {attendance && !cancelled && started && (lesson.attendanceTaken ? <Badge variant="success">{tl("Davomat kiritilgan")}</Badge> : <Badge variant="warning">{tl("Davomat kiritilmagan")}</Badge>)}
            {unique.length > 0 && !cancelled && <Badge variant="solidDanger">{tl("To'qnashuv")}</Badge>}
          </div>
          <h2 className="text-lg leading-6">{lesson.groupName}</h2>
          {lesson.courseName !== lesson.groupName && <p className="text-[13px] text-muted-foreground">{lesson.courseName}</p>}
          {lesson.seriesId && <p className="text-xs text-muted-foreground">{tl("Har hafta takrorlanadi")}</p>}
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={tl("Panelni yopish")}><X /></Button>
      </header>

      <div className="flex flex-wrap gap-2 pb-3">
        {canOpenSheet && started && <Button asChild size="sm"><Link href={`/lessons/${lesson.id}`}><ClipboardCheck />{lesson.attendanceTaken ? tl("Davomatni ko'rish") : tl("Davomat kiritish")}</Link></Button>}
        {editable && !cancelled && <Button size="sm" variant={rescheduling ? "secondary" : "outline"} onClick={() => setRescheduling(!rescheduling)} aria-expanded={rescheduling}><CalendarClock />{tl("Ko'chirish")}</Button>}
        {editable && <Button size="sm" variant="outline" onClick={onEdit}><Pencil />{cancelled ? tl("Ochish") : tl("Vaqtni o'zgartirish")}</Button>}
      </div>

      {rescheduling && (
        <section className="mb-2 rounded-md border bg-muted/40 p-3" aria-label={tl("Ko'chirish variantlari")}>
          <p className="mb-2 text-[13px] font-semibold">{tl("Bo'sh vaqtlar — bir bosishda ko'chiriladi")}</p>
          {suggestions.length ? (
            <ul className="flex flex-col gap-1.5">{suggestions.map((s) => { const [date, time] = s.label.split("|"); return (
              <li key={s.label + s.note}><button type="button" disabled={applying} onClick={() => onApply(s)} className="flex w-full items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-left hover:border-primary disabled:opacity-60">
                <span><b className="block text-[13px]">{uzDate.weekdayFirst(date)}, {time}</b><span className="block text-xs text-muted-foreground">{s.note}</span></span><span className="text-xs font-semibold text-primary">{tl("Tanlash")}</span></button></li>
            ); })}</ul>
          ) : <p className="text-[13px] text-muted-foreground">{tl("Yaqin bo'sh vaqt topilmadi.")}</p>}
          <p className="mt-2 text-xs text-muted-foreground">{tl("Yoki darsni jadvalda sudrab boshqa vaqtga qo'ying, yoki")}{" "}<button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={onEdit}>{tl("aniq sana va vaqtni tanlang")}</button>.</p>
        </section>
      )}

      <Section title={tl("Vaqt va xona")} icon={DoorOpen}>
        <p className="font-semibold">{uzDate.weekdayFirst(lesson.date)}</p>
        <p className="num">{lesson.start}–{lesson.end} <span className="text-muted-foreground">· {uzDuration(lesson.start, lesson.end)}</span></p>
        <p>{lesson.roomName}</p>
      </Section>
      <Section title={tl("Ustoz va guruh")} icon={Users}>
        <p className="font-semibold">{lesson.teacherName}</p>
        <p>{role === "student" ? lesson.groupName : <Link href={`/groups/${lesson.groupId}`} className="text-primary hover:underline">{lesson.groupName}</Link>} <span className="text-muted-foreground">{tlx("· {0} o'quvchi", lesson.studentCount)}</span></p>
      </Section>
      {(lesson.topic || cancelled) && (
        <Section title={cancelled ? tl("Bekor qilingan") : tl("Mavzu")} icon={ClipboardCheck}>
          {lesson.topic && <p>{lesson.topic}</p>}
          {cancelled && <p className="text-[13px] text-destructive">{tlx("Sabab: {0}", lesson.cancelReason)}</p>}
        </Section>
      )}
      {unique.length > 0 && !cancelled && (
        <Section title={tl("To'qnashuvlar")} icon={AlertTriangle}>
          <ul className="flex flex-col gap-1.5">{unique.map((c) => (
            <li key={c.other.id} className="rounded-md bg-danger-soft px-2.5 py-2 text-[13px]">
              <b className="text-destructive">{[...new Set(clashes.filter((x) => x.other.id === c.other.id).map((x) => KIND_LABEL[x.kind]))].join(" · ")}</b>
              <span className="block text-foreground">{c.other.groupName} · {c.other.start}–{c.other.end} · {c.other.roomName}</span>
            </li>
          ))}</ul>
          {editable && !rescheduling && <Button size="sm" variant="link" className="h-auto px-0" onClick={() => setRescheduling(true)}>{tl("Bo'sh vaqtga ko'chirish")}</Button>}
        </Section>
      )}
      {editable && !cancelled && <div className="border-t pt-3"><Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onCancel}>{tl("Darsni bekor qilish")}</Button></div>}
    </div>
  );
}
