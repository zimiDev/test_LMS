/**
 * Builds the monthly accounting workbook (.xlsx) from a MonthlyReport (6 sheets, see mock/accounting.ts).
 * Loaded on demand (exceljs is large) — only when someone presses "Excel".
 *
 * Every sheet: title + period/version line, frozen header row, autofilter,
 * typed cells (real numbers and dates, not text), a totals row that uses
 * SUBTOTAL so it follows the filter, and on "01 Umumiy" the reconciliation checks.
 */
import type { ColumnType, MonthlyReport, ReportSheet } from "@/api/contracts";
import { uzDate, uzMonth } from "./format";

import { reportStatusLabel, reportStatusMeaning } from "@/components/kit";
import { tl } from "@/lib/i18n";
const PURPLE = "FF641C6C", GOLD_SOFT = "FFFBF1DC", GREY = "FFF3F3F6", OK = "FF1C7A50", BAD = "FFB3261E", WARN = "FF9A5B00", WARN_SOFT = "FFFFF1D6", OK_SOFT = "FFE3F4EA";
/** Header area of every sheet: 1 title · 2 period/version · 3 document status · 4 note · 5 column titles. */
const HEAD = 5;
const FORMAT: Partial<Record<ColumnType, string>> = { money: "#,##0", int: "0", pct: '0.0"%"', date: "dd.mm.yyyy", datetime: "dd.mm.yyyy hh:mm" };
const WIDTH: Record<ColumnType, number> = { text: 18, id: 14, money: 16, int: 11, pct: 11, date: 13, datetime: 17 };

const toDate = (v: string) => { const [y, m, d] = v.slice(0, 10).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, Number(v.slice(11, 13)) || 0, Number(v.slice(14, 16)) || 0)); };
const colLetter = (n: number) => { let s = ""; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };

