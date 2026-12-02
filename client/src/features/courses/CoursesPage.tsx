import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink, FileText, Link2, Plus } from "lucide-react";
import type { Course, CourseRow } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, Drawer, EmptyState, Field, FilterSelect, Money, MoneyInput, Page, PageHeader, Panel, RowLink, SearchInput, Spinner, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCourses } from "@/features/shared/refs";

import { tl, tlx, tmap } from "@/lib/i18n";
export default function CoursesPage() {
  const { can } = useAuth();
  const [state, setState] = useUrlState({ q: "", id: "", new: "" });
  const courses = useCourses();
  const write = can("courses.write");
  const q = state.q.toLowerCase();
  const columns: Column<CourseRow>[] = [
    { key: "n", header: tl("Kurs"), cell: (c) => <span><RowLink onClick={() => setState({ id: c.id })}>{c.name}</RowLink><span className="block text-xs text-muted-foreground">{c.level}</span></span>, sortValue: (c) => c.name },
    ...(can("finance.read") ? [{ key: "p", header: tl("Oylik narx"), align: "right" as const, cell: (c: CourseRow) => <Money value={c.monthlyFee ?? 0} />, sortValue: (c: CourseRow) => c.monthlyFee ?? 0 }] : []),
    { key: "d", header: tl("Davomiylik"), cell: (c) => tl("{0} oy", c.durationMonths) },
    { key: "l", header: tl("Darslar"), align: "right", cell: (c) => <span className="num">{tlx("{0} ta · {1} daqiqadan", c.totalLessons, c.lessonMinutes)}</span> },
    { key: "g", header: tl("Faol guruhlar"), align: "right", cell: (c) => c.activeGroups, sortValue: (c) => c.activeGroups },
    { key: "s", header: tl("O'quvchilar"), align: "right", cell: (c) => c.activeStudents, sortValue: (c) => c.activeStudents },
    { key: "a", header: tl("Qabul"), cell: (c) => <Badge variant={c.active ? "success" : "secondary"}>{c.active ? tl("Ochiq") : tl("Yopiq")}</Badge> },
  ];
  const current = courses.data?.find((c) => c.id === state.id) ?? null;
  return (
    <Page>
      <PageHeader title={tl("Kurslar")} subtitle={tl("Kurslar katalogi, dars tuzilmasi va o'quv materiallari")} actions={write && <Button onClick={() => setState({ new: "1" })}><Plus />{tl("Yangi kurs")}</Button>} />
      <Toolbar><SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder={tl("Kursni qidirish")} /></Toolbar>
      <Panel><DataTable caption={tl("Kurslar")} columns={columns} rows={courses.data?.filter((c) => !q || c.name.toLowerCase().includes(q))} loading={courses.isLoading} error={courses.error} onRetry={() => courses.refetch()} rowKey={(c) => c.id} onRowClick={(c) => setState({ id: c.id })} selectedKey={state.id} /></Panel>
      <CourseDrawer course={state.new ? null : current} open={!!state.new || !!current} onClose={() => setState({ id: "", new: "" })} write={write} />
    </Page>
  );
}

type Form = Omit<Course, "id" | "priceHistory">;
const BLANK: Form = { name: "", level: "", description: "", durationMonths: 9, totalLessons: 72, lessonMinutes: 90, active: true, monthlyFee: undefined };
const LEVELS = tmap(["Boshlang'ich", "A1", "A1–A2", "A2", "B1", "B2", "C1", "IELTS", "Maktab dasturi", "Bolalar (7–11 yosh)"]);

function validate(f: Form, money: boolean) {
  const e: Partial<Record<keyof Form, string>> = {};
  if (f.name.trim().length < 3) e.name = tl("Kurs nomini kiriting (kamida 3 ta harf)");
  if (!Number.isInteger(f.durationMonths) || f.durationMonths < 1 || f.durationMonths > 36) e.durationMonths = tl("1 dan 36 oygacha");
  if (!Number.isInteger(f.totalLessons) || f.totalLessons < 1 || f.totalLessons > 500) e.totalLessons = tl("1 dan 500 tagacha");
  if (!f.lessonMinutes) e.lessonMinutes = tl("Dars davomiyligini tanlang");
  if (money && (f.monthlyFee === undefined || f.monthlyFee === null)) e.monthlyFee = tl("Oylik narxni kiriting");
  return e;
}

