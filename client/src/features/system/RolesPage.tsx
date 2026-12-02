import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { DEFAULT_ROLE_PERMISSIONS, FINANCE_LOCKED, LOCKED_GRANTS, PERMISSIONS, ROLE_LABEL, ROLE_SCOPE, ROLES, isFinance, type Permission, type Role } from "@/app/permissions";
import { ErrorState, Page, PageHeader, PageLoading, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import { tl, tmap } from "@/lib/i18n";
const GROUPS: { title: string; keys: Permission[] }[] = tmap([
  { title: "O'quv jarayoni", keys: ["students.read", "students.write", "enrollments.write", "academic.read", "groups.write", "teachers.write", "rooms.write", "courses.write", "lessons.write", "lessons.content", "attendance.write", "grades.write"] },
  { title: "Hisobotlar", keys: ["reports.branch", "reports.network", "reports.teacher", "reports.self"] },
  { title: "Moliya", keys: ["finance.read", "payments.write", "payments.correct", "paymentMethods.manage", "billing.manage", "accounting.export", "accounting.approve"] },
  { title: "Boshqaruv", keys: ["users.manage", "roles.manage", "branches.manage", "settings.manage", "audit.read"] },
], ["title"]);

export default function RolesPage() {
  const roles = useApi(["roles"], api.system.roles);
  const [draft, setDraft] = useState<Record<Role, Permission[]> | null>(null);
  useEffect(() => { if (roles.data) setDraft(roles.data); }, [roles.data]);
  const save = useApiMutation((role: Role) => api.system.setRole(role, draft![role]), { invalidate: ["roles", "audit"], success: (_r, role) => tl("{0} huquqlari saqlandi", ROLE_LABEL[role]) });
  if (roles.error) return <Page><ErrorState error={roles.error} onRetry={() => roles.refetch()} /></Page>;
  if (!draft || !roles.data) return <PageLoading />;
  const toggle = (role: Role, p: Permission) => setDraft((d) => ({ ...d!, [role]: d![role].includes(p) ? d![role].filter((x) => x !== p) : [...d![role], p] }));
  const changed = (role: Role) => [...draft[role]].sort().join() !== [...roles.data![role]].sort().join();
  const locked = (role: Role, p: Permission) => (FINANCE_LOCKED.includes(role) && isFinance(p) ? tl("Menejer va ustoz moliyani ko'rmaydi (qoida)") : LOCKED_GRANTS[role]?.includes(p) ? tl("Direktordan olib bo'lmaydi") : null);
  return (
    <Page>
      <PageHeader back={{ href: "/settings", label: tl("Sozlamalar") }} title={tl("Rollar va huquqlar")} subtitle={tl("Har bir rol nimani ko'rishi va qilishi mumkin. O'zgarish foydalanuvchi keyingi safar kirganda kuchga kiradi.")} />
      <p className="rounded-md bg-accent px-4 py-3 text-[13px] text-foreground">{tl("Bu sozlamalar interfeysni boshqaradi. Haqiqiy ruxsat tekshiruvi markaziy backend ulanganda serverda ham bajariladi. Qulf belgisi — biznes qoidasi bilan o'zgarmaydigan huquq.")}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        {ROLES.map((role) => (
          <Panel key={role} title={ROLE_LABEL[role]} actions={<span className="text-xs text-muted-foreground">{ROLE_SCOPE[role]}</span>} bodyClassName="flex flex-col gap-3 p-4">
            {GROUPS.map((g) => (
              <fieldset key={g.title} className="flex flex-col gap-0.5">
                <legend className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{g.title}</legend>
                {g.keys.map((p) => {
                  const lock = locked(role, p);
                  return (
                    <label key={p} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-muted" title={lock ?? undefined}>
                      <Checkbox checked={draft[role].includes(p) && !(FINANCE_LOCKED.includes(role) && isFinance(p))} onCheckedChange={() => toggle(role, p)} disabled={!!lock} />
                      <span className="flex-1">{PERMISSIONS[p]}</span>
                      {lock ? <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label={lock} /> : DEFAULT_ROLE_PERMISSIONS[role].includes(p) && <span className="text-[11px] text-muted-foreground">{tl("standart")}</span>}
                    </label>
                  );
                })}
              </fieldset>
            ))}
            <div className="flex gap-2">
              <Button size="sm" disabled={!changed(role) || save.isPending} onClick={() => save.mutate(role)}>{tl("Saqlash")}</Button>
              <Button size="sm" variant="ghost" disabled={[...draft[role]].sort().join() === [...DEFAULT_ROLE_PERMISSIONS[role]].sort().join()} onClick={() => setDraft((d) => ({ ...d!, [role]: [...DEFAULT_ROLE_PERMISSIONS[role]] }))}>{tl("Standartga qaytarish")}</Button>
            </div>
          </Panel>
        ))}
      </div>
    </Page>
  );
}
