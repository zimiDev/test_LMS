
import { tl } from "@/lib/i18n";/**
 * Simple one-sheet export for list screens (students, payments, debts…).
 * Uses exceljs, the same library as the accounting workbook, so the app ships
 * one spreadsheet library. Header row is bold and frozen, with an autofilter.
 */
export type WorksheetRows = (string | number | null)[][];

/** `preamble`: optional lines above the table (report title, period, branch, totals) so the file says what it contains. */
export async function downloadWorksheet(rows: WorksheetRows, fileName: string, sheetName = tl("Ro'yxat"), preamble: WorksheetRows = []) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = tl("Kingdom Education LMS");
  const top = preamble.length;
  const ws = wb.addWorksheet(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31), { views: [{ state: "frozen", ySplit: top + 1 }] });
  preamble.forEach((r) => ws.addRow(r.map((v) => (v === null || v === undefined ? "" : v))));
  if (top) ws.getRow(1).font = { bold: true, size: 13 };
  rows.forEach((r) => ws.addRow(r.map((v) => (v === null || v === undefined ? "" : v))));
  const header = ws.getRow(top + 1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF641C6C" } }; });
  const width = rows[0]?.length ?? 0;
  for (let i = 1; i <= width; i += 1) {
    const longest = Math.max(...rows.slice(0, 200).map((r) => String(r[i - 1] ?? "").length));
    ws.getColumn(i).width = Math.min(40, Math.max(10, longest + 2));
    if (rows.slice(1).every((r) => typeof r[i - 1] === "number" || r[i - 1] === null || r[i - 1] === "")) ws.getColumn(i).numFmt = "#,##0";
  }
  if (width) ws.autoFilter = { from: { row: top + 1, column: 1 }, to: { row: top + 1, column: width } };
  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
