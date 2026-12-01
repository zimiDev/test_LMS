/** Role-specific report views. Academic data only вЂ” finance lives in the FMS. */
import type { AdminReport, BranchReport, NetworkReport, TeacherReport } from "@/api/contracts";
import { Bars } from "@/components/Bars";
import { DataTable, EmptyState, Kpi, KpiRow, Meter, Panel, RateBadge, Segmented, fmt } from "@/components/kit";
import { exportXlsx } from "@/lib/exportXlsx";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

export function ExportButton({ rows, file }: { rows: (string | number | null)[][]; file: string }) {
  return <Button variant="outline" onClick={() => exportXlsx(rows, file)}><Download />Excel</Button>;
}

export function BranchKpis({ r }: { r: BranchReport }) {
  const last = r.growth.at(-1)?.value ?? 0; const prev = r.growth.at(-2)?.value ?? 0;
  return (
    <KpiRow>
      <Kpi label="Faol o'quvchilar (hozir)" value={r.activeStudents} hint={`${last - prev >= 0 ? "+" : ""}${last - prev} o'tgan oy oxiriga nisbatan`} />
      <Kpi label="Guruhlar bandligi (hozir)" value={fmt.pct(r.groupOccupancy)} hint="band o'rinlar / sig'im" />
      <Kpi label="Davomat (30 kun)" value={fmt.pct(r.attendanceRate)} tone={(r.attendanceRate ?? 100) < 85 ? "warning" : undefined} hint="kelgan va kechikkanlar ulushi" />
      <Kpi label="O'rtacha baho (30 kun)" value={fmt.grade(r.averageGrade)} hint="12 ballik tizimda" />
      <Kpi label="Saqlanish (90 kun)" value={fmt.pct(r.retention)} hint="o'qishni to'xtatmaganlar" />
      <Kpi label="Xonalar bandligi (hafta)" value={fmt.pct(r.roomUtilization)} hint="darslar soati / ish soatlari" />
    </KpiRow>
  );
}

export function BranchCharts({ r, months, onMonths }: { r: BranchReport; months: string; onMonths: (m: string) => void }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title="Faol o'quvchilar soni — oyma-oy" actions={<Segmented label="Davr" value={months} onChange={onMonths} options={[{ value: "6", label: "6 oy" }, { value: "12", label: "12 oy" }]} />}>
        <Bars data={r.growth} label="Faol o'quvchilar soni" yLabel="O'quvchilar" period={`So'nggi ${months} oy · har oyning oxirgi kunidagi holat`} compareLabel="o'tgan oyga nisbatan" />
      </Panel>
      <Panel title="Kurslar: faol o'quvchilar va o'rtacha baho">
        <DataTable caption="Kurslar" rows={r.courses} rowKey={(c) => c.id} columns={[
          { key: "n", header: "Kurs", cell: (c) => c.name },
          { key: "s", header: "O'quvchilar", cell: (c) => <Meter value={c.students} max={Math.max(...r.courses.map((x) => x.students), 1)} label={String(c.students)} />, sortValue: (c) => c.students },
          { key: "g", header: "Baho", align: "right", cell: (c) => <span className="num">{fmt.grade(c.averageGrade)}</span> },
        ]} />
      </Panel>
    </div>
  );
}

export function BranchDetail({ r }: { r: BranchReport }) {
  return (
    <>
      <Panel title="Ustozlar: yuklama va natijalar">
        <DataTable caption="Ustozlar" rows={r.teachers} rowKey={(t) => t.id} columns={[
          { key: "n", header: "Ustoz", cell: (t) => <b>{t.name}</b>, sortValue: (t) => t.name },
          { key: "h", header: "Soat/hafta", align: "right", cell: (t) => <span className="num">{fmt.grade(t.weeklyHours)}</span>, sortValue: (t) => t.weeklyHours },
          { key: "g", header: "Guruhlar", align: "right", cell: (t) => t.groups },
          { key: "a", header: "O'quvchilar davomati", cell: (t) => <RateBadge value={t.attendanceRate} />, sortValue: (t) => t.attendanceRate },
          { key: "b", header: "O'rtacha baho", align: "right", cell: (t) => <span className="num">{fmt.grade(t.averageGrade)}</span>, sortValue: (t) => t.averageGrade },
          { key: "o", header: "Davomat o'z vaqtida", cell: (t) => <RateBadge value={t.onTime} warnBelow={90} />, sortValue: (t) => t.onTime },
        ]} />
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Guruhlar bandligi">
          <DataTable caption="Guruhlar" rows={r.groups} rowKey={(g) => g.id} columns={[
            { key: "n", header: "Guruh", cell: (g) => g.name, sortValue: (g) => g.name },
            { key: "o", header: "O'rinlar", cell: (g) => <Meter value={g.enrolled} max={g.capacity} label={`${g.enrolled}/${g.capacity}`} />, sortValue: (g) => g.enrolled / g.capacity },
            { key: "a", header: "Davomat", cell: (g) => <RateBadge value={g.attendanceRate} />, sortValue: (g) => g.attendanceRate },
          ]} />
        </Panel>
        <Panel title="Xonalar bandligi (haftalik)">
          <DataTable caption="Xonalar" rows={r.rooms} rowKey={(x) => x.id} columns={[
            { key: "n", header: "Xona", cell: (x) => x.name },
            { key: "u", header: "Bandlik", cell: (x) => <Meter value={x.utilization} label={`${x.utilization}%`} />, sortValue: (x) => x.utilization },
          ]} />
        </Panel>
      </div>
    </>
  );
}

