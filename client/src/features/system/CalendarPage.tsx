import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Holiday } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ConfirmDialog, DataTable, Field, FilterSelect, Modal, Page, PageHeader, Panel, Spinner, fmt, todayIso, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBranches } from "@/features/shared/refs";

export default function CalendarPage() {
  const list = useApi(["holidays"], api.holidays.list);
  const { data: branches = [] } = useBranches();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Holiday | null>(null);
  const [past, setPast] = useState(false);
  const remove = useApiMutation(() => api.holidays.remove(removing!.id), { invalidate: ["holidays", "lessons", "audit"], success: (r) => `O'chirildi · ${r.lessonsRestored} ta dars tiklandi`, onSuccess: () => setRemoving(null) });
  const rows = (list.data ?? []).filter((h) => past || h.date >= todayIso());
  const columns: Column<Holiday>[] = [
    { key: "d", header: "Sana", cell: (h) => <span><b>{fmt.weekdayFirst(h.date)}</b><span className="num block text-xs text-muted-foreground">{fmt.date(h.date)}</span></span>, sortValue: (h) => h.date },
    { key: "n", header: "Nomi", cell: (h) => h.name },
    { key: "b", header: "Qayerda", cell: (h) => (h.branchId ? branches.find((b) => b.id === h.branchId)?.name ?? "—" : "Barcha filiallar") },
    { key: "x", header: <span className="sr-only">Amal</span>, align: "right", cell: (h) => <Button size="sm" variant="ghost" onClick={() => setRemoving(h)} aria-label={`${h.name} — o'chirish`}><Trash2 />O'chirish</Button> },
  ];
  return (
    <Page className="max-w-4xl">
      <PageHeader back={{ href: "/settings", label: "Sozlamalar" }} title="Bayram va dam olish kunlari" subtitle="Bayram qo'shilsa, o'sha kungi rejadagi darslar avtomatik bekor qilinadi va jadvalda ko'rinadi. O'chirilsa — darslar qayta tiklanadi."
        actions={<Button onClick={() => setAdding(true)}><Plus />Bayram qo'shish</Button>} />
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />O'tgan sanalarni ham ko'rsatish</label>
      <Panel><DataTable caption="Bayram kunlari" columns={columns} rows={list.data ? rows : undefined} loading={list.isLoading} error={list.error} rowKey={(h) => h.id} /></Panel>
      <HolidayForm open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} title="Bayramni o'chirish" description={removing ? `${fmt.date(removing.date)} · ${removing.name}. Shu sabab bilan bekor qilingan darslar qayta tiklanadi (to'qnashuv bo'lmasa).` : undefined} confirmLabel="O'chirish" destructive pending={remove.isPending} onConfirm={() => remove.mutate(undefined)} />
    </Page>
  );
}

function HolidayForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState({ date: todayIso(), name: "", branchId: "" });
  const save = useApiMutation(() => api.holidays.create({ date: f.date, name: f.name.trim(), branchId: f.branchId || null }), { invalidate: ["holidays", "lessons", "audit"], success: (r) => `Qo'shildi · ${r.lessonsCancelled} ta dars bekor qilindi`, onSuccess: () => { setF({ date: todayIso(), name: "", branchId: "" }); onClose(); } });
  return (
    <Modal open={open} onClose={onClose} title="Bayram yoki dam olish kuni" footer={<><Button variant="outline" onClick={onClose}>Bekor qilish</Button><Button disabled={!f.date || !f.name.trim() || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}Qo'shish</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sana" required><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Qayerda"><FilterSelect label="Filial" className="w-full" value={f.branchId} onChange={(v) => setF({ ...f, branchId: v })} allLabel="Barcha filiallar" options={branches.map((b) => ({ value: b.id, label: b.name }))} /></Field>
      </div>
      <Field label="Nomi" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Masalan: Ramazon hayiti" /></Field>
    </Modal>
  );
}
