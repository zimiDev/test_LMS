import { useEffect, useState } from "react";
import type { SystemSettings } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { API_BASE_URL, USING_MOCK_API } from "@/api/client";
import { ErrorState, Field, Page, PageHeader, PageLoading, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { tl } from "@/lib/i18n";
export default function SettingsPage() {
  const settings = useApi(["settings"], api.system.settings);
  const [f, setF] = useState<SystemSettings | null>(null);
  useEffect(() => { if (settings.data) setF(settings.data); }, [settings.data]);
  const save = useApiMutation(() => api.system.saveSettings(f!), { invalidate: ["settings", "audit"], success: tl("Sozlamalar saqlandi") });
  if (settings.error) return <Page><ErrorState error={settings.error} onRetry={() => settings.refetch()} /></Page>;
  if (!f) return <PageLoading />;
  const num = (k: keyof SystemSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) });
  return (
    <Page className="max-w-3xl">
      <PageHeader back={{ href: "/settings", label: tl("Sozlamalar") }} title={tl("Umumiy sozlamalar")} />
      <Panel title={tl("Tashkilot va o'quv yili")} bodyClassName="grid gap-3 p-4 sm:grid-cols-2">
        <Field label={tl("Tashkilot nomi")}><Input value={f.organizationName} onChange={(e) => setF({ ...f, organizationName: e.target.value })} /></Field>
        <Field label={tl("O'quv yili")}><Input value={f.academicYear} onChange={(e) => setF({ ...f, academicYear: e.target.value })} /></Field>
      </Panel>
      <Panel title={tl("O'quv jarayoni qoidalari")} bodyClassName="grid gap-3 p-4 sm:grid-cols-2">
        <Field label={tl("Baholash shkalasi (maksimal ball)")}><Input type="number" min={5} max={100} value={f.gradeScale} onChange={num("gradeScale")} /></Field>
        <Field label={tl("Davomatni tahrirlash muddati (kun)")} hint={tl("Dars kunidan keyin necha kun ichida o'zgartirish mumkin")}><Input type="number" min={0} max={60} value={f.attendanceEditDays} onChange={num("attendanceEditDays")} /></Field>
        <Field label={tl("Standart dars davomiyligi (daqiqa)")}><Input type="number" min={30} step={15} value={f.defaultLessonMinutes} onChange={num("defaultLessonMinutes")} /></Field>
        <Field label={tl("Sessiya muddati (daqiqa)")}><Input type="number" min={15} value={f.sessionTimeoutMinutes} onChange={num("sessionTimeoutMinutes")} /></Field>
      </Panel>
      <Panel title={tl("Integratsiyalar")} bodyClassName="flex flex-col gap-3 p-4 text-[13px]">
        <p>{tl("API manzili:")}{" "}<b className="num">{USING_MOCK_API ? tl("Mock API (brauzer ichida)") : API_BASE_URL}</b></p>
        <p className="text-muted-foreground">{tl("Markaziy backend (FastAPI) manzili")}{" "}<code>VITE_API_BASE_URL</code>{" "}{tl("orqali beriladi. Shartnomalar:")}{" "}<code>{tl("docs/API_CONTRACTS.md")}</code>, <code>docs/openapi.yaml</code>.</p>
        <ul className="divide-y rounded-md border">
          {[[tl("FMS (moliya tizimi)"), tl("To'lovlar, qarzlar va oylik hisobot FMS ga /finance/* va /accounting/* orqali uzatiladi")], [tl("HRM (xodimlar)"), tl("Ustozlar va xodimlar ro'yxati /teachers, /users orqali")], [tl("Executive Dashboard"), tl("Filiallar bo'yicha ko'rsatkichlar /reports/network va /finance/summary orqali")]].map(([name, text]) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span><b>{name}</b><span className="block text-xs text-muted-foreground">{text}</span></span><span className="rounded-sm bg-muted px-2 py-0.5 text-xs font-semibold">{tl("Backend ulanganda")}</span></li>
          ))}
        </ul>
      </Panel>
      <div><Button onClick={() => save.mutate(undefined)} disabled={save.isPending}>{tl("Saqlash")}</Button></div>
    </Page>
  );
}
