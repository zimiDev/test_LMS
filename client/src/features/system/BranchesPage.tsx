import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Branch, WorkingHours } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApiMutation } from "@/api/hooks";
import { DataTable, Field, Modal, Page, PageHeader, Panel, RowLink, Spinner, WEEKDAYS, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useBranches } from "@/features/shared/refs";
import { cn } from "@/lib/utils";

const hoursText = (h: WorkingHours) => `${h.days.map((d) => WEEKDAYS[d - 1]).join(", ")} · ${h.start}–${h.end}`;

export default function BranchesPage() {
  const branches = useBranches();
  const [edit, setEdit] = useState<Branch | null | undefined>(undefined);
  const columns: Column<Branch>[] = [
    { key: "n", header: "Filial", cell: (b) => <span><RowLink onClick={() => setEdit(b)}>{b.name}</RowLink><span className="block text-xs text-muted-foreground">Kod: {b.code}</span></span>, sortValue: (b) => b.name },
    { key: "a", header: "Manzil", cell: (b) => b.address || "—" },
    { key: "h", header: "Ish vaqti", cell: (b) => <span className="num text-[13px]">{hoursText(b.workingHours)}</span> },
    { key: "s", header: "Holat", cell: (b) => <Badge variant={b.active ? "success" : "secondary"}>{b.active ? "Faol" : "Nofaol"}</Badge> },
  ];
  return (
    <Page>
      <PageHeader back={{ href: "/settings", label: "Sozlamalar" }} title="Filiallar va ish vaqti" subtitle="Ish vaqtidan tashqarida yoki dam olish kunida dars qo'yib bo'lmaydi — jadval buni avtomatik tekshiradi." actions={<Button onClick={() => setEdit(null)}><Plus />Yangi filial</Button>} />
      <Panel><DataTable caption="Filiallar" columns={columns} rows={branches.data} loading={branches.isLoading} error={branches.error} rowKey={(b) => b.id} onRowClick={setEdit} /></Panel>
      <BranchForm branch={edit} onClose={() => setEdit(undefined)} />
    </Page>
  );
}

const BLANK = { code: "", name: "", address: "", active: true, workingHours: { start: "08:00", end: "21:00", days: [1, 2, 3, 4, 5, 6] } };
function BranchForm({ branch, onClose }: { branch: Branch | null | undefined; onClose: () => void }) {
  const open = branch !== undefined;
  const [f, setF] = useState(BLANK);
  const [tried, setTried] = useState(false);
  useEffect(() => { if (open) { setF(branch ? { code: branch.code, name: branch.name, address: branch.address, active: branch.active, workingHours: branch.workingHours } : BLANK); setTried(false); } }, [open, branch]);
  const save = useApiMutation(() => (branch ? api.branches.update(branch.id, f) : api.branches.create(f)), { invalidate: ["branches", "audit", "lessons"], success: "Saqlandi", onSuccess: onClose });
  const wh = f.workingHours;
  const errors = { name: !f.name.trim() ? "Nomini kiriting" : null, code: !/^[A-Za-z]{2,5}$/.test(f.code) ? "2–5 lotin harfi (masalan, CHI)" : null, hours: wh.start >= wh.end ? "Boshlanish tugashdan oldin bo'lsin" : !wh.days.length ? "Kamida bitta kun" : null };
  const toggleDay = (d: number) => setF({ ...f, workingHours: { ...wh, days: wh.days.includes(d) ? wh.days.filter((x) => x !== d) : [...wh.days, d].sort() } });
  return (
    <Modal open={open} onClose={onClose} title={branch ? branch.name : "Yangi filial"} description="Filial kodi hisobotlarda va Excel fayllarda filialni aniqlash uchun ishlatiladi."
      footer={<><Button variant="outline" onClick={onClose}>Bekor qilish</Button><Button disabled={save.isPending} onClick={() => { setTried(true); if (!Object.values(errors).some(Boolean)) save.mutate(undefined); }}>{save.isPending && <Spinner />}Saqlash</Button></>}>
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Nomi" required error={tried ? errors.name : null}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Kod" required error={tried ? errors.code : null}><Input value={f.code} disabled={!!branch} maxLength={5} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
      </div>
      <Field label="Manzil"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="Ish kunlari" group error={tried ? errors.hours : null}>
        <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((d, i) => <button key={d} type="button" aria-pressed={wh.days.includes(i + 1)} onClick={() => toggleDay(i + 1)} className={cn("h-9 w-11 rounded-md border border-input text-[13px] font-semibold", wh.days.includes(i + 1) && "border-2 border-primary bg-accent text-accent-foreground")}>{d}</button>)}</div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ochiladi"><Input type="time" value={wh.start} onChange={(e) => setF({ ...f, workingHours: { ...wh, start: e.target.value } })} /></Field>
        <Field label="Yopiladi"><Input type="time" value={wh.end} onChange={(e) => setF({ ...f, workingHours: { ...wh, end: e.target.value } })} /></Field>
      </div>
      <label className="flex items-center gap-3 text-[13px] font-semibold"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />Faol</label>
    </Modal>
  );
}
