/**
 * "Davomat tarixi" table shared by the student cabinet and the student profile.
 * Every row opens a read-only details modal for that record (keyed by its stable id `${lessonId}:${studentId}`).
 */
import { useState } from "react";
import type { AttendanceHistoryRow } from "@/api/contracts";
import type { ApiError } from "@/api/client";
import { DataTable, MARK, Modal, StatusBadge, fmt, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";

const COLUMNS: Column<AttendanceHistoryRow>[] = [
  { key: "d", header: "Sana", cell: (x) => <span className="num">{fmt.date(x.date)}</span>, sortValue: (x) => x.date },
  { key: "c", header: "Kurs", cell: (x) => x.courseName },
  { key: "t", header: "Mavzu", cell: (x) => x.topic || "—" },
  { key: "m", header: "Holat", cell: (x) => <StatusBadge kind="mark" value={x.mark} /> },
];

export function AttendanceHistoryTable({ rows, loading, error }: { rows: AttendanceHistoryRow[] | undefined; loading?: boolean; error?: ApiError | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const record = openId ? rows?.find((r) => r.id === openId) ?? null : null;
  return (
    <>
      <DataTable caption="Davomat tarixi" rows={rows} loading={loading} error={error} rowKey={(x) => x.id} pageSize={20} columns={COLUMNS}
        onRowClick={(x) => setOpenId(x.id)} rowLabel={(x) => `${fmt.date(x.date)}, ${x.courseName}: ${MARK[x.mark][0]} — batafsil`} selectedKey={openId} />
      <AttendanceDetails record={record} onClose={() => setOpenId(null)} />
    </>
  );
}

function AttendanceDetails({ record, onClose }: { record: AttendanceHistoryRow | null; onClose: () => void }) {
  const row = (k: string, v: React.ReactNode) => <><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></>;
  return (
    <Modal open={!!record} onClose={onClose} title="Davomat yozuvi" description={record ? `${fmt.weekdayFirst(record.date)} · ${record.courseName}` : undefined}
      footer={<Button onClick={onClose}>Yopish</Button>}>
      {record && (
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          {row("Sana", <span className="num">{fmt.date(record.date)}, {record.start}–{record.end}</span>)}
          {row("Kurs", record.courseName)}
          {row("Guruh", record.groupName)}
          {row("Ustoz", record.teacherName)}
          {row("Dars mavzusi", record.topic || "—")}
          {row("Holat", <StatusBadge kind="mark" value={record.mark} />)}
          {record.note && row("Izoh", <span className="font-normal">{record.note}</span>)}
        </dl>
      )}
    </Modal>
  );
}
