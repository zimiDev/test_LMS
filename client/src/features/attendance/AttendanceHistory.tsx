/**
 * "Davomat tarixi" table shared by the student cabinet and the student profile.
 * Every row opens a read-only details modal for that record (keyed by its stable id `${lessonId}:${studentId}`).
 */
import { useState } from "react";
import type { AttendanceHistoryRow } from "@/api/contracts";
import type { ApiError } from "@/api/client";
import { DataTable, MARK, Modal, StatusBadge, fmt, type Column } from "@/components/kit";
import { Button } from "@/components/ui/button";

import { tl, tmap } from "@/lib/i18n";
const COLUMNS: Column<AttendanceHistoryRow>[] = tmap([
  { key: "d", header: "Sana", cell: (x) => <span className="num">{fmt.date(x.date)}</span>, sortValue: (x) => x.date },
  { key: "c", header: "Kurs", cell: (x) => x.courseName },
  { key: "t", header: "Mavzu", cell: (x) => x.topic || "—" },
  { key: "m", header: "Holat", cell: (x) => <StatusBadge kind="mark" value={x.mark} /> },
], ["header"]);

export function AttendanceHistoryTable({ rows, loading, error }: { rows: AttendanceHistoryRow[] | undefined; loading?: boolean; error?: ApiError | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const record = openId ? rows?.find((r) => r.id === openId) ?? null : null;
  return (
    <>
      <DataTable caption={tl("Davomat tarixi")} rows={rows} loading={loading} error={error} rowKey={(x) => x.id} pageSize={20} columns={COLUMNS}
        onRowClick={(x) => setOpenId(x.id)} rowLabel={(x) => tl("{0}, {1}: {2} — batafsil", fmt.date(x.date), x.courseName, MARK[x.mark][0])} selectedKey={openId} />
      <AttendanceDetails record={record} onClose={() => setOpenId(null)} />
    </>
  );
}

function AttendanceDetails({ record, onClose }: { record: AttendanceHistoryRow | null; onClose: () => void }) {
  const row = (k: string, v: React.ReactNode) => <><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{v}</dd></>;
  return (
    <Modal open={!!record} onClose={onClose} title={tl("Davomat yozuvi")} description={record ? `${fmt.weekdayFirst(record.date)} · ${record.courseName}` : undefined}
      footer={<Button onClick={onClose}>{tl("Yopish")}</Button>}>
      {record && (
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
          {row(tl("Sana"), <span className="num">{fmt.date(record.date)}, {record.start}–{record.end}</span>)}
          {row(tl("Kurs"), record.courseName)}
          {row(tl("Guruh"), record.groupName)}
          {row(tl("Ustoz"), record.teacherName)}
          {row(tl("Dars mavzusi"), record.topic || "—")}
          {row(tl("Holat"), <StatusBadge kind="mark" value={record.mark} />)}
          {record.note && row(tl("Izoh"), <span className="font-normal">{record.note}</span>)}
        </dl>
      )}
    </Modal>
  );
}
