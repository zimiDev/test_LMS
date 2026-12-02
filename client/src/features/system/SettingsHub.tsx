/** Sozlamalar — one entry point; each card appears only if the user may change that area. */
import { Link } from "wouter";
import { BookOpen, Building2, CalendarDays, DoorOpen, ScrollText, Settings, ShieldCheck, Users, Wallet, type LucideIcon } from "lucide-react";
import { useAuth } from "@/app/auth";
import type { Permission } from "@/app/permissions";
import { Page, PageHeader } from "@/components/kit";

import { tl, tmap } from "@/lib/i18n";
const SECTIONS: { href: string; title: string; text: string; icon: LucideIcon; any: Permission[] }[] = tmap([
  { href: "/settings/branches", title: "Filiallar va ish vaqti", text: "Filial nomi, kodi, manzili, ish kunlari va soatlari", icon: Building2, any: ["branches.manage"] },
  { href: "/settings/calendar", title: "Bayram va dam olish kunlari", text: "Qo'shilganda o'sha kungi darslar avtomatik bekor qilinadi", icon: CalendarDays, any: ["branches.manage"] },
  { href: "/courses", title: "Kurslar va narxlar", text: "Kurs katalogi, oylik narx va narx tarixi", icon: BookOpen, any: ["courses.write"] },
  { href: "/rooms", title: "Xonalar", text: "Sinf xonalari, sig'imi va jihozlari", icon: DoorOpen, any: ["rooms.write"] },
  { href: "/settings/billing", title: "To'lov qoidalari va usullari", text: "To'lov kuni, imtiyozli kunlar, muzlatish, to'lov usullari", icon: Wallet, any: ["billing.manage", "paymentMethods.manage"] },
  { href: "/settings/users", title: "Xodimlar va kirish", text: "Hisob yaratish, rol va filial biriktirish, parolni tiklash", icon: Users, any: ["users.manage"] },
  { href: "/settings/roles", title: "Rollar va huquqlar", text: "Har bir rol nimani ko'radi va qiladi", icon: ShieldCheck, any: ["roles.manage"] },
  { href: "/settings/general", title: "Umumiy sozlamalar", text: "Tashkilot, baholash shkalasi, davomat muddati, integratsiyalar", icon: Settings, any: ["settings.manage"] },
  { href: "/settings/audit", title: "O'zgarishlar jurnali", text: "Kim, qachon, nimani o'zgartirgan", icon: ScrollText, any: ["audit.read"] },
], ["title","text"]);

export default function SettingsHub() {
  const { can } = useAuth();
  const visible = SECTIONS.filter((s) => can(...s.any));
  return (
    <Page className="max-w-5xl">
      <PageHeader title={tl("Sozlamalar")} subtitle={tl("Bu yerdagi o'zgarishlar dasturchisiz kuchga kiradi va barcha sahifalarda darhol ko'rinadi. Har bir o'zgarish jurnalga yoziladi.")} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((s) => (
          <Link key={s.href} href={s.href} className="flex gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-primary/40">
            <s.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
            <span><b className="block">{s.title}</b><span className="text-[13px] text-muted-foreground">{s.text}</span></span>
          </Link>
        ))}
      </div>
    </Page>
  );
}
