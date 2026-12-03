import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { LogOut, Menu, MoreHorizontal, Moon, Search, Sun, UserRound } from "lucide-react";
import logo from "@/assets/kingdom-logo.png";
import { USING_MOCK_API } from "@/api/client";
import { NavGlyph } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth, useSession } from "./auth";
import { CommandPalette } from "./CommandPalette";
import { useScrollMemory } from "./scrollMemory";
import { MOBILE_FIRST, NAVIGATION, ROLE_LABEL, ROLE_SCOPE, type NavGroup } from "./permissions";
import { accessFor, allowed } from "./routes";
import { toggleTheme, useTheme } from "./theme";

import { tl, useLang } from "@/lib/i18n";
function useNav(): NavGroup[] {
  const { role, can } = useAuth();
  // The spread copies translated labels, so the language is a dependency (else a section title keeps the old language).
  const lang = useLang();
  return useMemo(() => (role ? NAVIGATION[role] : []).map((g) => ({ ...g, items: g.items.filter((i) => { const a = accessFor(i.href); return !a || allowed(a, role, can); }) })).filter((g) => g.items.length), [role, can, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

const isActive = (location: string, href: string) => location === href || (href !== "/dashboard" && location.startsWith(`${href}/`));

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 px-2 py-1.5" aria-label={tl("Kingdom Education — bosh sahifa")}>
      <img src={logo} alt="" className="h-9 w-9 object-contain" width={36} height={36} />
      <span className="leading-tight"><b className="block text-[15px] text-primary">{tl("Kingdom")}</b><span className="block text-xs font-semibold text-primary">{tl("Education")}</span></span>
    </Link>
  );
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const nav = useNav();
  const { user } = useSession();
  return (
    <nav aria-label={tl("Asosiy navigatsiya")} className="flex h-full flex-col gap-1 p-3">
      <Brand />
      <div className="mx-2 mb-2 mt-2 rounded-md border px-3 py-2">
        <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{ROLE_LABEL[user.role]}</div>
        <div className="text-[13px] font-semibold">{ROLE_SCOPE[user.role]}</div>
      </div>
      {nav.map((group, gi) => (
        <div key={gi} className="flex flex-col gap-0.5">
          {group.label && <div className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{group.label}</div>}
          {group.items.map((item) => {
            const active = isActive(location, item.href);
            return (
              <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                className={cn("flex h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-foreground hover:bg-muted pointer-coarse:h-11", active && "bg-accent font-bold text-accent-foreground shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-accent")}>
                <NavGlyph name={item.icon} />{item.label}
              </Link>
            );
          })}
        </div>
      ))}
      <div className="flex-1" />
      <Link href="/profile" onClick={onNavigate} className="flex h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium hover:bg-muted pointer-coarse:h-11 md:hidden"><UserRound className="h-4 w-4" aria-hidden />{tl("Profil va parol")}</Link>
      {USING_MOCK_API && <p className="px-3 text-[11px] text-muted-foreground">{tl("Demo rejim: ma'lumotlar mock API dan.")}</p>}
    </nav>
  );
}

/** Phone tab bar: the first four destinations, plus "Yana" which opens the full menu so nothing is unreachable. */
function BottomTabs({ onMore }: { onMore: () => void }) {
  const [location] = useLocation();
  const all = useNav().flatMap((g) => g.items);
  const items = all.slice(0, 4);
  const moreActive = !items.some((i) => isActive(location, i.href));
  const cls = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-muted-foreground";
  return (
    <nav aria-label={tl("Asosiy navigatsiya")} className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((item) => {
        const active = isActive(location, item.href);
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn(cls, active && "text-primary shadow-[inset_0_2px_0_hsl(var(--gold))]")}>
            <NavGlyph name={item.icon} className="h-5 w-5" />{item.label}
          </Link>
        );
      })}
      <button type="button" onClick={onMore} className={cn(cls, moreActive && "text-primary shadow-[inset_0_2px_0_hsl(var(--gold))]")} aria-label={tl("Boshqa bo'limlar va profil")}>
        <MoreHorizontal className="h-5 w-5" aria-hidden />{tl("Yana")}
      </button>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useScrollMemory();
  const { user } = useSession();
  const { logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const theme = useTheme();
  const mobileFirst = MOBILE_FIRST.includes(user.role);
  const searchable = user.role !== "student" && user.role !== "teacher";

  useEffect(() => {
    if (!searchable) return;
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCmdOpen((o) => !o); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchable]);

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 overflow-y-auto border-r bg-card md:block"><SideNav /></aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 p-0"><SheetTitle className="sr-only">{tl("Menyu")}</SheetTitle><SheetDescription className="sr-only">{tl("Asosiy navigatsiya")}</SheetDescription><SideNav onNavigate={() => setMenuOpen(false)} /></SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:px-8">
          {!mobileFirst && <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMenuOpen(true)} aria-label={tl("Menyuni ochish")}><Menu /></Button>}
          {mobileFirst && <span className="md:hidden"><Brand /></span>}
          {searchable && (
            <button type="button" onClick={() => setCmdOpen(true)} className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-md border bg-card text-[13px] text-muted-foreground hover:border-input sm:w-auto sm:min-w-[11rem] sm:max-w-md sm:flex-1 sm:justify-start sm:px-3" aria-label={tl("Qidiruv (Ctrl K)")}>
              <Search className="h-4 w-4 shrink-0" aria-hidden /><span className="hidden truncate sm:inline lg:hidden">{tl("Qidirish")}</span><span className="hidden truncate lg:inline">{tl("O'quvchi, guruh yoki amal…")}</span>
              <kbd className="ml-auto hidden whitespace-nowrap rounded border bg-muted px-1.5 text-[11px] font-semibold sm:inline">{tl("Ctrl K")}</kbd>
            </button>
          )}
          <div className="flex-1" />
          <LanguageSwitcher compact />
          <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label={theme === "dark" ? tl("Yorug' rejim") : tl("Qorong'i rejim")}>{theme === "dark" ? <Sun /> : <Moon />}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-9 gap-2 px-2" aria-label={tl("Foydalanuvchi menyusi")}>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[11px] font-bold text-accent-foreground">{user.fullName.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
                <span className="hidden max-w-[160px] truncate text-[13px] sm:inline">{user.fullName}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel><span className="block truncate">{user.fullName}</span><span className="block text-xs font-normal text-muted-foreground">{ROLE_LABEL[user.role]} · {user.username}</span></DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link href="/profile"><UserRound className="mr-2 h-4 w-4" />{tl("Profil va parol")}</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={logout} className="text-destructive focus:text-destructive"><LogOut className="mr-2 h-4 w-4" />{tl("Chiqish")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main id="main" className={cn("flex min-w-0 flex-1 flex-col", mobileFirst && "pb-20 md:pb-0")}>{children}</main>
      </div>
      {mobileFirst && <BottomTabs onMore={() => setMenuOpen(true)} />}
      {searchable && <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />}
    </div>
  );
}
