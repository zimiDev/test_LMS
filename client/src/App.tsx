import { Suspense, lazy, useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { queryClient } from "@/api/hooks";
import { AuthProvider, useAuth } from "@/app/auth";
import { AppShell } from "@/app/AppShell";
import { HOME } from "@/app/permissions";
import { ROUTES, allowed } from "@/app/routes";
import { EmptyState, PageLoading } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

import { tl, getLang, useLang } from "@/lib/i18n";
const LoginPage = lazy(() => import("@/features/auth/LoginPage"));

function NotFound() {
  const [, navigate] = useLocation();
  return <EmptyState title={tl("Sahifa topilmadi")} action={<Button variant="outline" onClick={() => navigate("/")}>{tl("Bosh sahifaga")}</Button>} />;
}

function AuthenticatedApp() {
  const { role, can } = useAuth();
  const home = role ? HOME[role] : "/dashboard";
  return (
    <AppShell>
      <Suspense fallback={<PageLoading />}>
        <Switch>
          <Route path="/"><Redirect to={home} /></Route>
          <Route path="/login"><Redirect to={home} /></Route>
          {home !== "/dashboard" && <Route path="/dashboard"><Redirect to={home} /></Route>}
          {/* Retired screens: enrolments live in the student profile; monthly accounting lives in Hisobotlar. */}
          <Route path="/enrollments"><Redirect to={can("students.read") ? "/students" : home} replace /></Route>
          {/* Learning materials were removed (v2.6): old links go to Kurslarim (students) or the landing page. */}
          {["/materials", "/materials/*", "/my/materials", "/my/materials/*", "/courses/:id/materials"].map((p) => <Route key={p} path={p}><Redirect to={role === "student" ? "/my/courses" : home} replace /></Route>)}
          <Route path="/accounting"><Redirect to={can("accounting.export", "accounting.approve") ? "/reports?section=accounting" : home} replace /></Route>
          {ROUTES.map(({ path, access, component: Component }) => (
            // A page the role may not open: silently go to its landing page (nothing restricted is rendered).
            <Route key={path} path={path}>{(params) => (allowed(access, role, can) ? <Component params={params} /> : <Redirect to={home} replace />)}</Route>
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

// Changing the language re-renders the whole tree in place (forms keep their state) and refetches API labels.
let shownLang = getLang();
export default function App() {
  const lang = useLang();
  useEffect(() => { if (lang !== shownLang) { shownLang = lang; void queryClient.invalidateQueries(); } }, [lang]);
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
