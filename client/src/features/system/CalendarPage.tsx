import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Holiday } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, DataTable, Field, FilterSelect, Modal, Page, PageHeader, Panel, Spinner, fmt, todayIso, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches } from "@/features/shared/refs";

import { tl } from "@/lib/i18n";
export default function CalendarPage() {
  const list = useApi(["holidays"], api.holidays.list);
  const { data: branches = [] } = useBranches();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Holiday | null>(null);
  const [past, setPast] = useState(false);
  const remove = useApiMutation(() => api.holidays.remove(removing!.id), { invalidate: ["holidays", "lessons", "audit"], success: (r) => tl("O'chirildi · {0} ta dars tiklandi", r.lessonsRestored), onSuccess: () => setRemoving(null) });
  const rows = (list.data ?? []).filter((h) => past || h.date >= todayIso());
  const columns: Column<Holiday>[] = [
    { key: "d", header: tl("Sana"), cell: (h) => <span><b>{fmt.weekdayFirst(h.date)}</b><span className="num block text-xs text-muted-foreground">{fmt.date(h.date)}</span></span>, sortValue: (h) => h.date },
    { key: "n", header: tl("Nomi"), cell: (h) => h.name },
    { key: "b", header: tl("Qayerda"), cell: (h) => (h.branchId ? branches.find((b) => b.id === h.branchId)?.name ?? "—" : tl("Barcha filiallar")) },
    { key: "x", header: <span className="sr-only">{tl("Amal")}</span>, align: "right", cell: (h) => <Button size="sm" variant="ghost" onClick={() => setRemoving(h)} aria-label={tl("{0} — o'chirish", h.name)}><Trash2 />{tl("O'chirish")}</Button> },
  ];
  return (
    <Page className="max-w-4xl">
      <PageHeader back={{ href: "/settings", label: tl("Sozlamalar") }} title={tl("Bayram va dam olish kunlari")} subtitle={tl("Bayram qo'shilsa, o'sha kungi rejadagi darslar avtomatik bekor qilinadi va jadvalda ko'rinadi. O'chirilsa — darslar qayta tiklanadi.")}
        actions={<Button onClick={() => setAdding(true)}><Plus />{tl("Bayram qo'shish")}</Button>} />
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />{tl("O'tgan sanalarni ham ko'rsatish")}</label>
      <Panel><DataTable caption={tl("Bayram kunlari")} columns={columns} rows={list.data ? rows : undefined} loading={list.isLoading} error={list.error} rowKey={(h) => h.id} /></Panel>
      <HolidayForm open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} title={tl("Bayramni o'chirish")} description={removing ? tl("{0} · {1}. Shu sabab bilan bekor qilingan darslar qayta tiklanadi (to'qnashuv bo'lmasa).", fmt.date(removing.date), removing.name) : undefined} confirmLabel={tl("O'chirish")} destructive pending={remove.isPending} onConfirm={() => remove.mutate(undefined)} />
    </Page>
  );
}

function HolidayForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState({ date: todayIso(), name: "", branchId: "" });
  const save = useApiMutation(() => api.holidays.create({ date: f.date, name: f.name.trim(), branchId: f.branchId || null }), { invalidate: ["holidays", "lessons", "audit"], success: (r) => tl("Qo'shildi · {0} ta dars bekor qilindi", r.lessonsCancelled), onSuccess: () => { setF({ date: todayIso(), name: "", branchId: "" }); onClose(); } });
  return (
    <Modal open={open} onClose={onClose} title={tl("Bayram yoki dam olish kuni")} footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button disabled={!f.date || !f.name.trim() || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}{tl("Qo'shish")}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl("Sana")} required><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label={tl("Qayerda")}><FilterSelect label={tl("Filial")} className="w-full" value={f.branchId} onChange={(v) => setF({ ...f, branchId: v })} allLabel={tl("Barcha filiallar")} options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
      </div>
      <Field label={tl("Nomi")} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tl("Masalan: Ramazon hayiti")} /></Field>
    </Modal>
  );
}