export function branchRows(r: BranchReport) {
  return [["Ustoz", "Soat/hafta", "Guruhlar", "Davomat %", "O'rtacha baho", "Davomat o'z vaqtida %"], ...r.teachers.map((t) => [t.name, t.weeklyHours, t.groups, t.attendanceRate, t.averageGrade, t.onTime])];
}

export function NetworkTable({ r, onPick }: { r: NetworkReport; onPick?: (id: string) => void }) {
  const max = Math.max(1, ...r.branches.map((b) => b.activeStudents));
  return (
    <DataTable caption="Filiallar taqqoslash" rows={r.branches} rowKey={(b) => b.branchId} onRowClick={onPick ? (b) => onPick(b.branchId) : undefined} columns={[
      { key: "n", header: "Filial", cell: (b) => <b>{b.branchName}</b> },
      { key: "s", header: "Faol o'quvchilar", cell: (b) => <Meter value={b.activeStudents} max={max} label={String(b.activeStudents)} />, sortValue: (b) => b.activeStudents },
      { key: "gr", header: "O'sish (6 oy)", align: "right", cell: (b) => { const d = (b.growth.at(-1)?.value ?? 0) - (b.growth[0]?.value ?? 0); return <span className="num">{d >= 0 ? "+" : ""}{d}</span>; } },
      { key: "o", header: "Guruh bandligi", align: "right", cell: (b) => <span className="num">{fmt.pct(b.groupOccupancy)}</span>, sortValue: (b) => b.groupOccupancy },
      { key: "a", header: "Davomat", cell: (b) => <RateBadge value={b.attendanceRate} warnBelow={85} />, sortValue: (b) => b.attendanceRate },
      { key: "g", header: "O'rtacha baho", align: "right", cell: (b) => <span className="num">{fmt.grade(b.averageGrade)}</span>, sortValue: (b) => b.averageGrade },
      { key: "r", header: "Saqlanish", align: "right", cell: (b) => <span className="num">{fmt.pct(b.retention)}</span>, sortValue: (b) => b.retention },
      { key: "x", header: "Xona bandligi", align: "right", cell: (b) => <span className="num">{fmt.pct(b.roomUtilization)}</span> },
    ]} />
  );
}

export function AdminReportView({ r, days }: { r: AdminReport; days: string }) {
  const period = `So'nggi ${days} kun`;
  return (
    <>
      <KpiRow>
        <Kpi label={`Yangi o'quvchilar (${days} kun)`} value={r.newStudents.length} />
        <Kpi label={`O'tilgan darslar (${days} kun)`} value={r.lessonsHeld} />
        <Kpi label={`Bekor qilingan darslar (${days} kun)`} value={r.cancelledLessons} tone={r.cancelledLessons ? "warning" : undefined} />
        <Kpi label={`Davomat (${days} kun)`} value={fmt.pct(r.attendanceRate)} hint="kelgan va kechikkanlar ulushi" />
      </KpiRow>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Yangi ro'yxatdan o'tgan o'quvchilar — haftalik"><Bars data={r.registrations} label="Haftalik yangi o'quvchilar" yLabel="O'quvchilar" period={`${period} · har ustun bitta hafta`} compareLabel="o'tgan haftaga nisbatan" /></Panel>
        <Panel title="Yangi o'quvchilar">
          <DataTable caption="Yangi o'quvchilar" rows={r.newStudents} rowKey={(s) => s.id} pageSize={8} empty={<EmptyState title="Bu davrda yangi o'quvchi yo'q" />} columns={[
            { key: "n", header: "O'quvchi", cell: (s) => <b>{s.name}</b> }, { key: "d", header: "Sana", cell: (s) => fmt.date(s.registeredAt) }, { key: "g", header: "Guruhlar", cell: (s) => s.groups || "вЂ”" },
          ]} />
        </Panel>
      </div>
      <Panel title="Guruhlar: o'rinlar va davomat">
        <DataTable caption="Guruhlar" rows={r.groups} rowKey={(g) => g.id} columns={[
          { key: "n", header: "Guruh", cell: (g) => g.name, sortValue: (g) => g.name },
          { key: "o", header: "O'rinlar", cell: (g) => <Meter value={g.enrolled} max={g.capacity} label={`${g.enrolled}/${g.capacity}`} />, sortValue: (g) => g.enrolled / g.capacity },
          { key: "a", header: "Davomat", cell: (g) => <RateBadge value={g.attendanceRate} />, sortValue: (g) => g.attendanceRate },
        ]} />
      </Panel>
    </>
  );
}

export function TeacherReportView({ r }: { r: TeacherReport }) {
  return (
    <>
      <Panel title="Guruhlarim">
        <DataTable caption="Guruhlarim" rows={r.groups} rowKey={(g) => g.id} columns={[
          { key: "n", header: "Guruh", cell: (g) => <b>{g.name}</b> }, { key: "s", header: "O'quvchilar", align: "right", cell: (g) => g.students },
          { key: "a", header: "Davomat", cell: (g) => <RateBadge value={g.attendanceRate} /> }, { key: "g", header: "O'rtacha baho", align: "right", cell: (g) => <span className="num">{fmt.grade(g.averageGrade)}</span> },
        ]} />
      </Panel>
      <Panel title="E'tibor talab qiladigan o'quvchilar">
        <DataTable caption="Xavf ostidagi o'quvchilar" rows={r.atRisk} rowKey={(s) => s.studentId + s.groupName} empty={<EmptyState title="Hamma o'quvchilar yaxshi natija ko'rsatmoqda" />} columns={[
          { key: "n", header: "O'quvchi", cell: (s) => <b>{s.name}</b> }, { key: "g", header: "Guruh", cell: (s) => s.groupName }, { key: "r", header: "Sabab", cell: (s) => <span className="text-warning">{s.reason}</span> },
        ]} />
      </Panel>
    </>
  );
}
