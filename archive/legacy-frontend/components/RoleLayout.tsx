import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen, Calendar, Home, LogOut, Settings, Table2 } from "lucide-react";
import unifiedLogo from "@assets/unified_logo.png";
import { useLogout } from "@/hooks/use-auth";
import { getRoleFromCookie, getTokenFromCookie } from "@/lib/cookieUtils";
import { Button } from "@/components/ui/button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

type Kind = "student" | "teacher";

const navigation = {
  student: [
    { title: "Bosh sahifa", icon: Home, link: "/student" },
    { title: "Fanlarim", icon: BookOpen, link: "/student/lessons" },
    { title: "Dars jadvali", icon: Calendar, link: "/student/schedule" },
  ],
  teacher: [
    { title: "Bosh sahifa", icon: Home, link: "/teacher" },
    { title: "Dars jadvali", icon: Calendar, link: "/teacher/schedule" },
    { title: "Baholash", icon: Table2, link: "/teacher/grades" },
  ],
};

export function RoleLayout({ children, kind }: { children: React.ReactNode; kind: Kind }) {
  const { logout, user } = useLogout();
  const [location, setLocation] = useLocation();
  const label = kind === "student" ? "O'quvchi" : "Ustoz";
  useEffect(() => {
    const role = getRoleFromCookie();
    if (!getTokenFromCookie() || (kind === "student" && role !== "student" && role !== "students") || (kind === "teacher" && role !== "teacher" && role !== "teachers")) setLocation("/login");
  }, [kind, setLocation]);
  return <SidebarProvider><div className="flex min-h-screen w-full bg-background"><Sidebar><SidebarHeader><div className="flex items-center gap-2 px-2 py-2"><img src={unifiedLogo} alt="Kingdom ERP" className="h-8 w-auto" /><div><div className="font-bold">Kingdom ERP</div><div className="text-xs text-muted-foreground">{label}</div></div></div></SidebarHeader><SidebarContent><SidebarGroup><SidebarGroupLabel>Navigatsiya</SidebarGroupLabel><SidebarGroupContent><SidebarMenu>{navigation[kind].map((item) => <SidebarMenuItem key={item.link}><SidebarMenuButton asChild isActive={location === item.link}><Link href={item.link}><item.icon className="h-4 w-4" /><span>{item.title}</span></Link></SidebarMenuButton></SidebarMenuItem>)}</SidebarMenu></SidebarGroupContent></SidebarGroup></SidebarContent><SidebarFooter><div className="space-y-2 p-2"><div className="px-2 text-xs"><div className="font-semibold">{user?.username || `${kind}.demo`}</div><div className="text-muted-foreground">{label}</div></div><div className="flex gap-1"><Link href={`/${kind}/settings`} className="flex-1"><Button variant="ghost" size="sm" className="w-full justify-start"><Settings className="mr-2 h-4 w-4" />Sozlamalar</Button></Link><Button variant="ghost" size="sm" className="text-destructive" onClick={logout}><LogOut className="h-4 w-4" /></Button></div></div></SidebarFooter></Sidebar><SidebarInset><header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur"><div className="flex h-16 items-center px-4"><SidebarTrigger /></div></header><main>{children}</main></SidebarInset></div></SidebarProvider>;
}

export function StudentLayoutUz({ children }: { children: React.ReactNode }) { return <RoleLayout kind="student">{children}</RoleLayout>; }
export function TeacherLayoutUz({ children }: { children: React.ReactNode }) { return <RoleLayout kind="teacher">{children}</RoleLayout>; }
