import { Suspense, lazy } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { queryClient } from "@/api/hooks";
import { AuthProvider, useAuth } from "@/app/auth";
import { AppShell } from "@/app/AppShell";
import { ROUTES, allowed } from "@/app/routes";
import { EmptyState, PageLoading } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ShieldOff } from "lucide-react";

const LoginPage = lazy(() => import("@/features/auth/LoginPage"));

function Forbidden() {
  const [, navigate] = useLocation();
  return <EmptyState icon={ShieldOff} title="Bu sahifa sizning rolingiz uchun emas" text="Agar bu xato bo'lsa, tizim administratoriga murojaat qiling." action={<Button variant="outline" onClick={() => navigate("/dashboard")}>Bosh sahifaga</Button>} />;
}
function NotFound() {
  const [, navigate] = useLocation();
  return <EmptyState title="Sahifa topilmadi" action={<Button variant="outline" onClick={() => navigate("/dashboard")}>Bosh sahifaga</Button>} />;
}

function AuthenticatedApp() {
  const { role, can } = useAuth();
  return (
    <AppShell>
      <Suspense fallback={<PageLoading />}>
        <Switch>
          <Route path="/"><Redirect to="/dashboard" /></Route>
          <Route path="/login"><Redirect to="/dashboard" /></Route>
          {ROUTES.map(({ path, access, component: Component }) => (
            <Route key={path} path={path}>{(params) => (allowed(access, role, can) ? <Component params={params} /> : <Forbidden />)}</Route>
          ))}
          <Route><NotFound /></Route>
        </Switch>
      </Suspense>
    </AppShell>
  );
}

function Root() {
  const { session } = useAuth();
  if (session === undefined) return <div className="flex min-h-screen"><PageLoading /></div>;
  if (!session) return <Suspense fallback={<div className="flex min-h-screen"><PageLoading /></div>}><LoginPage /></Suspense>;
  return <AuthenticatedApp />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <AuthProvider>
          <Root />
        </AuthProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
