/**
 * Calendar grid with a time axis: lessons are placed and sized by their real
 * start/end times, overlapping lessons sit side by side, today shows a
 * current-time line, and lessons can be dragged to another day/time
 * (15-minute snapping) with a live preview of the result.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { AlertTriangle, Ban, Users } from "lucide-react";
import type { LessonRow } from "@/api/contracts";
import { uzDate, WEEKDAYS_SHORT } from "@/lib/format";
import { cn } from "@/lib/utils";
import { clashes, isoOf, layoutDay, toMin, toTime, type Clash } from "./schedule";

const MIN_H = 8, MAX_H = 21;
type Drop = { date: string; start: string; end: string; clashes: Clash[] };

type Props = {
  dates: string[];
  lessons: LessonRow[];
  all: LessonRow[];
  clashIndex: Map<string, Clash[]>;
  toneOf: (l: LessonRow) => { block: string; dot: string };
  selectedId: string | null;
  onSelect: (l: LessonRow) => void;
  onOpenDay: (date: string) => void;
  onMove?: (l: LessonRow, to: { date: string; start: string; end: string }, clashes: Clash[]) => void;
  onlineRooms: Set<string>;
  compact: boolean;
  /** Contextual "add lesson here" on a free slot (hover/click); omitted = read-only. */
  onCreateAt?: (date: string, start: string) => void;
  /** Length of the ghost slot shown on hover, minutes. */
  slotMinutes?: number;
  /** Fixed visible hours (e.g. a branch's working hours) instead of cropping to the lessons. */
  hoursRange?: [number, number];
};

