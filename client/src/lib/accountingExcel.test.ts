/**
 * Monthly accounting workbook: the downloaded file must say what the screen says —
 * month, branch, document status (a draft never looks approved), missing expense source
 * (not a zero) and the same totals.
 */
import { beforeEach, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import type { AccountingMonthly, Session } from "@/api/contracts";
import { handleMockRequest, resetMockDb } from "@/mock/server";
import { buildAccountingWorkbook } from "./accountingExcel";
import { uzMonth } from "./format";

const login = (username: string) => handleMockRequest<Session>({ method: "POST", path: "/auth/login", query: {}, body: { username, password: "demo1234" } });
const pad = (n: number) => String(n).padStart(2, "0");
const monthsAgo = (n: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

async function workbookFor(month: string, branchId: string | undefined, scope: string) {
  const s = login("director.demo");
  const { report } = handleMockRequest<AccountingMonthly>({ method: "GET", path: "/accounting/monthly", query: { month, ...(branchId ? { branchId } : {}) }, token: s.token });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildAccountingWorkbook(report, scope) as ArrayBuffer);
  return { report, wb };
}
const text = (v: unknown) => String(v ?? "");

beforeEach(() => resetMockDb(new Date()));

describe("monthly accounting workbook", () => {
  it("marks a draft as Qoralama on every sheet and carries month and branch", async () => {
    const month = monthsAgo(1); // the simulated month-end job leaves last month as an automatic draft
    const { report, wb } = await workbookFor(month, undefined, "Barcha filiallar");
    expect(report.status).toBe("draft");
    expect(wb.worksheets).toHaveLength(6);
    for (const ws of wb.worksheets) {
      expect(text(ws.getCell("A3").value)).toMatch(/^HUJJAT HOLATI: QORALAMA/);
      expect(text(ws.getCell("A2").value)).toContain(uzMonth(month));
      expect(text(ws.getCell("A2").value)).toContain("Barcha filiallar");
    }
    expect(wb.subject).toBe("Hujjat holati: Qoralama");
  });
  it("marks a branch that was never prepared as Tayyorlanmagan, with the branch name", async () => {
    const { report, wb } = await workbookFor(monthsAgo(1), "b-chi", "Chilonzor filiali");
    expect(report.status).toBe("live");
    expect(text(wb.worksheets[0].getCell("A3").value)).toMatch(/^HUJJAT HOLATI: TAYYORLANMAGAN/);
    expect(text(wb.worksheets[0].getCell("A2").value)).toContain("Chilonzor filiali");
  });
  it("says Tasdiqlangan for the approved month and never calls a check result approval", async () => {
    const { report, wb } = await workbookFor(monthsAgo(2), undefined, "Barcha filiallar");
    expect(report.status).toBe("approved");
    expect(text(wb.worksheets[0].getCell("A3").value)).toMatch(/^HUJJAT HOLATI: TASDIQLANGAN/);
    const cells: string[] = [];
    wb.worksheets[0].eachRow((r) => r.eachCell((c) => cells.push(text(c.value))));
    expect(cells.some((c) => c.startsWith("Moslik tekshiruvi (reconciliation) — bu tasdiqlash emas"))).toBe(true);
  });
  it("shows the missing expense source as text, not as an empty or zero amount", async () => {
    const { report, wb } = await workbookFor(monthsAgo(1), undefined, "Barcha filiallar");
    expect(report.totals.expenses).toBeNull();
    const s01 = wb.worksheets[0];
    const head = s01.getRow(5).values as unknown[];
    const col = head.indexOf("Xarajatlar");
    expect(col).toBeGreaterThan(0);
    for (let i = 6; i < 6 + report.sheets[0].rows.length; i += 1) expect(s01.getRow(i).getCell(col).value).toBe("Manba yo'q");
    const cells: string[] = [];
    s01.eachRow((r) => r.eachCell((c) => cells.push(text(c.value))));
    expect(cells.some((c) => /Xarajatlar: manba yo'q .* Bu 0 emas/.test(c))).toBe(true);
    expect(text(wb.worksheets[5].getCell("A4").value)).toMatch(/^Manba yo'q/);
  });
  it("keeps the screen totals: 01 totals row = report totals", async () => {
    const { report, wb } = await workbookFor(monthsAgo(1), "b-chi", "Chilonzor filiali");
    const s01 = wb.worksheets[0];
    const head = s01.getRow(5).values as unknown[];
    const totalsRow = s01.getRow(6 + report.sheets[0].rows.length);
    const val = (label: string) => { const c = totalsRow.getCell(head.indexOf(label)).value as { result?: number } | number; return typeof c === "number" ? c : c?.result; };
    expect(text(totalsRow.getCell(1).value)).toMatch(/^JAMI/);
    const labels = report.sheets[0].columns;
    const label = (key: string) => labels.find((c) => c.key === key)!.label;
    expect(val(label("charges"))).toBe(report.totals.charged);
    expect(val(label("closing"))).toBe(report.totals.closing);
    expect(val(label("debt"))).toBe(report.totals.debt);
  });
});
