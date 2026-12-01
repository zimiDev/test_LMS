import { keepPreviousData } from "@tanstack/react-query";
import type { AuditEntry } from "@/api/contracts";
import { api } from "@/api/endpoints";
import { useApi } from "@/api/hooks";
import { DataTable, Page, PageHeader, Panel, SearchInput, Toolbar, fmt, useDebounced, useUrlState, type Column } from "@/components/kit";

export default function AuditPage() {
  const [state, setState] = useUrlState({ q: "", page: "1" });
  const q = useDebounced(state.q);
  const audit = useApi(["audit", q, state.page], () => api.system.audit({ q, page: state.page, pageSize: 50 }), { placeholderData: keepPreviousData });
  const columns: Column<AuditEntry>[] = [
    { key: "t", header: "Vaqt", cell: (a) => <span className="num whitespace-nowrap">{fmt.date(a.at)} {a.at.slice(11, 19)}</span> },
    { key: "u", header: "Foydalanuvchi", cell: (a) => a.userName },
    { key: "a", header: "Amal", cell: (a) => <code className="text-xs">{a.action}</code> },
    { key: "e", header: "Obyekt", cell: (a) => <span className="text-muted-foreground">{a.entity} · {a.entityId}</span> },
    { key: "d", header: "Tafsilot", cell: (a) => a.details },
  ];
  return (
    <Page>
      <PageHeader back={{ href: "/settings", label: "Sozlamalar" }} title="O'zgarishlar jurnali" subtitle="Kim, qachon, nimani o'zgartirgan. Yozuvlar o'chirilmaydi." />
      <Toolbar><SearchInput value={state.q} onChange={(v) => setState({ q: v, page: "1" })} placeholder="Foydalanuvchi, amal yoki tafsilot" /></Toolbar>
      <Panel><DataTable caption="Audit jurnali" columns={columns} rows={audit.data?.items} loading={audit.isLoading} error={audit.error} rowKey={(a) => a.id}
        server={audit.data ? { total: audit.data.total, page: audit.data.page, pageSize: audit.data.pageSize, onPage: (p) => setState({ page: String(p) }) } : undefined} /></Panel>
    </Page>
  );
}
