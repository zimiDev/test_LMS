/** Role-specific report views. Academic data only — finance lives in the FMS. */
import type { AdminReport, BranchReport, NetworkReport, TeacherReport } from "@/api/contracts";
import { Bars } from "@/components/Bars";
import { DataTable, EmptyState, Kpi, KpiRow, Meter, Panel, RateBadge, Segmented, fmt } from "@/components/kit";
import { downloadWorksheet } from "@/lib/excel";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";

import { tl } from "@/lib/i18n";
export function ExportButton({ rows, file }: { rows: (string | number | null)[][]; file: string }) {
  return <Button variant="outline" onClick={() => downloadWorksheet(rows, file)}><Download />{tl("Excel")}</Button>;
}

export function BranchKpis({ r }: { r: BranchReport }) {
  const last = r.growth.at(-1)?.value ?? 0; const prev = r.growth.at(-2)?.value ?? 0;
  return (
    <KpiRow>
      <Kpi label={tl("Faol o'quvchilar (hozir)")} value={r.activeStudents} hint={tl("{0}{1} o'tgan oy oxiriga nisbatan", last - prev >= 0 ? "+" : "", last - prev)} />
      <Kpi label={tl("Guruhlar bandligi (hozir)")} value={fmt.pct(r.groupOccupancy)} hint={tl("band o'rinlar / sig'im")} />
      <Kpi label={tl("Davomat (30 kun)")} value={fmt.pct(r.attendanceRate)} tone={(r.attendanceRate ?? 100) < 85 ? "warning" : undefined} hint={tl("kelgan va kechikkanlar ulushi")} />
      <Kpi label={tl("O'rtacha baho (30 kun)")} value={fmt.grade(r.averageGrade)} hint={tl("12 ballik tizimda")} />
      <Kpi label={tl("Saqlanish (90 kun)")} value={fmt.pct(r.retention)} hint={tl("o'qishni to'xtatmaganlar")} />
      <Kpi label={tl("Xonalar bandligi (hafta)")} value={fmt.pct(r.roomUtilization)} hint={tl("darslar soati / ish soatlari")} />
    </KpiRow>
  );
}

export function BranchCharts({ r, months, onMonths }: { r: BranchReport; months: string; onMonths: (m: string) => void }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title={tl("Faol o'quvchilar soni — oyma-oy")} actions={<Segmented label={tl("Davr")} value={months} onChange={onMonths} options={[{ value: "6", label: tl("6 oy") }, { value: "12", label: tl("12 oy") }]} />}>
        <Bars data={r.growth} label={tl("Faol o'quvchilar soni")} yLabel={tl("O'quvchilar")} period={tl("So'nggi {0} oy · har oyning oxirgi kunidagi holat", months)} compareLabel={tl("o'tgan oyga nisbatan")} />
      </Panel>
      <Panel title={tl("Kurslar: faol o'quvchilar va o'rtacha baho")}>
        <DataTable caption={tl("Kurslar")} rows={r.courses} rowKey={(c) => c.id} columns={[
          { key: "n", header: tl("Kurs"), cell: (c) => c.name },
          { key: "s", header: tl("O'quvchilar"), cell: (c) => <Meter value={c.students} max={Math.max(...r.courses.map((x) => x.students), 1)} label={String(c.students)} />, sortValue: (c) => c.students },
          { key: "g", header: tl("Baho"), align: "right", cell: (c) => <span className="num">{fmt.grade(c.averageGrade)}</span> },
        ]} />
      </Panel>
    </div>
  );
}

