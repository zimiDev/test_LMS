import { useLocation } from "wouter";
import { useEffect } from "react";
import Home from "@/pages/AdminHome";
import { AdminLayout as DashboardLayout } from "@/components/AdminLayout";
import { getTokenFromCookie } from "@/lib/cookieUtils";

export default function Dashboard() {
  const [, setLocation] = useLocation();

  useEffect(() => {
    const token = getTokenFromCookie();
    if (!token) setLocation("/login");
  }, [setLocation]);

  return (
    <DashboardLayout>
      <Home />
    </DashboardLayout>
  );
}