export function TimeGrid({ dates, lessons, all, clashIndex, toneOf, selectedId, onSelect, onOpenDay, onMove, onlineRooms, compact, onCreateAt, slotMinutes = 90, hoursRange }: Props) {
  const hourPx = compact ? 52 : 68;
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<LessonRow | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [ghost, setGhost] = useState<{ date: string; start: string } | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t); }, []);
  const today = isoOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Show only the hours that matter: one hour before the first lesson to one after the last (and "now" today).
  const span = useMemo(() => {
    if (hoursRange) return { start: Math.max(0, hoursRange[0]), end: Math.min(24, hoursRange[1]) };
    const mins = lessons.flatMap((l) => [toMin(l.start), toMin(l.end)]);
    if (dates.includes(today)) mins.push(nowMin);
    if (!mins.length) return { start: 9, end: 18 };
    const start = Math.max(MIN_H, Math.min(13, Math.floor(Math.min(...mins) / 60) - 1));
    const end = Math.min(MAX_H, Math.max(start + 6, Math.ceil(Math.max(...mins) / 60) + 1));
    return { start, end };
  }, [lessons, dates, today, nowMin, hoursRange?.[0], hoursRange?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const START_H = span.start, END_H = span.end;

  // Scroll so the first lesson (or the current time) is visible.
  useEffect(() => {
    const first = Math.min(...lessons.map((l) => toMin(l.start)), dates.includes(today) ? nowMin - 60 : 24 * 60);
    if (scroller.current && Number.isFinite(first)) scroller.current.scrollTop = Math.max(0, ((first - START_H * 60) / 60) * hourPx - 8);
  }, [dates.join(), hourPx]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDate = useMemo(() => {
    const m = new Map<string, LessonRow[]>();
    dates.forEach((d) => m.set(d, []));
    lessons.forEach((l) => m.get(l.date)?.push(l));
    return m;
  }, [lessons, dates]);
  const layouts = useMemo(() => new Map(dates.map((d) => [d, layoutDay(byDate.get(d) ?? [])])), [byDate, dates]);
  const top = (t: string) => ((toMin(t) - START_H * 60) / 60) * hourPx;
  const height = (s: string, e: string) => Math.max(18, ((toMin(e) - toMin(s)) / 60) * hourPx - 2);
  const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i);

  const onDragOver = (e: DragEvent<HTMLDivElement>, date: string) => {
    if (!drag || !onMove) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const dur = toMin(drag.end) - toMin(drag.start);
    const raw = START_H * 60 + ((e.clientY - rect.top) / hourPx) * 60 - dur / 2;
    const start = Math.min(END_H * 60 - dur, Math.max(START_H * 60, Math.round(raw / 15) * 15));
    const next = { date, start: toTime(start), end: toTime(start + dur) };
    if (drop?.date === next.date && drop.start === next.start) return;
    setDrop({ ...next, clashes: clashes({ ...drag, ...next }, all, onlineRooms) });
  };
  // Hovering empty space shows where a new lesson would go — only if that period is free in this view.
  const onHover = (e: MouseEvent<HTMLDivElement>, date: string) => {
    if (!onCreateAt || drag || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const start = Math.min(END_H * 60 - slotMinutes, Math.max(START_H * 60, Math.floor((START_H * 60 + ((e.clientY - rect.top) / hourPx) * 60) / 30) * 30));
    const busy = (byDate.get(date) ?? []).some((l) => l.status !== "cancelled" && toMin(l.start) < start + slotMinutes && start < toMin(l.end));
    const next = busy ? null : { date, start: toTime(start) };
    if (next?.date !== ghost?.date || next?.start !== ghost?.start) setGhost(next);
  };
  const finish = () => {
    if (drag && drop && onMove && !(drop.date === drag.date && drop.start === drag.start)) onMove(drag, drop, drop.clashes);
    setDrag(null); setDrop(null);
  };

  const cols = `56px repeat(${dates.length}, minmax(${compact ? 120 : 0}px, 1fr))`;
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="overflow-x-auto">
        <div style={{ minWidth: compact ? 56 + dates.length * 120 : undefined }}>
          {/* day headers */}
          <div className="grid border-b bg-card" style={{ gridTemplateColumns: cols }}>
            <div className="border-r" aria-hidden />
            {dates.map((d) => {
              const isToday = d === today; const count = byDate.get(d)?.filter((l) => l.status !== "cancelled").length ?? 0;
              return (
                <button key={d} type="button" onClick={() => onOpenDay(d)} className="flex items-center gap-2 border-r px-3 py-2 text-left last:border-r-0 hover:bg-muted" aria-label={`${uzDate.dayLong(d)}, ${count} ta dars. Kun ko'rinishida ochish`}>
                  <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-[15px] font-bold", isToday ? "bg-primary text-primary-foreground" : "text-foreground")}>{Number(d.slice(8))}</span>
                  <span className="min-w-0 leading-tight"><span className={cn("block text-xs font-semibold uppercase", isToday ? "text-primary" : "text-muted-foreground")}>{dates.length === 1 ? uzDate.weekday(d) : WEEKDAYS_SHORT[(new Date(`${d}T00:00:00`).getDay() + 6) % 7]}</span><span className="block text-[11px] text-muted-foreground">{count} dars</span></span>
                </button>
              );
            })}
          </div>
          {/* body */}
          <div ref={scroller} className="relative max-h-[calc(100vh-250px)] min-h-[420px] overflow-y-auto">
            <div className="grid" style={{ gridTemplateColumns: cols }}>
              <div className="relative border-r" style={{ height: hours.length * hourPx }}>
                {hours.map((h) => <span key={h} className="num absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground" style={{ top: (h - START_H) * hourPx }}>{h > START_H ? `${String(h).padStart(2, "0")}:00` : ""}</span>)}
                {dates.includes(today) && nowMin >= START_H * 60 && nowMin <= END_H * 60 && <span className="num absolute right-1 z-10 -translate-y-1/2 rounded bg-destructive px-1 text-[10px] font-bold text-destructive-foreground" style={{ top: ((nowMin - START_H * 60) / 60) * hourPx }}>{toTime(nowMin)}</span>}
              </div>
              {dates.map((d) => (
                <div key={d} className={cn("relative border-r last:border-r-0", d === today && "bg-gold-soft/30")} style={{ height: hours.length * hourPx, backgroundImage: `repeating-linear-gradient(to bottom, hsl(var(--border)) 0 1px, transparent 1px ${hourPx}px)` }}
                  onDragOver={(e) => onDragOver(e, d)} onDrop={(e) => { e.preventDefault(); finish(); }}
                  onMouseMove={(e) => onHover(e, d)} onMouseLeave={() => setGhost(null)}>
                  {ghost && ghost.date === d && !drag && onCreateAt && (
                    <button type="button" onClick={() => { onCreateAt(ghost.date, ghost.start); setGhost(null); }} aria-label={`${uzDate.dayLong(d)}, ${ghost.start} — bo'sh vaqt, dars qo'shish`}
                      className="absolute inset-x-1 z-[5] flex items-start rounded-md border-2 border-dashed border-primary/50 bg-accent/70 px-2 py-1 text-left text-xs font-bold text-primary hover:bg-accent"
                      style={{ top: top(ghost.start) + 1, height: height(ghost.start, toTime(toMin(ghost.start) + slotMinutes)) }}>
                      + {ghost.start} — dars qo'shish
                    </button>
                  )}
                  {(byDate.get(d) ?? []).map((l) => {
                    const pos = layouts.get(d)?.get(l.id) ?? { col: 0, cols: 1 };
                    const clash = clashIndex.get(l.id);
                    const cancelled = l.status === "cancelled";
                    const h = height(l.start, l.end);
                    const narrow = pos.cols > 1 && (compact || pos.cols > 2);
                    return (
                      <button key={l.id} type="button" draggable={!!onMove && !cancelled}
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", l.id); setDrag(l); }}
                        onDragEnd={finish} onClick={() => onSelect(l)}
                        aria-label={`${l.courseName}, ${l.groupName}, ${l.start}–${l.end}, ${l.roomName}, ${l.teacherName}${cancelled ? ", bekor qilingan" : ""}${clash ? ", to'qnashuv" : ""}`}
                        className={cn("absolute overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight shadow-sm transition-shadow hover:z-20 hover:shadow-md",
                          toneOf(l).block, cancelled && "border-dashed opacity-60 [background-image:repeating-linear-gradient(135deg,transparent_0_6px,hsl(var(--border))_6px_7px)]",
                          clash && !cancelled && "border-2 border-destructive", selectedId === l.id && "z-20 ring-2 ring-primary ring-offset-1", drag?.id === l.id && "opacity-40", onMove && !cancelled && "cursor-grab active:cursor-grabbing")}
                        style={{ top: top(l.start) + 1, height: h, left: `calc(${(pos.col / pos.cols) * 100}% + 2px)`, width: `calc(${100 / pos.cols}% - 4px)` }}>
                        <span className="flex items-start justify-between gap-1">
                          <span className={cn("num whitespace-nowrap font-semibold", cancelled && "line-through")}>{narrow ? l.start : `${l.start}–${l.end}`}</span>
                          {clash && !cancelled && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />}
                          {cancelled && <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                        </span>
                        <span className={cn("block truncate font-bold", cancelled && "line-through")}>{l.courseName}</span>
                        {h > 44 && <span className="block truncate">{l.groupName}</span>}
                        {h > 60 && <span className="block truncate opacity-80">{narrow ? l.roomName : `${l.roomName} · ${l.teacherName}`}</span>}
                        {h > 78 && !compact && <span className="mt-0.5 flex items-center gap-1 opacity-80"><Users className="h-3 w-3" aria-hidden />{l.studentCount} o'quvchi{l.topic ? ` · ${l.topic}` : ""}</span>}
                      </button>
                    );
                  })}
                  {drop && drop.date === d && drag && (
                    <div className={cn("pointer-events-none absolute inset-x-1 z-30 rounded-md border-2 border-dashed px-2 py-1 text-xs font-bold shadow-lg", drop.clashes.length ? "border-destructive bg-danger-soft text-destructive" : "border-success bg-success-soft text-success")}
                      style={{ top: top(drop.start), height: height(drop.start, drop.end) }}>
                      <span className="num block">{drop.start}–{drop.end}</span>
                      <span className="block">{drop.clashes.length ? `To'qnashuv: ${[...new Set(drop.clashes.map((c) => ({ teacher: "ustoz", room: "xona", group: "guruh" })[c.kind]))].join(", ")} band` : "Bo'sh — shu yerga qo'yish"}</span>
                    </div>
                  )}
                  {d === today && nowMin >= START_H * 60 && nowMin <= END_H * 60 && (
                    <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-destructive" style={{ top: ((nowMin - START_H * 60) / 60) * hourPx }} aria-hidden><span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-destructive" /></div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