export async function buildAccountingWorkbook(r: MonthlyReport, scopeLabel: string) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = tl("Kingdom Education LMS");
  wb.created = new Date(r.generatedAt);
  wb.title = tl("Oylik buxgalteriya hisoboti — {0}", uzMonth(r.month));
  const statusWord = reportStatusLabel(r.status);
  wb.subject = tl("Hujjat holati: {0}", statusWord);
  const meta = tl("Davr: {0} · {1} · Versiya {2} · {3} · Yaratildi {4} ({5}){6}{7}", uzMonth(r.month), scopeLabel, r.version, statusWord, uzDate.dateTime(r.generatedAt), r.generatedByName, r.approvedAt ? tl(" · Tasdiqladi {0}, {1}", r.approvedByName, uzDate.dateTime(r.approvedAt)) : "", r.correctionReason ? tl(" · Tuzatish sababi: {0}", r.correctionReason) : "");
  const final = r.status === "approved" || r.status === "archived";
  const banner = tl("HUJJAT HOLATI: {0} — {1}", statusWord.toLocaleUpperCase(), reportStatusMeaning(r.status));
  const noExpenses = r.totals.expenses === null;

  r.sheets.forEach((sheet: ReportSheet) => {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31), { views: [{ state: "frozen", ySplit: HEAD }], properties: { tabColor: { argb: PURPLE } }, pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const n = sheet.columns.length;
    ws.columns = sheet.columns.map((c) => ({ key: c.key, width: c.width ?? Math.max(WIDTH[c.type], Math.min(40, c.label.length + 2)) }));
    ws.getCell("A1").value = `${sheet.code}. ${sheet.title}`;
    ws.getCell("A1").font = { bold: true, size: 14, color: { argb: PURPLE } };
    ws.getCell("A2").value = meta;
    ws.getCell("A2").font = { size: 9, color: { argb: "FF555560" } };
    // Document status on every sheet, so a printed or forwarded sheet never looks approved when it is not.
    ws.getCell("A3").value = banner;
    ws.getCell("A3").font = { bold: true, size: 11, color: { argb: final ? OK : WARN } };
    ws.getCell("A3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: final ? OK_SOFT : WARN_SOFT } };
    if (sheet.note) { ws.getCell("A4").value = sheet.note; ws.getCell("A4").font = { size: 9, italic: true, color: { argb: sheet.rows.length ? "FF555560" : BAD } }; }
    const header = ws.getRow(HEAD);
    sheet.columns.forEach((c, i) => { header.getCell(i + 1).value = c.label; });
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.alignment = { vertical: "middle", wrapText: true };
    header.height = 32;
    header.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PURPLE } }; cell.border = { bottom: { style: "thin" } }; });

    sheet.rows.forEach((row, ri) => {
      const xr = ws.getRow(HEAD + 1 + ri);
      sheet.columns.forEach((c, ci) => {
        const v = row[c.key];
        const cell = xr.getCell(ci + 1);
        // Missing expense data is not zero: say so in the cell.
        if ((v === null || v === undefined) && c.key === "expenses" && noExpenses) { cell.value = tl("Manba yo'q"); cell.font = { italic: true, color: { argb: BAD } }; return; }
        if (v === null || v === undefined || v === "") { cell.value = null; return; }
        if ((c.type === "date" || c.type === "datetime") && typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) cell.value = toDate(v);
        else cell.value = v;
        if (FORMAT[c.type]) cell.numFmt = FORMAT[c.type]!;
      });
      if (ri % 2 === 1) xr.eachCell({ includeEmpty: true }, (cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } }; });
    });

    const first = HEAD + 1, last = HEAD + sheet.rows.length;
    const total = ws.getRow(last + 1);
    total.getCell(1).value = tl("JAMI ({0} qator)", sheet.rows.length);
    sheet.columns.forEach((c, ci) => {
      if (!sheet.totalKeys.includes(c.key)) return;
      const L = colLetter(ci + 1);
      const result = sheet.rows.reduce((t, row) => t + (Number(row[c.key]) || 0), 0);
      total.getCell(ci + 1).value = sheet.rows.length ? { formula: `SUBTOTAL(109,${L}${first}:${L}${last})`, result } : 0;
      total.getCell(ci + 1).numFmt = FORMAT[c.type] ?? "#,##0";
    });
    total.font = { bold: true };
    total.eachCell({ includeEmpty: true }, (cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GOLD_SOFT } }; cell.border = { top: { style: "thin" } }; });
    ws.autoFilter = { from: { row: HEAD, column: 1 }, to: { row: Math.max(HEAD, last), column: n } };

    if (sheet.code === "01") {
      let at = last + 4;
      ws.getCell(`A${at}`).value = tl("Moslik tekshiruvi (reconciliation) — bu tasdiqlash emas, hujjat holati: {0}", statusWord);
      ws.getCell(`A${at}`).font = { bold: true, size: 12, color: { argb: PURPLE } };
      at += 1;
      [tl("Tekshiruv"), tl("Kutilgan"), tl("Haqiqiy"), tl("Natija")].forEach((h, i) => { const c = ws.getRow(at).getCell(i === 0 ? 1 : i + 4); c.value = h; c.font = { bold: true }; });
      ws.mergeCells(at, 1, at, 4);
      r.checks.forEach((c, i) => {
        const row = ws.getRow(at + 1 + i);
        row.getCell(1).value = c.label;
        ws.mergeCells(at + 1 + i, 1, at + 1 + i, 4);
        row.getCell(5).value = c.expected; row.getCell(5).numFmt = "#,##0";
        row.getCell(6).value = c.actual; row.getCell(6).numFmt = "#,##0";
        row.getCell(7).value = c.ok ? "OK" : tl("FARQ: {0}", c.actual - c.expected);
        row.getCell(7).font = { bold: true, color: { argb: c.ok ? OK : BAD } };
      });
      if (noExpenses) {
        const row = ws.getRow(at + 2 + r.checks.length);
        row.getCell(1).value = tl("Xarajatlar: manba yo'q — xarajat ma'lumoti LMS'ga ulanmagan. Bu 0 emas; xarajatlar moliya tizimidan qo'shiladi.");
        row.getCell(1).font = { bold: true, color: { argb: BAD } };
      }
    }
  });
  return wb.xlsx.writeBuffer();
}

export async function downloadAccountingWorkbook(r: MonthlyReport, scopeLabel: string, fileScope = "") {
  const buffer = await buildAccountingWorkbook(r, scopeLabel);
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Kingdom-buxgalteriya-${r.month}${fileScope ? `-${fileScope}` : ""}${r.version ? `-v${r.version}` : ""}${r.status === "draft" ? "-qoralama" : r.status === "live" ? "-tayyorlanmagan" : ""}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