export function BranchDetail({ r }: { r: BranchReport }) {
  return (
    <>
      <Panel title={tl("Ustozlar: yuklama va natijalar")}>
        <DataTable caption={tl("Ustozlar")} rows={r.teachers} rowKey={(t) => t.id} columns={[
          { key: "n", header: tl("Ustoz"), cell: (t) => <b>{t.name}</b>, sortValue: (t) => t.name },
          { key: "h", header: tl("Soat/hafta"), align: "right", cell: (t) => <span className="num">{fmt.grade(t.weeklyHours)}</span>, sortValue: (t) => t.weeklyHours },
          { key: "g", header: tl("Guruhlar"), align: "right", cell: (t) => t.groups },
          { key: "a", header: tl("O'quvchilar davomati"), cell: (t) => <RateBadge value={t.attendanceRate} />, sortValue: (t) => t.attendanceRate },
          { key: "b", header: tl("O'rtacha baho"), align: "right", cell: (t) => <span className="num">{fmt.grade(t.averageGrade)}</span>, sortValue: (t) => t.averageGrade },
          { key: "o", header: tl("Davomat o'z vaqtida"), cell: (t) => <RateBadge value={t.onTime} warnBelow={90} />, sortValue: (t) => t.onTime },
        ]} />
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={tl("Guruhlar bandligi")}>
          <DataTable caption={tl("Guruhlar")} rows={r.groups} rowKey={(g) => g.id} columns={[
            { key: "n", header: tl("Guruh"), cell: (g) => g.name, sortValue: (g) => g.name },
            { key: "o", header: tl("O'rinlar"), cell: (g) => <Meter value={g.enrolled} max={g.capacity} label={`${g.enrolled}/${g.capacity}`} />, sortValue: (g) => g.enrolled / g.capacity },
            { key: "a", header: tl("Davomat"), cell: (g) => <RateBadge value={g.attendanceRate} />, sortValue: (g) => g.attendanceRate },
          ]} />
        </Panel>
        <Panel title={tl("Xonalar bandligi (haftalik)")}>
          <DataTable caption={tl("Xonalar")} rows={r.rooms} rowKey={(x) => x.id} columns={[
            { key: "n", header: tl("Xona"), cell: (x) => x.name },
            { key: "u", header: tl("Bandlik"), cell: (x) => <Meter value={x.utilization} label={`${x.utilization}%`} />, sortValue: (x) => x.utilization },
          ]} />
        </Panel>
      </div>
    </>
  );
}

export function branchRows(r: BranchReport) {
  return [[tl("Ustoz"), tl("Soat/hafta"), tl("Guruhlar"), tl("Davomat %"), tl("O'rtacha baho"), tl("Davomat o'z vaqtida %")], ...r.teachers.map((t) => [t.name, t.weeklyHours, t.groups, t.attendanceRate, t.averageGrade, t.onTime])];
}

export function NetworkTable({ r, onPick }: { r: NetworkReport; onPick?: (id: string) => void }) {
  const max = Math.max(1, ...r.branches.map((b) => b.activeStudents));
  return (
    <DataTable caption={tl("Filiallar taqqoslash")} rows={r.branches} rowKey={(b) => b.branchId} onRowClick={onPick ? (b) => onPick(b.branchId) : undefined} columns={[
      { key: "n", header: tl("Filial"), cell: (b) => <b>{b.branchName}</b> },
      { key: "s", header: tl("Faol o'quvchilar"), cell: (b) => <Meter value={b.activeStudents} max={max} label={String(b.activeStudents)} />, sortValue: (b) => b.activeStudents },
      { key: "gr", header: tl("O'sish (6 oy)"), align: "right", cell: (b) => { const d = (b.growth.at(-1)?.value ?? 0) - (b.growth[0]?.value ?? 0); return <span className="num">{d >= 0 ? "+" : ""}{d}</span>; } },
      { key: "o", header: tl("Guruh bandligi"), align: "right", cell: (b) => <span className="num">{fmt.pct(b.groupOccupancy)}</span>, sortValue: (b) => b.groupOccupancy },
      { key: "a", header: tl("Davomat"), cell: (b) => <RateBadge value={b.attendanceRate} warnBelow={85} />, sortValue: (b) => b.attendanceRate },
      { key: "r", header: tl("Saqlanish"), align: "right", cell: (b) => <span className="num">{fmt.pct(b.retention)}</span>, sortValue: (b) => b.retention },
      { key: "x", header: tl("Xona bandligi"), align: "right", cell: (b) => <span className="num">{fmt.pct(b.roomUtilization)}</span> },
    ]} />
  );
}