function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-6 gap-y-3 border-b pb-5 last:border-b-0 sm:grid-cols-[180px_minmax(0,1fr)]">
      <div><h3 className="text-sm font-bold">{title}</h3>{description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}</div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function CourseDrawer({ course, open, onClose, write }: { course: CourseRow | null; open: boolean; onClose: () => void; write: boolean }) {
  const { can } = useAuth();
  const money = can("finance.read");
  const [f, setF] = useState<Form>(BLANK);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (open) { setF(course ? { name: course.name, level: course.level, description: course.description, durationMonths: course.durationMonths, totalLessons: course.totalLessons, lessonMinutes: course.lessonMinutes, active: course.active, monthlyFee: course.monthlyFee } : BLANK); setTried(false); } }, [open, course?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors = validate(f, money);
  const payload = money ? f : (({ monthlyFee: _m, ...rest }) => rest)(f);
  const save = useApiMutation(() => (course ? api.courses.update(course.id, payload) : api.courses.create(payload)), { invalidate: ["courses", "audit"], success: course ? tl("Kurs saqlandi") : tl("Kurs yaratildi"), onSuccess: () => { if (!course) onClose(); } });
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const submit = () => { setTried(true); if (Object.keys(errors).length === 0) save.mutate(undefined); };
  const err = (k: keyof Form) => (tried ? errors[k] : undefined);
  const perWeek = f.durationMonths > 0 ? f.totalLessons / (f.durationMonths * 4.33) : 0;

  if (!write && course) {
    return (
      <Drawer open={open} onClose={onClose} title={course.name} description={tl("{0} faol guruh · {1} o'quvchi", course.activeGroups, course.activeStudents)}>
        <dl className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-2.5">
          <dt className="text-muted-foreground">{tl("Daraja")}</dt><dd>{course.level || "—"}</dd>
          <dt className="text-muted-foreground">{tl("Davomiylik")}</dt><dd>{tl("{0} oy", course.durationMonths)}</dd>
          <dt className="text-muted-foreground">{tl("Darslar")}</dt><dd>{tlx("{0} ta, har biri {1} daqiqa", course.totalLessons, course.lessonMinutes)}</dd>
          <dt className="text-muted-foreground">{tl("Qabul")}</dt><dd>{course.active ? tl("Ochiq") : tl("Yopiq")}</dd>
          {course.monthlyFee !== undefined && <><dt className="text-muted-foreground">{tl("Oylik narx")}</dt><dd><Money value={course.monthlyFee} /></dd></>}
          <dt className="text-muted-foreground">{tl("Tavsif")}</dt><dd>{course.description || "—"}</dd>
        </dl>
        <div className="mt-5"><Materials courseId={course.id} canAdd={false} /></div>
      </Drawer>
    );
  }
  return (
    <Drawer open={open} onClose={onClose} wide title={course ? tl("Kursni tahrirlash") : tl("Yangi kurs")} description={course ? tl("{0} · {1} faol guruh · {2} o'quvchi", course.name, course.activeGroups, course.activeStudents) : tl("Kurs yaratilgandan so'ng unga guruhlar ochiladi.")}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button onClick={submit} disabled={save.isPending}>{save.isPending && <Spinner />}{course ? tl("O'zgarishlarni saqlash") : tl("Kursni yaratish")}</Button></>}>
      <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <FormSection title={tl("Umumiy ma'lumot")} description={tl("O'quvchilar va xodimlar ko'radigan nom va tavsif.")}>
          <Field label={tl("Kurs nomi")} required htmlFor="c-name" error={err("name")}><Input id="c-name" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={tl("Masalan: Ingliz tili (General)")} aria-invalid={!!err("name")} /></Field>
          <Field label={tl("Qisqacha tavsif")} htmlFor="c-desc" hint={tl("1–2 gap: kurs kimga mo'ljallangan va nimani o'rgatadi.")}><Textarea id="c-desc" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        </FormSection>
        <FormSection title={tl("O'quv sozlamalari")} description={tl("Daraja guruhlarni tanlashda va hisobotlarda ko'rinadi.")}>
          <Field label={tl("Daraja")} htmlFor="c-level" hint={tl("Ro'yxatdan tanlang yoki o'zingiz yozing")}>
            <Input id="c-level" list="course-levels" value={f.level} onChange={(e) => set({ level: e.target.value })} placeholder="A1–B1" />
            <datalist id="course-levels">{LEVELS.map((l) => <option key={l} value={l} />)}</datalist>
          </Field>
        </FormSection>
        <FormSection title={tl("Davomiylik va darslar")} description={tl("Yangi guruh jadvali shu qiymatlar asosida tuziladi.")}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={tl("Davomiylik (oy)")} required htmlFor="c-months" error={err("durationMonths")}><Input id="c-months" type="number" inputMode="numeric" min={1} max={36} value={f.durationMonths || ""} onChange={(e) => set({ durationMonths: Number(e.target.value) })} aria-invalid={!!err("durationMonths")} /></Field>
            <Field label={tl("Jami darslar")} required htmlFor="c-total" error={err("totalLessons")}><Input id="c-total" type="number" inputMode="numeric" min={1} value={f.totalLessons || ""} onChange={(e) => set({ totalLessons: Number(e.target.value) })} aria-invalid={!!err("totalLessons")} /></Field>
            <Field label={tl("Bir dars")} required error={err("lessonMinutes")}>
              <FilterSelect label={tl("Bir dars davomiyligi")} className="w-full" value={String(f.lessonMinutes)} onChange={(v) => set({ lessonMinutes: Number(v) })} options={[45, 60, 75, 90, 120].map((m) => ({ value: String(m), label: tl("{0} daqiqa", m) }))} />
            </Field>
          </div>
          {perWeek > 0 && !errors.totalLessons && !errors.durationMonths && <p className="text-xs text-muted-foreground">{tlx("Bu taxminan {0} degani.", <b className="text-foreground">{tl("haftasiga {0} ta dars", perWeek.toFixed(1).replace(".", ","))}</b>)}</p>}
        </FormSection>
        {money && (
          <FormSection title={tl("Narx")} description={tl("Yangi narx faqat bundan keyingi yozilishlarga qo'llanadi. Mavjud o'quvchilar o'z narxida qoladi.")}>
            <Field label={tl("Oylik narx")} required error={err("monthlyFee")}><MoneyInput value={f.monthlyFee ?? null} onChange={(v) => set({ monthlyFee: v ?? undefined })} invalid={!!err("monthlyFee")} /></Field>
            {course?.priceHistory && course.priceHistory.length > 0 && (
              <ul className="text-xs text-muted-foreground">{[...course.priceHistory].reverse().map((h, i) => <li key={i}>{tlx("{0} dan: {1}", fmt.date(h.from), <b className="num text-foreground">{fmt.money(h.fee)}</b>)} · {h.by}</li>)}</ul>
            )}
          </FormSection>
        )}
        <FormSection title={tl("Qabul")} description={tl("Yopiq kursga yangi o'quvchi yozilmaydi; mavjud guruhlar davom etadi.")}>
          <label className="flex items-center justify-between gap-4 rounded-md border px-3 py-2.5">
            <span><b className="block text-sm">{tl("Yangi o'quvchilar qabul qilinadi")}</b><span className="text-xs text-muted-foreground">{f.active ? tl("Ro'yxatga olishda va arizalarda ko'rinadi") : tl("Ro'yxatga olishda ko'rinmaydi")}</span></span>
            <Switch checked={f.active} onCheckedChange={(v) => set({ active: v })} aria-label={tl("Qabul ochiq")} />
          </label>
        </FormSection>
        <FormSection title={tl("O'quv materiallari")} description={tl("O'quvchilar o'z sahifasida ko'radi.")}>
          {course ? <Materials courseId={course.id} canAdd embedded /> : <p className="text-[13px] text-muted-foreground">{tl("Kurs yaratilgandan so'ng material qo'shishingiz mumkin.")}</p>}
        </FormSection>
      </form>
    </Drawer>
  );
}

