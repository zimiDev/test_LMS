import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { BillingSettings, PaymentMethod } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { MONEY, useApiMutation } from "@/api/hooks";
import { useAuth } from "@/app/auth";
import { DataTable, ErrorState, Field, Modal, Page, PageHeader, PageLoading, Panel, Segmented, Spinner, fmt, todayIso, type Column } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDaysIso } from "@/domain/billing";
import { useBillingSettings, usePaymentMethods } from "@/features/shared/refs";

import { tl, tlx } from "@/lib/i18n";
function Rule({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-2 border-b px-4 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_280px]">
      <div><b className="block text-sm">{title}</b><p className="text-[13px] text-muted-foreground">{text}</p></div>
      <div>{children}</div>
    </div>
  );
}

export default function BillingPage() {
  const { can } = useAuth();
  return (
    <Page className="max-w-5xl">
      <PageHeader back={{ href: "/settings", label: tl("Sozlamalar") }} title={tl("To'lov qoidalari va usullari")} subtitle={tl("Qarz, muddat va kechikish shu qoidalar asosida avtomatik hisoblanadi. Tasdiqlangan oylik hisobotlar o'zgarmaydi.")} />
      {can("billing.manage") && <Rules />}
      {can("paymentMethods.manage") && <Methods />}
    </Page>
  );
}

function Rules() {
  const settings = useBillingSettings();
  const [f, setF] = useState<BillingSettings | null>(null);
  useEffect(() => { if (settings.data) setF(settings.data); }, [settings.data]);
  const save = useApiMutation(() => api.finance.saveSettings(f!), { invalidate: ["billing", "audit", ...MONEY], success: tl("To'lov qoidalari saqlandi — barcha qarzlar qayta hisoblandi") });
  if (settings.error) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;
  if (!f) return <PageLoading />;
  const changed = JSON.stringify(f) !== JSON.stringify(settings.data);
  const num = (k: keyof BillingSettings, min: number, max: number) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Math.max(min, Math.min(max, Number(e.target.value.replace(/\D/g, "")) || 0)) });
  const example = todayIso().slice(0, 8) + String(f.calendarDueDay).padStart(2, "0");
  return (
    <Panel title={tl("To'lov qoidalari")} actions={<Button size="sm" disabled={!changed || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending && <Spinner />}{tl("Saqlash")}</Button>}>
      <Rule title={tl("Yangi yozilishlar uchun to'lov tartibi")} text={<>{tl("\"Yozilgan kun bo'yicha\": 12-sanada boshlagan o'quvchi har oy 12-sanada to'laydi. \"Kalendar oy bo'yicha\": hamma har oyning belgilangan kunida to'laydi. Ro'yxatga olishda har bir kurs uchun alohida tanlash mumkin.")}</>}>
        <Segmented label={tl("To'lov tartibi")} value={f.defaultMode} onChange={(v) => setF({ ...f, defaultMode: v })} options={[{ value: "enrollment", label: tl("Yozilgan kun") }, { value: "calendar", label: tl("Kalendar oy") }]} />
      </Rule>
      <Rule title={tl("Kalendar oy: to'lov kuni")} text={tl("Kalendar tartibidagi kurslar uchun har oyning shu sanasi to'lov kuni (1–28).")}>
        <Field label={tl("Oyning kuni")}><Input inputMode="numeric" value={f.calendarDueDay} onChange={num("calendarDueDay", 1, 28)} /></Field>
      </Rule>
      <Rule title={tl("Kalendar oy: birinchi oy")} text={tl("O'quvchi oy o'rtasida boshlasa, birinchi oy uchun to'liq narx yoki faqat qolgan kunlar uchun hisoblanadi.")}>
        <Segmented label={tl("Birinchi oy")} value={f.firstCalendarMonth} onChange={(v) => setF({ ...f, firstCalendarMonth: v })} options={[{ value: "prorated", label: tl("Qolgan kunlar") }, { value: "full", label: tl("To'liq oy") }]} />
      </Rule>
      <Rule title={tl("Imtiyozli kunlar")} text={<>{tlx("To'lov kunidan keyin necha kun o'tgach qarz \"muddati o'tgan\" hisoblanadi. Masalan, to'lov kuni {0} bo'lsa, {1} dan kechikkan sanaladi.", fmt.date(example), fmt.date(addDaysIso(example, f.graceDays + 1)))}</>}>
        <Field label={tl("Kun")}><Input inputMode="numeric" value={f.graceDays} onChange={num("graceDays", 0, 31)} /></Field>
      </Rule>
      <Rule title={tl("Muzlatilgan davr")} text={tl("Yozilish muzlatilgan paytda boshlanadigan oy uchun to'lov hisoblanadimi.")}>
        <Segmented label={tl("Muzlatilgan davr")} value={f.freezePolicy} onChange={(v) => setF({ ...f, freezePolicy: v })} options={[{ value: "skip", label: tl("Hisoblanmaydi") }, { value: "charge", label: tl("Hisoblanadi") }]} />
      </Rule>
      <Rule title={tl("'Muddati yaqin' ogohlantirishi")} text={tl("To'lov kunigacha necha kun qolganda o'quvchi 'muddati yaqin' ro'yxatiga tushadi.")}>
        <Field label={tl("Kun")}><Input inputMode="numeric" value={f.dueSoonDays} onChange={num("dueSoonDays", 0, 31)} /></Field>
      </Rule>
      <Rule title={tl("Yaxlitlash")} text={tl("Foizli chegirma va qisman oy summasi shu songa yaxlitlanadi.")}>
        <Segmented label={tl("Yaxlitlash")} value={String(f.roundTo) as "1" | "100" | "1000"} onChange={(v) => setF({ ...f, roundTo: Number(v) as 1 | 100 | 1000 })} options={[{ value: "1", label: tl("1 so'm") }, { value: "100", label: "100" }, { value: "1000", label: "1 000" }]} />
      </Rule>
    </Panel>
  );
}

