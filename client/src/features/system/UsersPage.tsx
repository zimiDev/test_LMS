import { useEffect, useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import type { User } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { ROLE_LABEL, ROLES, type Role } from "@/app/permissions";
import { DataTable, Field, FilterSelect, Modal, Page, PageHeader, Panel, RowLink, SearchInput, Spinner, Toolbar, fmt, useUrlState, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useBranches } from "@/features/shared/refs";

import { tl } from "@/lib/i18n";
const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }));
const NEEDS_BRANCH: Role[] = ["admin", "teacher", "student"];

export default function UsersPage() {
  const [state, setState] = useUrlState({ q: "", role: "" });
  const users = useApi(["users", state.role], () => api.system.users({ role: state.role }));
  const { data: branches = [] } = useBranches();
  const [edit, setEdit] = useState<User | null | undefined>(undefined);
  const [secret, setSecret] = useState<{ user: string; password: string } | null>(null);
  const reset = useApiMutation((u: User) => api.system.resetPassword(u.id), { invalidate: ["audit"], onSuccess: (r, u) => setSecret({ user: u.username, password: r.temporaryPassword }) });
  const q = state.q.toLowerCase();
  const branch = (id: string | null) => (id ? branches.find((b) => b.id === id)?.name ?? "—" : tl("Barcha"));
  const columns: Column<User>[] = [
    { key: "n", header: tl("Foydalanuvchi"), cell: (u) => <span><RowLink onClick={() => setEdit(u)}>{u.fullName}</RowLink><span className="block text-xs text-muted-foreground">{u.username}</span></span>, sortValue: (u) => u.fullName },
    { key: "r", header: tl("Rol"), cell: (u) => ROLE_LABEL[u.role], sortValue: (u) => u.role },
    { key: "b", header: tl("Filial"), cell: (u) => branch(u.branchId) },
    { key: "l", header: tl("Oxirgi kirish"), cell: (u) => (u.lastLoginAt ? `${fmt.date(u.lastLoginAt)} ${u.lastLoginAt.slice(11, 16)}` : <span className="text-muted-foreground">—</span>), sortValue: (u) => u.lastLoginAt ?? "" },
    { key: "s", header: tl("Holat"), cell: (u) => <Badge variant={u.active ? "success" : "secondary"}>{u.active ? tl("Faol") : tl("Bloklangan")}</Badge> },
    { key: "x", header: <span className="sr-only">{tl("Amal")}</span>, align: "right", cell: (u) => <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); reset.mutate(u); }}><KeyRound />{tl("Parolni tiklash")}</Button> },
  ];
  return (
    <Page>
      <PageHeader back={{ href: "/settings", label: tl("Sozlamalar") }} title={tl("Xodimlar va kirish")} subtitle={tl("Hisoblar, rollar va filialga biriktirish")} actions={<Button onClick={() => setEdit(null)}><Plus />{tl("Yangi foydalanuvchi")}</Button>} />
      <Toolbar><SearchInput value={state.q} onChange={(v) => setState({ q: v })} placeholder={tl("Ism yoki login")} /><FilterSelect label={tl("Rol")} value={state.role} onChange={(v) => setState({ role: v })} allLabel={tl("Barcha rollar")} options={ROLE_OPTIONS} /></Toolbar>
      <Panel><DataTable caption={tl("Foydalanuvchilar")} columns={columns} rows={users.data?.filter((u) => !q || `${u.fullName} ${u.username}`.toLowerCase().includes(q))} loading={users.isLoading} error={users.error} onRetry={() => users.refetch()} rowKey={(u) => u.id} onRowClick={setEdit} /></Panel>
      <UserForm user={edit} onClose={() => setEdit(undefined)} onCreated={(user, password) => setSecret({ user, password })} />
      <Modal open={!!secret} onClose={() => setSecret(null)} title={tl("Vaqtinchalik parol")} description={tl("Parolni foydalanuvchiga xavfsiz yo'l bilan bering. U yana ko'rsatilmaydi.")} footer={<Button onClick={() => setSecret(null)}>{tl("Tayyor")}</Button>}>
        <dl className="grid grid-cols-[100px_1fr] gap-2"><dt className="text-muted-foreground">{tl("Login")}</dt><dd className="num font-semibold">{secret?.user}</dd><dt className="text-muted-foreground">{tl("Parol")}</dt><dd className="num font-semibold">{secret?.password}</dd></dl>
      </Modal>
    </Page>
  );
}

function UserForm({ user, onClose, onCreated }: { user: User | null | undefined; onClose: () => void; onCreated: (username: string, password: string) => void }) {
  const open = user !== undefined;
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState({ username: "", fullName: "", role: "admin" as Role, branchId: "" as string | null, email: "", active: true });
  useEffect(() => { if (open) setF(user ? { username: user.username, fullName: user.fullName, role: user.role, branchId: user.branchId ?? "", email: user.email, active: user.active } : { username: "", fullName: "", role: "admin", branchId: "", email: "", active: true }); }, [open, user]);
  const payload = { ...f, branchId: f.branchId || null };
  const save = useApiMutation(() => (user ? api.system.updateUser(user.id, payload).then(() => null) : api.system.createUser({ ...payload, personId: null })),
    { invalidate: ["users", "audit", "dashboards"], success: user ? tl("Saqlandi") : tl("Foydalanuvchi yaratildi"), onSuccess: (r) => { onClose(); if (r) onCreated(r.user.username, r.temporaryPassword); } });
  const branchRequired = NEEDS_BRANCH.includes(f.role);
  return (
    <Modal open={open} onClose={onClose} title={user ? user.fullName : tl("Yangi foydalanuvchi")} description={tl("Ustoz va o'quvchi hisoblari odatda ularning profilidan avtomatik yaratiladi.")}
      footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button disabled={!f.username || !f.fullName || (branchRequired && !f.branchId) || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}{tl("Saqlash")}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tl("F.I.Sh.")} required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label={tl("Login")} required><Input value={f.username} disabled={!!user} onChange={(e) => setF({ ...f, username: e.target.value.trim() })} /></Field>
        <Field label={tl("Rol")} required><FilterSelect label={tl("Rol")} className="w-full" value={f.role} onChange={(v) => setF({ ...f, role: (v || "admin") as Role })} options={ROLE_OPTIONS} /></Field>
        <Field label={tl("Filial")} required={branchRequired} hint={branchRequired ? tl("Bu rol faqat o'z filiali ma'lumotlarini ko'radi") : tl("Direktor va menejer barcha filiallarni ko'radi")}>
          <FilterSelect label={tl("Filial")} className="w-full" value={f.branchId ?? ""} onChange={(v) => setF({ ...f, branchId: v })} allLabel={tl("Filialsiz")} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        </Field>
        <Field label={tl("Email")} className="sm:col-span-2"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      </div>
      {user && <label className="flex items-center gap-3 text-[13px] font-semibold"><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} />{tl("Hisob faol (o'chirilsa — tizimga kira olmaydi)")}</label>}
    </Modal>
  );
}
