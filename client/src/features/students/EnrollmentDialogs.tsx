/** Enrollment workflows shared by registration, the student drawer and the group page. */
import { useEffect, useState } from "react";
import type { BillingMode, BillingSettings, Discount, EnrollmentStatus, GroupRow } from "@/api/contracts";
import { api, type EnrollmentInput } from "@/api/endpoints";
import { MONEY, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { ConfirmDialog, Field, Modal, MoneyInput, Segmented, Spinner, WEEKDAYS, fmt, todayIso } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { obligationsFor, scheduleText } from "@/domain/billing";
import { DiscountEditor, discountInvalid } from "@/features/finance/components";
import { useBillingSettings, useCourses, useGroups } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

import { tl, tmap } from "@/lib/i18n";
export function groupLabel(g: GroupRow) {
  return `${g.days.map((d) => WEEKDAYS[d - 1]).join(", ")} ${g.startTime} · ${g.teacherName}`;
}

/**
 * Compact, searchable group table: name, teacher, days, time, room and free places in one row.
 * Full groups are shown but cannot be picked.
 */
export function GroupPicker({ groups, selected, onToggle, multi, search = true }: { groups: GroupRow[]; selected: string[]; onToggle: (id: string) => void; multi?: boolean; search?: boolean }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const rows = term ? groups.filter((g) => `${g.name} ${g.teacherName} ${g.roomName} ${g.courseName} ${g.startTime}`.toLowerCase().includes(term)) : groups;
  if (!groups.length) return <p className="rounded-md border border-dashed px-3 py-4 text-center text-[13px] text-muted-foreground">{tl("Bu kurs uchun faol guruh yo'q.")}</p>;
  return (
    <div className="flex flex-col gap-2">
      {search && groups.length > 4 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tl("Guruh, ustoz, xona yoki vaqt bo'yicha qidirish")} aria-label={tl("Guruhni qidirish")} className="h-9" />}
      <div className="max-h-[260px] overflow-y-auto rounded-md border" role={multi ? "group" : "radiogroup"} aria-label={tl("Guruhni tanlang")}>
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground"><tr><th className="w-8 px-2 py-1.5" /><th className="px-2 py-1.5 font-semibold">{tl("Guruh")}</th><th className="px-2 py-1.5 font-semibold">{tl("Ustoz")}</th><th className="px-2 py-1.5 font-semibold">{tl("Kunlar · vaqt")}</th><th className="hidden px-2 py-1.5 font-semibold sm:table-cell">{tl("Xona")}</th><th className="px-2 py-1.5 text-right font-semibold">{tl("Joy")}</th></tr></thead>
          <tbody>
            {rows.map((g) => {
              const free = g.capacity - g.enrolled; const on = selected.includes(g.id); const full = free <= 0 && !on;
              return (
                <tr key={g.id} onClick={() => !full && onToggle(g.id)} className={cn("border-t", full ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer hover:bg-muted/60", on && "bg-accent hover:bg-accent")}>
                  <td className="px-2 py-2"><input type={multi ? "checkbox" : "radio"} name="group-pick" checked={on} disabled={full} onChange={() => onToggle(g.id)} onClick={(e) => e.stopPropagation()} aria-label={`${g.name}, ${g.teacherName}, ${groupLabel(g)}`} className="h-4 w-4 accent-[hsl(var(--primary))]" /></td>
                  <td className="px-2 py-2"><b>{g.name}</b><span className="block text-xs text-muted-foreground">{g.courseName}</span></td>
                  <td className="px-2 py-2">{g.teacherName}</td>
                  <td className="num px-2 py-2 whitespace-nowrap">{g.days.map((d) => WEEKDAYS[d - 1]).join(", ")} · {g.startTime}</td>
                  <td className="hidden px-2 py-2 sm:table-cell">{g.roomName}</td>
                  <td className={cn("num px-2 py-2 text-right font-semibold", free <= 0 ? "text-muted-foreground" : free <= 2 ? "text-warning" : "text-success")}>{free <= 0 ? tl("To'la") : tl("{0} ta", free)}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">{tl("Topilmadi")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type BillingDraft = { groupId: string; startDate: string; monthlyFee: number | null; discount: Discount; mode: BillingMode };
export const NO_DISCOUNT: Discount = { kind: "none", value: 0, reason: "" };
export const draftFor = (g: GroupRow, fee: number | undefined, mode: BillingMode): BillingDraft => ({ groupId: g.id, startDate: todayIso(), monthlyFee: fee ?? null, discount: NO_DISCOUNT, mode });
export const draftInvalid = (d: BillingDraft, money: boolean) => !d.startDate || (money && (d.monthlyFee === null || discountInvalid(d.discount)));
export const toInput = (d: BillingDraft, money: boolean): EnrollmentInput => (money ? { groupId: d.groupId, startDate: d.startDate, monthlyFee: d.monthlyFee ?? undefined, discount: d.discount, mode: d.mode } : { groupId: d.groupId, startDate: d.startDate });

/** First payment obligation of a draft enrollment, computed with the configured billing rules (no manual maths). */
export function firstDue(d: BillingDraft, rules: BillingSettings | undefined) {
  if (!rules || !d.startDate || d.monthlyFee === null) return null;
  const e = { id: "draft", studentId: "", groupId: d.groupId, courseId: "", branchId: "", status: "active" as const, startDate: d.startDate, endDate: null, history: [], freezes: [], transferredFrom: null,
    billing: { mode: d.mode, versions: [{ from: d.startDate, monthlyFee: d.monthlyFee, discount: d.discount, setBy: "", reason: "" }] } };
  return obligationsFor(e, rules, d.startDate)[0] ?? null;
}

/** One selected enrollment: start date, monthly fee, discount and the computed first deadline — compact, details on demand. */
export function BillingFields({ draft, onChange, title, subtitle, tried, onRemove }: { draft: BillingDraft; onChange: (d: BillingDraft) => void; title?: string; subtitle?: string; tried?: boolean; onRemove?: () => void }) {
  const { can } = useAuth();
  const money = can("finance.read");
  const { data: rules } = useBillingSettings(money);
  const [discountOpen, setDiscountOpen] = useState(draft.discount.kind !== "none");
  const set = (p: Partial<BillingDraft>) => onChange({ ...draft, ...p });
  const first = money ? firstDue(draft, rules) : null;
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card p-3">
      {(title || onRemove) && <div className="flex items-start justify-between gap-2"><span><b className="text-sm">{title}</b>{subtitle && <span className="block text-xs text-muted-foreground">{subtitle}</span>}</span>{onRemove && <Button type="button" size="sm" variant="ghost" onClick={onRemove}>{tl("Olib tashlash")}</Button>}</div>}
      <div className={cn("grid gap-3", money ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        <Field label={tl("O'qishni boshlash sanasi")} required error={tried && !draft.startDate ? tl("Sanani tanlang") : null}><Input type="date" value={draft.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
        {money && <Field label={tl("Oylik to'lov")} required error={tried && draft.monthlyFee === null ? tl("Summani kiriting") : null}><MoneyInput value={draft.monthlyFee} onChange={(v) => set({ monthlyFee: v })} /></Field>}
        {money && (
          <div className="flex flex-col gap-1.5"><span className="text-[13px] font-semibold">{tl("Birinchi to'lov muddati")}</span>
            <span className="flex min-h-9 flex-col justify-center rounded-md bg-muted px-3 py-1 text-[13px]">{first ? <><b className="num">{fmt.date(first.dueDate)} · {fmt.money(first.amount)}</b>{first.deadline !== first.dueDate && <span className="text-xs text-muted-foreground">{tl("kechiktirmay {0} gacha", fmt.date(first.deadline))}</span>}</> : "—"}</span>
          </div>
        )}
      </div>
      {money && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          {!discountOpen ? <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setDiscountOpen(true)}>{tl("+ Chegirma qo'shish")}</button> : <span className="font-semibold">{tl("Chegirma")}</span>}
          <span className="text-muted-foreground">{tl("To'lov tartibi:")}{" "}</span>
          <Segmented<BillingMode> label={tl("To'lov tartibi")} value={draft.mode} onChange={(mode) => set({ mode })} options={[{ value: "enrollment", label: tl("Yozilgan kun") }, { value: "calendar", label: tl("Kalendar oy") }]} />
          {rules && draft.startDate && <span className="basis-full text-xs text-muted-foreground">{scheduleText(draft.mode, draft.startDate, rules)}{first?.prorated && tl(" · birinchi oy qolgan kunlar uchun hisoblandi")}</span>}
        </div>
      )}
      {money && discountOpen && <DiscountEditor value={draft.discount} onChange={(d) => set({ discount: d })} fee={draft.monthlyFee ?? 0} error={tried && draft.discount.kind !== "none" && !draft.discount.reason.trim() ? tl("Sababini yozing") : null} />}
    </div>
  );
}
export function EnrollDialog({ open, onClose, studentId, exclude }: { open: boolean; onClose: () => void; studentId: string; exclude: string[] }) {
  const { can } = useAuth();
  const money = can("finance.read");
  const { data: groups = [] } = useGroups();
  const { data: courses = [] } = useCourses();
  const { data: rules } = useBillingSettings(money);
  const [draft, setDraft] = useState<BillingDraft | null>(null);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (open) { setDraft(null); setTried(false); } }, [open]);
  const m = useApiMutation((d: BillingDraft) => api.enrollments.create(studentId, toInput(d, money)), { invalidate: ["students", "enrollments", "groups", ...MONEY], success: tl("Kursga yozildi"), onSuccess: onClose });
  const pickGroup = (id: string) => { const g = groups.find((x) => x.id === id)!; setDraft(draftFor(g, courses.find((c) => c.id === g.courseId)?.monthlyFee, rules?.defaultMode ?? "enrollment")); };
  return (
    <Modal open={open} onClose={onClose} title={tl("Yangi kursga yozish")} description={tl("O'quvchi bir vaqtda bir nechta kursda o'qishi mumkin. Har bir kursning o'z boshlanish sanasi va to'lovi bor.")}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button disabled={!draft || m.isPending} onClick={() => { setTried(true); if (draft && !draftInvalid(draft, money)) m.mutate(draft); }}>{m.isPending && <Spinner />}{tl("Yozish")}</Button></>}>
      <div className="max-h-[36vh] overflow-y-auto"><GroupPicker groups={groups.filter((g) => !exclude.includes(g.id))} selected={draft ? [draft.groupId] : []} onToggle={pickGroup} /></div>
      {draft && <BillingFields draft={draft} onChange={setDraft} tried={tried} />}
    </Modal>
  );
}

export function TransferDialog({ open, onClose, enrollment }: { open: boolean; onClose: () => void; enrollment: { id: string; courseId: string; groupId: string; studentName: string; branchId?: string } | null }) {
  const { can } = useAuth();
  const money = can("finance.read");
  const { data: groups = [] } = useGroups();
  const { data: courses = [] } = useCourses();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [scope, setScope] = useState<"same" | "other">("same");
  const [fee, setFee] = useState<number | null>(null);
  useEffect(() => { if (open) { setGroupId(null); setDate(todayIso()); setScope("same"); } }, [open]);
  const target = groups.find((g) => g.id === groupId);
  const otherCourse = !!target && !!enrollment && target.courseId !== enrollment.courseId;
  useEffect(() => { if (target) setFee(courses.find((c) => c.id === target.courseId)?.monthlyFee ?? null); }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useApiMutation(() => api.enrollments.transfer(enrollment!.id, { groupId: groupId!, date, ...(otherCourse && money && fee !== null ? { monthlyFee: fee } : {}) }),
    { invalidate: ["students", "enrollments", "groups", ...MONEY], success: otherCourse ? tl("Boshqa kursga ko'chirildi") : tl("O'quvchi ko'chirildi"), onSuccess: onClose });
  const options = groups.filter((g) => enrollment && g.id !== enrollment.groupId && (scope === "same" ? g.courseId === enrollment.courseId : g.courseId !== enrollment.courseId));
  return (
    <Modal open={open && !!enrollment} onClose={onClose} title={tl("{0}ni boshqa guruhga ko'chirish", enrollment?.studentName ?? "")}
      description={scope === "same" ? tl("Shu kursning boshqa guruhi. To'lov sharti, davomat va baholar o'zgarmaydi.") : tl("Boshqa kurs: eski yozilish ko'chirish sanasidan bir kun oldin tugaydi, yangi kurs o'z narxi bilan boshlanadi. Qarz yoki avans saqlanadi.")}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button disabled={!groupId || m.isPending} onClick={() => m.mutate(undefined)}>{m.isPending && <Spinner />}{tl("Ko'chirish")}</Button></>}>
      <Segmented<"same" | "other"> label={tl("Qayerga")} value={scope} onChange={(v) => { setScope(v); setGroupId(null); }} options={[{ value: "same", label: tl("Shu kurs ichida") }, { value: "other", label: tl("Boshqa kursga") }]} />
      <div className="max-h-[36vh] overflow-y-auto"><GroupPicker groups={options} selected={groupId ? [groupId] : []} onToggle={setGroupId} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl("Qaysi sanadan")}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {otherCourse && money && <Field label={tl("Yangi kurs oylik to'lovi")}><MoneyInput value={fee} onChange={setFee} /></Field>}
      </div>
    </Modal>
  );
}

const STATUS_COPY: Record<"frozen" | "active" | "terminated", { title: string; label: string; reason?: string; destructive?: boolean; success: string; note: string }> = tmap({
  frozen: { title: "Yozilishni muzlatish", label: "Muzlatish", reason: "Sabab (masalan, kasallik, safar)", success: "Muzlatildi", note: "Muzlatilgan davrda boshlanadigan oylar uchun to'lov sozlamaga ko'ra hisoblanmaydi." },
  active: { title: "O'qishni davom ettirish", label: "Davom ettirish", success: "O'qish davom ettirildi", note: "Keyingi oydan to'lov yana hisoblanadi." },
  terminated: { title: "Yozilishni to'xtatish", label: "To'xtatish", reason: "Sabab", destructive: true, success: "Yozilish to'xtatildi", note: "Bugundan keyin boshlanadigan oylar uchun to'lov hisoblanmaydi. Mavjud qarz saqlanadi." },
}, ["title","label","reason","success","note"]);
export function StatusDialog({ target, onClose }: { target: { id: string; status: Exclude<EnrollmentStatus, "completed">; label: string } | null; onClose: () => void }) {
  const { can } = useAuth();
  const m = useApiMutation((v: { reason: string }) => api.enrollments.setStatus(target!.id, target!.status, v.reason), { invalidate: ["students", "enrollments", "groups", ...MONEY], success: () => STATUS_COPY[target!.status].success, onSuccess: onClose });
  const copy = target ? STATUS_COPY[target.status] : STATUS_COPY.frozen;
  return (
    <ConfirmDialog open={!!target} onClose={onClose} title={copy.title} description={<>{target?.label}{can("finance.read") && <span className="mt-1 block">{copy.note}</span>}</>} confirmLabel={copy.label} destructive={copy.destructive}
      reason={copy.reason ? { label: copy.reason } : undefined} pending={m.isPending} onConfirm={(reason) => m.mutate({ reason })} />
  );
}