function Methods() {
  const methods = usePaymentMethods();
  const [edit, setEdit] = useState<PaymentMethod | null | undefined>(undefined);
  const toggle = useApiMutation((m: PaymentMethod) => api.finance.updateMethod(m.id, { active: !m.active }), { invalidate: ["paymentMethods", "audit"], success: (m) => (m.active ? tl("{0} yoqildi", m.name) : tl("{0} o'chirildi", m.name)) });
  const columns: Column<PaymentMethod>[] = [
    { key: "n", header: tl("Usul"), cell: (m) => <b>{m.name}</b> },
    { key: "s", header: tl("Holat"), cell: (m) => <Badge variant={m.active ? "success" : "secondary"}>{m.active ? tl("Ishlatiladi") : tl("O'chirilgan")}</Badge> },
    { key: "x", header: <span className="sr-only">{tl("Amal")}</span>, align: "right", cell: (m) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(m)}>{tl("Tahrirlash")}</Button><Button size="sm" variant="ghost" onClick={() => toggle.mutate(m)}>{m.active ? tl("O'chirish") : tl("Yoqish")}</Button></span> },
  ];
  return (
    <Panel title={tl("To'lov usullari")} actions={<Button size="sm" onClick={() => setEdit(null)}><Plus />{tl("Yangi usul")}</Button>}>
      <p className="border-b px-4 py-2 text-xs text-muted-foreground">{tl("O'chirilgan usul yangi to'lovlarda ko'rinmaydi, lekin eski to'lovlar va hisobotlarda saqlanadi.")}</p>
      <DataTable caption={tl("To'lov usullari")} columns={columns} rows={methods.data} loading={methods.isLoading} error={methods.error} rowKey={(m) => m.id} />
      <MethodForm method={edit} onClose={() => setEdit(undefined)} />
    </Panel>
  );
}
function MethodForm({ method, onClose }: { method: PaymentMethod | null | undefined; onClose: () => void }) {
  const open = method !== undefined;
  const [f, setF] = useState({ name: "" });
  useEffect(() => { if (open) setF({ name: method?.name ?? "" }); }, [open, method]);
  const save = useApiMutation(() => (method ? api.finance.updateMethod(method.id, f) : api.finance.createMethod(f)), { invalidate: ["paymentMethods", "audit"], success: tl("Saqlandi"), onSuccess: onClose });
  return (
    <Modal open={open} onClose={onClose} title={method ? method.name : tl("Yangi to'lov usuli")} footer={<><Button variant="outline" onClick={onClose}>{tl("Bekor qilish")}</Button><Button disabled={!f.name.trim() || save.isPending} onClick={() => save.mutate(undefined)}>{tl("Saqlash")}</Button></>}>
      <Field label={tl("Nomi")} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tl("Masalan: Uzum Bank")} /></Field>
    </Modal>
  );
}
