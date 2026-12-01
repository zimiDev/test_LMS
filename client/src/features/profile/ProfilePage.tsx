import { useState } from "react";
import { api } from "@/api/endpoints";
import { useApiMutation } from "@/api/hooks";
import { useAuth, useSession } from "@/app/auth";
import { ROLE_LABEL, ROLE_SCOPE } from "@/app/permissions";
import { toggleTheme, useTheme } from "@/app/theme";
import { Field, Page, PageHeader, Panel, Spinner } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export default function ProfilePage() {
  const { user } = useSession();
  const { logout } = useAuth();
  const theme = useTheme();
  const [f, setF] = useState({ current: "", next: "", repeat: "" });
  const mismatch = !!f.repeat && f.next !== f.repeat;
  const m = useApiMutation(() => api.auth.changePassword(f.current, f.next), { invalidate: [], success: "Parol o'zgartirildi", onSuccess: () => setF({ current: "", next: "", repeat: "" }) });
  return (
    <Page className="max-w-2xl">
      <PageHeader title="Profil" />
      <Panel bodyClassName="p-4">
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2.5">
          <dt className="text-muted-foreground">F.I.Sh.</dt><dd className="font-semibold">{user.fullName}</dd>
          <dt className="text-muted-foreground">Login</dt><dd className="num">{user.username}</dd>
          <dt className="text-muted-foreground">Rol</dt><dd>{ROLE_LABEL[user.role]} · <span className="text-muted-foreground">{ROLE_SCOPE[user.role]}</span></dd>
        </dl>
      </Panel>
      <Panel title="Parolni almashtirish" bodyClassName="flex flex-col gap-3 p-4">
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate(undefined); }}>
          <Field label="Joriy parol" htmlFor="cur"><Input id="cur" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
          <Field label="Yangi parol" htmlFor="new" hint="Kamida 8 belgi"><Input id="new" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
          <Field label="Yangi parolni takrorlang" htmlFor="rep" error={mismatch ? "Parollar mos emas" : null}><Input id="rep" type="password" autoComplete="new-password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} /></Field>
          <div><Button type="submit" disabled={!f.current || f.next.length < 8 || mismatch || m.isPending}>{m.isPending && <Spinner />}Saqlash</Button></div>
        </form>
      </Panel>
      <Panel title="Ko'rinish" bodyClassName="p-4"><label className="flex items-center gap-3 font-semibold"><Switch checked={theme === "dark"} onCheckedChange={toggleTheme} />Qorong'i rejim</label></Panel>
      <div><Button variant="outline" className="text-destructive" onClick={logout}>Tizimdan chiqish</Button></div>
    </Page>
  );
}
