import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, Calendar, GraduationCap, Home, LogOut, Settings, Table2, Users, WalletCards } from "lucide-react";
import unifiedLogo from "@assets/unified_logo.png";
import { useLogout } from "@/hooks/use-auth";
import { getRoleFromCookie, getTokenFromCookie } from "@/lib/cookieUtils";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "@/components/ui/sidebar";

const menuItems = [
  { title: "Bosh sahifa", icon: Home, link: "/home" },
  { title: "Dars jadvali", icon: Calendar, link: "/schedule" },
  { title: "Baholar jadvali", icon: Table2, link: "/spreadsheet" },
  { title: "O'quvchilar", icon: GraduationCap, link: "/students" },
  { title: "Ustozlar", icon: BookOpen, link: "/teachers" },
  { title: "Foydalanuvchilar", icon: Users, link: "/users" },
  { title: "To'lovlar", icon: WalletCards, link: "/payments" },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { logout, user } = useLogout();
  const [location, setLocation] = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const role = getRoleFromCookie();
    if (!getTokenFromCookie()) setLocation("/login");
    else if (role === "student" || role === "students") setLocation("/student");
    else if (role === "teacher" || role === "teachers") setLocation("/teacher");
    else if (role !== "admin" && role !== "admins") setLocation("/login");
  }, [setLocation]);

  const handleLogout = () => {
    setLoggingOut(true);
    logout();
  };

  return (
    <SidebarProvider>
      {!loggingOut && <div className="flex min-h-screen w-full bg-background">
        <Sidebar>
          <SidebarHeader>
            <div className="flex items-center gap-2 px-2 py-2">
              <img src={unifiedLogo} alt="Kingdom ERP" className="h-8 w-auto" />
              <div>
                <div className="font-display text-lg font-bold">Kingdom ERP</div>
                <div className="text-xs text-muted-foreground">Administrator</div>
              </div>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Navigatsiya</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {menuItems.map((item) => <SidebarMenuItem key={item.link}>
                    <SidebarMenuButton asChild isActive={location === item.link || (item.link === "/home" && location === "/dashboard")}>
                      <Link href={item.link}><item.icon className="h-4 w-4" /><span>{item.title}</span></Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <div className="space-y-2 px-2 py-2">
              <div className="px-2 text-xs text-muted-foreground">
                <div className="font-semibold text-foreground">{user?.username || "admin.demo"}</div>
                <div>Administrator</div>
              </div>
              <div className="flex gap-1">
                <Link href="/settings" className="flex-1"><Button variant="ghost" size="sm" className="w-full justify-start"><Settings className="mr-2 h-4 w-4" />Sozlamalar</Button></Link>
                <Button variant="ghost" size="sm" onClick={handleLogout} className="text-destructive"><LogOut className="h-4 w-4" /></Button>
              </div>
            </div>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset className="flex flex-col">
          <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur"><div className="flex h-16 items-center px-4"><SidebarTrigger /></div></header>
          <main className="flex-1 overflow-auto">{children}</main>
        </SidebarInset>
      </div>}
    </SidebarProvider>
  );
}
