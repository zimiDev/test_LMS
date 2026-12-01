import { useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, LogIn } from "lucide-react";
import unifiedLogo from "@assets/unified_logo.png";
import { loginRequestSchema } from "@shared/schema";
import { useLogin } from "@/hooks/use-auth";
import { BackgroundAnimation } from "@/components/background-animation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { DEMO_LOGIN_HINTS, resetMockDb } from "@/lib/mock-db";
import { queryClient } from "@/lib/queryClient";

const demoAccounts = DEMO_LOGIN_HINTS.map(({ label, username, password }) => [label, username, password]);

export default function LoginUz() {
  const [showPassword, setShowPassword] = useState(false);
  const { toast } = useToast();
  const login = useLogin();
  const form = useForm<z.infer<typeof loginRequestSchema>>({ resolver: zodResolver(loginRequestSchema), defaultValues: { username: "", password: "" } });
  const submit = (data: z.infer<typeof loginRequestSchema>) => login.mutate(data, { onError: (error) => toast({ variant: "destructive", title: "Kirish amalga oshmadi", description: error.message }) });

  return <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background p-4">
    <BackgroundAnimation />
    <Card className="z-10 w-full max-w-md border-white/10 bg-card/95 shadow-2xl backdrop-blur">
      <CardContent className="p-8">
        <div className="mb-8 text-center"><img src={unifiedLogo} alt="Kingdom ERP" className="mx-auto h-20" /><h1 className="mt-4 text-3xl font-bold">Kingdom ERP</h1><p className="mt-1 text-sm text-muted-foreground">Ta'lim markazini boshqarish tizimi</p></div>
        <Form {...form}><form className="space-y-5" onSubmit={form.handleSubmit(submit)}>
          <FormField control={form.control} name="username" render={({ field }) => <FormItem><FormLabel>Foydalanuvchi kodi</FormLabel><FormControl><Input placeholder="Masalan, admin.demo" autoComplete="username" {...field} /></FormControl><FormMessage /></FormItem>} />
          <FormField control={form.control} name="password" render={({ field }) => <FormItem><FormLabel>Parol</FormLabel><FormControl><div className="relative"><Input type={showPassword ? "text" : "password"} placeholder="Parolni kiriting" autoComplete="current-password" className="pr-10" {...field} /><button className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" type="button" onClick={() => setShowPassword(!showPassword)} aria-label="Parolni ko'rsatish">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></FormControl><FormMessage /></FormItem>} />
          <Button className="w-full" type="submit" disabled={login.isPending}>{login.isPending ? "Kirilmoqda..." : <><LogIn className="mr-2 h-4 w-4" />Kirish</>}</Button>
        </form></Form>
        <div className="mt-7 border-t pt-5"><p className="mb-3 text-center text-xs text-muted-foreground">Demo hisoblar</p><div className="space-y-2">{demoAccounts.map(([role, username, password]) => <button type="button" key={username} className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => form.reset({ username, password })}><span>{role}</span><span className="font-mono text-xs text-muted-foreground">{username}</span></button>)}</div><button type="button" className="mt-4 w-full text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={() => { resetMockDb(); queryClient.clear(); toast({ title: "Demo ma'lumotlar tiklandi", description: "Barcha o'zgarishlar bekor qilindi va boshlang'ich ma'lumotlar qayta yuklandi." }); }}>Demo ma'lumotlarni tiklash</button></div>
      </CardContent>
    </Card>
  </div>;
}
