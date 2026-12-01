import { EmptyState, ErrorState, Page, PageHeader, PageLoading, Panel, fmt, todayIso } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { useMyProgress } from "./useMyProgress";

export default function HomeworkPage() {
  const p = useMyProgress();
  const today = todayIso();
  if (p.error) return <Page><ErrorState error={p.error} onRetry={() => p.refetch()} /></Page>;
  if (!p.data) return <PageLoading />;
  const due = p.data.homework.filter((h) => h.due >= today);
  const past = p.data.homework.filter((h) => h.due < today);
  const List = ({ items }: { items: typeof due }) => items.length ? (
    <ul className="divide-y">{items.map((h) => <li key={h.lessonId} className="px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><b>{h.courseName}</b><Badge variant={h.due === today ? "gold" : "secondary"}>{h.due === today ? "Bugun" : `${fmt.date(h.due)} gacha`}</Badge></div><p className="mt-1">{h.text}</p><p className="text-xs text-muted-foreground">Berilgan: {fmt.date(h.date)}</p></li>)}</ul>
  ) : <EmptyState title="Uy vazifasi yo'q" />;
  return (
    <Page className="max-w-3xl">
      <PageHeader title="Uy vazifalari" subtitle="Oxirgi 2 hafta" />
      <Panel title={`Bajarilishi kerak (${due.length})`}><List items={due} /></Panel>
      {past.length > 0 && <Panel title="Avvalgilar"><List items={past} /></Panel>}
    </Page>
  );
}
