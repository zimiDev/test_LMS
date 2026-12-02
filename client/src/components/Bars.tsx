import { useState } from "react";
import type { Series } from "@/api/contracts";
import { Segmented } from "@/components/kit";
import { cn } from "@/lib/utils";

import { tl } from "@/lib/i18n";
function niceMax(v: number) {
  if (v <= 5) return 5;
  const pow = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * pow).find((s) => s * 4 >= v) ?? pow * 10;
  return Math.ceil(v / step) * step;
}

/**
 * Single-series column chart: one hue, value label on every bar, y axis with
 * a unit title, change versus the previous period, tooltip on hover/focus and
 * an accessible table view. The panel title says what is measured; `period`
 * says which time span.
 */
export function Bars({ data, unit = "", yLabel, period, label, compareLabel = tl("oldingi davrga nisbatan") }: {
  data: Series[]; unit?: string; yLabel: string; period: string; label: string; compareLabel?: string;
}) {
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const last = data.at(-1), prev = data.at(-2);
  const delta = last && prev ? last.value - prev.value : null;
  const fmt = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1).replace(".", ",")}${unit}`;

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">{period}</p>
          {last && <p className="text-[13px]"><b className="num text-base">{fmt(last.value)}</b> — {last.detail ?? last.label}
            {delta !== null && <span className={cn("ml-1.5 font-semibold", delta > 0 ? "text-success" : delta < 0 ? "text-destructive" : "text-muted-foreground")}>{delta > 0 ? "▲ +" : delta < 0 ? "▼ " : ""}{fmt(delta)} {compareLabel}</span>}</p>}
        </div>
        <Segmented label={tl("Ko'rinish")} value={mode} onChange={setMode} options={[{ value: "chart", label: tl("Grafik") }, { value: "table", label: tl("Jadval") }]} />
      </div>
      {mode === "table" ? (
        <table className="w-full text-[13px]"><caption className="sr-only">{label}, {period}</caption>
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1.5 font-semibold">{tl("Davr")}</th><th className="py-1.5 text-right font-semibold">{yLabel}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.label} className="border-t"><td className="py-1.5">{d.detail ?? d.label}</td><td className="num py-1.5 text-right font-semibold">{fmt(d.value)}</td></tr>)}</tbody>
        </table>
      ) : (
        <figure aria-label={`${label}, ${period}: ${data.map((d) => `${d.detail ?? d.label} ${fmt(d.value)}`).join("; ")}`} className="m-0">
          <div className="text-[11px] font-semibold text-muted-foreground">{yLabel}</div>
          <div className="grid grid-cols-[36px_minmax(0,1fr)] gap-2">
            <div className="relative h-44" aria-hidden>{ticks.map((t) => <span key={t} className="num absolute right-0 translate-y-1/2 text-[11px] text-muted-foreground" style={{ bottom: `${(t / max) * 100}%` }}>{fmt(t).replace(unit, "")}</span>)}</div>
            <div className="relative h-44 border-b border-l border-input">
              {ticks.slice(1).map((t) => <span key={t} className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${(t / max) * 100}%` }} aria-hidden />)}
              <div className="absolute inset-0 flex items-end gap-[6%] px-[3%]">
                {data.map((d, i) => (
                  <div key={d.label} tabIndex={0} className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none" aria-label={`${d.detail ?? d.label}: ${fmt(d.value)}`}>
                    <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded bg-foreground px-2 py-1 text-xs text-background group-hover:block group-focus:block">{d.detail ?? d.label}: <b>{fmt(d.value)}</b></span>
                    <span className="num mb-0.5 text-[11px] font-semibold">{fmt(d.value)}</span>
                    <span className={cn("block w-full max-w-12 rounded-t-sm", i === data.length - 1 ? "bg-primary" : "bg-primary/45", "group-hover:bg-primary-hover group-focus:ring-2 group-focus:ring-ring")} style={{ height: `${Math.max(1, (d.value / max) * 100)}%` }} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="ml-[44px] mt-1 flex gap-[6%] px-[3%]">{data.map((d) => <span key={d.label} className="flex-1 truncate text-center text-[11px] text-muted-foreground">{d.label}</span>)}</div>
        </figure>
      )}
    </div>
  );
}