export function AdminReportView({ r, days }: { r: AdminReport; days: string }) {
  const period = tl("So'nggi {0} kun", days);
  return (
    <>
      <KpiRow>
        <Kpi label={tl("Yangi o'quvchilar ({0} kun)", days)} value={r.newStudents.length} />
        <Kpi label={tl("O'tilgan darslar ({0} kun)", days)} value={r.lessonsHeld} />
        <Kpi label={tl("Bekor qilingan darslar ({0} kun)", days)} value={r.cancelledLessons} tone={r.cancelledLessons ? "warning" : undefined} />
        <Kpi label={tl("Davomat ({0} kun)", days)} value={fmt.pct(r.attendanceRate)} hint={tl("kelgan va kechikkanlar ulushi")} />
      </KpiRow>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={tl("Yangi ro'yxatdan o'tgan o'quvchilar — haftalik")}><Bars data={r.registrations} label={tl("Haftalik yangi o'quvchilar")} yLabel={tl("O'quvchilar")} period={tl("{0} · har ustun bitta hafta", period)} compareLabel={tl("o'tgan haftaga nisbatan")} /></Panel>
        <Panel title={tl("Yangi o'quvchilar")}>
          <DataTable caption={tl("Yangi o'quvchilar")} rows={r.newStudents} rowKey={(s) => s.id} pageSize={8} empty={<EmptyState title={tl("Bu davrda yangi o'quvchi yo'q")} />} columns={[
            { key: "n", header: tl("O'quvchi"), cell: (s) => <b>{s.name}</b> }, { key: "d", header: tl("Sana"), cell: (s) => fmt.date(s.registeredAt) }, { key: "g", header: tl("Guruhlar"), cell: (s) => s.groups || "—" },
          ]} />
        </Panel>
      </div>
      <Panel title={tl("Guruhlar: o'rinlar va davomat")}>
        <DataTable caption={tl("Guruhlar")} rows={r.groups} rowKey={(g) => g.id} columns={[
          { key: "n", header: tl("Guruh"), cell: (g) => g.name, sortValue: (g) => g.name },
          { key: "o", header: tl("O'rinlar"), cell: (g) => <Meter value={g.enrolled} max={g.capacity} label={`${g.enrolled}/${g.capacity}`} />, sortValue: (g) => g.enrolled / g.capacity },
          { key: "a", header: tl("Davomat"), cell: (g) => <RateBadge value={g.attendanceRate} />, sortValue: (g) => g.attendanceRate },
        ]} />
      </Panel>
    </>
  );
}

export function TeacherReportView({ r }: { r: TeacherReport }) {
  return (
    <>
      <Panel title={tl("Guruhlarim")}>
        <DataTable caption={tl("Guruhlarim")} rows={r.groups} rowKey={(g) => g.id} columns={[
          { key: "n", header: tl("Guruh"), cell: (g) => <b>{g.name}</b> }, { key: "s", header: tl("O'quvchilar"), align: "right", cell: (g) => g.students },
          { key: "a", header: tl("Davomat"), cell: (g) => <RateBadge value={g.attendanceRate} /> }, { key: "g", header: tl("O'rtacha baho"), align: "right", cell: (g) => <span className="num">{fmt.grade(g.averageGrade)}</span> },
        ]} />
      </Panel>
      <Panel title={tl("E'tibor talab qiladigan o'quvchilar")}>
        <DataTable caption={tl("Xavf ostidagi o'quvchilar")} rows={r.atRisk} rowKey={(s) => s.studentId + s.groupName} empty={<EmptyState title={tl("Hamma o'quvchilar yaxshi natija ko'rsatmoqda")} />} columns={[
          { key: "n", header: tl("O'quvchi"), cell: (s) => <b>{s.name}</b> }, { key: "g", header: tl("Guruh"), cell: (s) => s.groupName }, { key: "r", header: tl("Sabab"), cell: (s) => <span className="text-warning">{s.reason}</span> },
        ]} />
      </Panel>
    </>
  );
}
