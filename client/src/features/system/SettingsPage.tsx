import { useEffect, useState } from "react";
import type { SystemSettings } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi, useApiMutation } from "@/api/hooks";
import { API_BASE_URL, USING_MOCK_API } from "@/api/client";
import { ErrorState, Field, Page, PageHeader, PageLoading, Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SettingsPage() {
  const settings = useApi(["settings"], api.system.settings);
  const [f, setF] = useState<SystemSettings | null>(null);
  useEffect(() => { if (settings.data) setF(settings.data); }, [settings.data]);
  const save = useApiMutation(() => api.system.saveSettings(f!), { invalidate: ["settings", "audit"], success: "Sozlamalar saqlandi" });
  if (settings.error) return <Page><ErrorState error={settings.error} onRetry={() => settings.refetch()} /></Page>;
  if (!f) return <PageLoading />;
  const num = (k: keyof SystemSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) });
  return (
    <Page className="max-w-3xl">
      <PageHeader back={{ href: "/settings", label: "Sozlamalar" }} title="Umumiy sozlamalar" />
      <Panel title="Tashkilot va o'quv yili" bodyClassName="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Tashkilot nomi"><Input value={f.organizationName} onChange={(e) => setF({ ...f, organizationName: e.target.value })} /></Field>
        <Field label="O'quv yili"><Input value={f.academicYear} onChange={(e) => setF({ ...f, academicYear: e.target.value })} /></Field>
      </Panel>
      <Panel title="O'quv jarayoni qoidalari" bodyClassName="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Baholash shkalasi (maksimal ball)"><Input type="number" min={5} max={100} value={f.gradeScale} onChange={num("gradeScale")} /></Field>
        <Field label="Davomatni tahrirlash muddati (kun)" hint="Dars kunidan keyin necha kun ichida o'zgartirish mumkin"><Input type="number" min={0} max={60} value={f.attendanceEditDays} onChange={num("attendanceEditDays")} /></Field>
        <Field label="Standart dars davomiyligi (daqiqa)"><Input type="number" min={30} step={15} value={f.defaultLessonMinutes} onChange={num("defaultLessonMinutes")} /></Field>
        <Field label="Sessiya muddati (daqiqa)"><Input type="number" min={15} value={f.sessionTimeoutMinutes} onChange={num("sessionTimeoutMinutes")} /></Field>
      </Panel>
      <Panel title="Integratsiyalar" bodyClassName="flex flex-col gap-3 p-4 text-[13px]">
        <p>API manzili: <b className="num">{USING_MOCK_API ? "Mock API (brauzer ichida)" : API_BASE_URL}</b></p>
        <p className="text-muted-foreground">Markaziy backend (FastAPI) manzili <code>VITE_API_BASE_URL</code> orqali beriladi. Shartnomalar: <code>docs/API_CONTRACTS.md</code>, <code>docs/openapi.yaml</code>.</p>
        <ul className="divide-y rounded-md border">
          {[["FMS (moliya tizimi)", "To'lovlar, qarzlar va oylik hisobot FMS ga /finance/* va /accounting/* orqali uzatiladi"], ["HRM (xodimlar)", "Ustozlar va xodimlar ro'yxati /teachers, /users orqali"], ["Executive Dashboard", "Filiallar bo'yicha ko'rsatkichlar /reports/network va /finance/summary orqali"]].map(([name, text]) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span><b>{name}</b><span className="block text-xs text-muted-foreground">{text}</span></span><span className="rounded-sm bg-muted px-2 py-0.5 text-xs font-semibold">Backend ulanganda</span></li>
          ))}
        </ul>
      </Panel>
      <div><Button onClick={() => save.mutate(undefined)} disabled={save.isPending}>Saqlash</Button></div>
    </Page>
  );
}
