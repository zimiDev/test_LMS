import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import logo from "@assets/kingdom-logo.png";
import { ApiError, USING_MOCK_API, resetMockData } from "@/api/client";
import { useAuth } from "@/app/auth";
import { Field } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

/** Demo accounts exist only in the mock API; this list is hidden when a real backend is configured. */
const DEMO_ACCOUNTS = [
  ["Direktor", "director.demo"], ["Menejer", "manager.demo"], ["Administrator", "admin.demo"],
  ["Ustoz", "teacher.demo"], ["O'quvchi", "student.demo"], ["Administrator (Yunusobod)", "admin2.demo"],
];

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError("Login va parolni kiriting."); return; }
    setPending(true); setError(null);
    try { await login(username.trim(), password); }
    catch (err) { setError(err instanceof ApiError ? err.message : "Kirish amalga oshmadi."); }
    finally { setPending(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={logo} alt="Kingdom Education" className="h-28 w-auto" width={110} height={113} />
          <p className="mt-2 text-muted-foreground">O'quv markazini boshqarish tizimi</p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border bg-card p-6" noValidate>
          <Field label="Login" htmlFor="username"><Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></Field>
          <Field label="Parol" htmlFor="password">
            <div className="relative">
              <Input id="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-10" />
              <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={show ? "Parolni yashirish" : "Parolni ko'rsatish"}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </div>
          </Field>
          {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-[13px] font-semibold text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Kirish</Button>
        </form>
        {USING_MOCK_API && (
          <div className="mt-4 rounded-lg border bg-card p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Demo hisoblar (parol: demo1234)</p>
            <div className="grid grid-cols-2 gap-1.5">
              {DEMO_ACCOUNTS.map(([label, user]) => (
                <button key={user} type="button" onClick={() => { setUsername(user); setPassword("demo1234"); setError(null); }} className="rounded-md border px-2 py-1.5 text-left text-xs hover:bg-muted">
                  <b className="block">{label}</b><span className="text-muted-foreground">{user}</span>
                </button>
              ))}
            </div>
            <button type="button" className="mt-3 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={async () => { await resetMockData(); toast({ title: "Demo ma'lumotlar tiklandi" }); }}>Demo ma'lumotlarni boshlang'ich holatga qaytarish</button>
          </div>
        )}
      </div>
    </main>
  );
}
