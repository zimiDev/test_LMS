/** O'zbekcha / Русский. Applies at once, kept in a cookie (survives reloads and sign-in). */
import { LANGS, setLang, tl, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ compact = false, className }: { compact?: boolean; className?: string }) {
  const lang = useLang();
  return (
    <div role="group" aria-label={tl("Interfeys tili")} className={cn("inline-flex shrink-0 rounded-md border bg-muted p-0.5", className)}>
      {LANGS.map((l) => (
        <button key={l.value} type="button" lang={l.value} aria-pressed={lang === l.value} aria-label={l.label} title={l.label} onClick={() => setLang(l.value)}
          className={cn("rounded px-2 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "h-8 min-w-9" : "h-8 px-3", lang === l.value && "bg-card text-primary shadow-sm")}>
          {compact ? l.short : l.label}
        </button>
      ))}
    </div>
  );
}