export function Materials({ courseId, canAdd, embedded }: { courseId: string; canAdd: boolean; embedded?: boolean }) {
  const list = useApi(["materials", courseId], () => api.courses.materials(courseId));
  const [f, setF] = useState({ title: "", url: "" });
  const [tried, setTried] = useState(false);
  const urlOk = /^https?:\/\/\S+\.\S+/.test(f.url);
  const add = useApiMutation(() => api.courses.addMaterial(courseId, { ...f, kind: /\.(pdf|docx?|pptx?|xlsx?)$/i.test(f.url) ? "file" : "link" }), { invalidate: ["materials"], success: tl("Material qo'shildi"), onSuccess: () => { setF({ title: "", url: "" }); setTried(false); } });
  return (
    <section className="flex flex-col gap-2">
      {!embedded && <h3 className="text-[15px] font-bold">{tl("O'quv materiallari")}</h3>}
      {list.data?.length === 0 ? <EmptyState title={tl("Hali material yo'q")} /> : (
        <ul className="divide-y rounded-md border text-[13px]">{list.data?.map((m) => (
          <li key={m.id}><a href={m.url} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 px-3 py-2 hover:bg-muted">
            {m.kind === "file" ? <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> : <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.title}</span><span className="block text-xs text-muted-foreground">{m.kind === "file" ? tl("Fayl") : tl("Havola")} · {fmt.date(m.addedAt)}</span></span>
            <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" aria-label={tl("Yangi oynada ochiladi")} /></a></li>
        ))}</ul>
      )}
      {canAdd && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
          <p className="text-xs font-semibold text-muted-foreground">{tl("Yangi material")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={tl("Nomi")} error={tried && !f.title.trim() ? tl("Nomini kiriting") : null}><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tl("Masalan: Unit 6 — audio")} /></Field>
            <Field label={tl("Havola (URL)")} error={tried && !urlOk ? tl("To'liq havola kiriting: https://…") : null}><Input type="url" inputMode="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
          </div>
          <div><Button type="button" size="sm" variant="outline" disabled={add.isPending} onClick={() => { setTried(true); if (f.title.trim() && urlOk) add.mutate(undefined); }}><Plus />{tl("Qo'shish")}</Button></div>
        </div>
      )}
    </section>
  );
}
