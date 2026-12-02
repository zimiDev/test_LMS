import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { BookOpen, GraduationCap, Layers, UserRound } from "lucide-react";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { useDebounced } from "@/components/kit";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useAuth } from "./auth";
import type { Permission } from "./permissions";

import { tl, tmap } from "@/lib/i18n";
const ACTIONS: { label: string; href: string; permission: Permission }[] = tmap([
  { label: "Yangi o'quvchini ro'yxatga olish", href: "/students?new=1", permission: "students.write" },
  { label: "To'lov qabul qilish", href: "/payments?new=1", permission: "payments.write" },
  { label: "Qarzdorlar ro'yxati", href: "/debts", permission: "finance.read" },
  { label: "Oylik buxgalteriya hisoboti", href: "/accounting", permission: "accounting.export" },
  { label: "Yangi guruh", href: "/groups?new=1", permission: "groups.write" },
  { label: "Dars jadvali", href: "/timetable", permission: "academic.read" },
  { label: "Yozilishlar", href: "/enrollments", permission: "enrollments.write" },
  { label: "Hisobotlar", href: "/reports", permission: "reports.branch" },
  { label: "Hisobotlar", href: "/reports", permission: "reports.network" },
  { label: "Sozlamalar", href: "/settings", permission: "settings.manage" },
], ["label"]);
const KIND_ICON = { student: UserRound, group: Layers, teacher: GraduationCap, course: BookOpen };
const KIND_LABEL = tmap({ student: "O'quvchi", group: "Guruh", teacher: "Ustoz", course: "Kurs" }, ["student","group","teacher","course"]);

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [q, setQ] = useState("");
  const term = useDebounced(q.trim(), 200);
  const [, navigate] = useLocation();
  const { can } = useAuth();
  const { data: hits = [], isFetching } = useApi(["search", term], () => api.search(term), { enabled: open && term.length >= 2, staleTime: 10_000 });
  const actions = useMemo(() => ACTIONS.filter((a) => can(a.permission) && (!term || a.label.toLowerCase().includes(term.toLowerCase())))
    .filter((a, i, list) => list.findIndex((x) => x.href === a.href) === i), [can, term]);

  const go = (href: string) => { onOpenChange(false); setQ(""); navigate(href); };
  const hrefFor = (kind: string, id: string) => (kind === "student" ? `/students/${id}` : kind === "group" ? `/groups/${id}` : kind === "teacher" ? `/teachers?id=${id}` : `/courses`);

  return (
    <CommandDialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQ(""); }}>
      <CommandInput placeholder={tl("Ism, telefon, ID yoki guruh…")} value={q} onValueChange={setQ} />
      <CommandList>
        <CommandEmpty>{term.length < 2 ? tl("Kamida 2 ta harf yozing") : isFetching ? tl("Qidirilmoqda…") : tl("Hech narsa topilmadi")}</CommandEmpty>
        {hits.length > 0 && (
          <CommandGroup heading={tl("Natijalar")}>
            {hits.map((h) => { const Icon = KIND_ICON[h.kind]; return (
              <CommandItem key={`${h.kind}-${h.id}`} value={`${h.kind}-${h.id}-${h.title}`} onSelect={() => go(hrefFor(h.kind, h.id))}>
                <Icon className="mr-2 h-4 w-4 text-muted-foreground" /><span className="min-w-0 flex-1"><b className="block truncate">{h.title}</b><span className="block truncate text-xs text-muted-foreground">{h.subtitle}</span></span>
                <span className="ml-2 text-[11px] text-muted-foreground">{KIND_LABEL[h.kind]}</span>
              </CommandItem>
            ); })}
          </CommandGroup>
        )}
        {actions.length > 0 && (
          <CommandGroup heading={tl("Amallar")}>
            {actions.map((a) => <CommandItem key={a.href} value={a.label} onSelect={() => go(a.href)}>{a.label}</CommandItem>)}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
