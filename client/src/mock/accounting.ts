/**
 * Monthly accounting workbook v2 (6 sheets + reconciliation checks), built only from stored records.
 *
 *  01 Oylik xulosa          — per branch: opening balance, charges, discounts, adjustments, receipts, refunds, expenses, closing, debt, advances
 *  02 Hisoblanganlar        — every charge of the billing month (price, discount, net)
 *  03 To'lovlar             — every receipt of the month, one row per course/month it was applied to (a split receipt
 *                             shows its allocations; its total is counted once, in "Kvitansiya summasi")
 *  04 Qarz va avanslar      — per student and course: opening, charges, applied payments, closing, days overdue; advance per student
 *  05 Chegirma va tuzatish  — discounts, adjustments, refunds, voided and corrected receipts
 *  06 Xarajatlar            — expenses: the LMS keeps no expense records, so the sheet is empty and says so (nothing is invented)
 *
 * Money is attributed to the student's home branch (as in the ledger), so each branch's roll-forward balances:
 *   closing = opening + charges − adjustments − receipts + refunds.
 * The mock builds the data; the browser writes the .xlsx (src/lib/accountingExcel.ts). The backend must produce the
 * same sheets, columns and checks — docs/API_CONTRACTS.md §Accounting, docs/BUSINESS_RULES.md §6.
 */
import type { MonthlyReport, ReconciliationCheck, ReportSheet, SheetColumn, SheetRow } from "@/api/contracts";
import { addDaysIso, monthEnd, monthStart, versionAt } from "@/domain/billing";
import { accountOf } from "./ledger";
import type { MockDb } from "./seed";

import { tl } from "@/lib/i18n";

const col = (key: string, label: string, type: SheetColumn["type"] = "text", width?: number): SheetColumn => ({ key, label, type, width });
const sum = (rows: SheetRow[], key: string) => rows.reduce((t, r) => t + (Number(r[key]) || 0), 0);

export function buildMonthlyReport(db: MockDb, month: string, branchId: string | null): Pick<MonthlyReport, "sheets" | "checks" | "totals" | "checksOk"> {
  const S = monthStart(month), E = monthEnd(month), before = addDaysIso(S, -1);
  const inB = (b: string) => !branchId || b === branchId;
  const branches = db.branches.filter((b) => inB(b.id));
  const bName = (id: string) => db.branches.find((b) => b.id === id)?.name ?? id;
  const student = (id: string) => db.students.find((s) => s.id === id);
  const sName = (id: string) => { const s = student(id); return s ? `${s.lastName} ${s.firstName}` : "—"; };
  const sCode = (id: string) => student(id)?.code ?? id;
  const course = (id: string) => db.courses.find((c) => c.id === id)?.name ?? "—";
  const enrollment = (id: string | null) => (id ? db.enrollments.find((x) => x.id === id) : undefined);
  const group = (id: string) => db.groups.find((g) => g.id === id)?.name ?? "—";
  const enrLabel = (id: string | null) => { const e = enrollment(id); return e ? `${course(e.courseId)} · ${group(e.groupId)}` : "—"; };
  const method = (id: string) => db.paymentMethods.find((m) => m.id === id)?.name ?? id;

  // A receipt can be dated before the registration day (an advance at the end of the month), so anyone who has paid by then counts too.
  const paidBy = new Set(db.payments.filter((p) => p.status === "active" && p.date <= E).map((p) => p.studentId));
  const students = db.students.filter((s) => inB(s.branchId) && (s.registeredAt.slice(0, 10) <= E || paidBy.has(s.id)));
  const accE = new Map(students.map((s) => [s.id, accountOf(db, s.id, E)]));
  const accP = new Map(students.map((s) => [s.id, accountOf(db, s.id, before)]));
  const monthObs = students.flatMap((s) => accE.get(s.id)!.obligations.filter((o) => o.month === month && o.status !== "frozen"));
  const txs = db.payments.filter((p) => p.status === "active" && inB(p.branchId) && p.date >= S && p.date <= E).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  const adjs = db.adjustments.filter((a) => inB(a.branchId) && a.date >= S && a.date <= E);

  // 02 — charges of the billing month
  const s02: SheetRow[] = [...monthObs].sort((a, b) => (bName(a.branchId) + a.dueDate + sName(a.studentId)).localeCompare(bName(b.branchId) + b.dueDate + sName(b.studentId))).map((o) => ({
    studentCode: sCode(o.studentId), studentName: sName(o.studentId), branch: bName(o.branchId), course: course(o.courseId), group: group(enrollment(o.enrollmentId)?.groupId ?? ""),
    month: o.month, dueDate: o.dueDate, price: o.baseAmount, discount: o.discountAmount, net: o.baseAmount - o.discountAmount, note: o.prorated ? tl("Qisman oy") : "",
  }));

  // 03 — receipts with their allocations (payment date ≠ billing month)
  const s03: SheetRow[] = [];
  for (const p of txs) {
    const base = { date: p.date, receiptNo: p.receiptNo, branch: bName(p.branchId), studentCode: sCode(p.studentId), studentName: sName(p.studentId), method: method(p.methodId), staff: p.createdByName };
    if (p.kind === "refund") { s03.push({ ...base, allocation: tl("Qaytarish"), month: "", amount: -p.amount, receiptTotal: -p.amount }); continue; }
    const allocs = (accE.get(p.studentId) ?? accountOf(db, p.studentId, E)).allocations.filter((a) => a.paymentId === p.id);
    const lines: { allocation: string; month: string; amount: number }[] = allocs.map((a) => ({ allocation: enrLabel(a.enrollmentId), month: a.month, amount: a.amount }));
    const rest = p.amount - lines.reduce((t, l) => t + l.amount, 0);
    if (rest > 0) lines.push({ allocation: tl("Avans (keyingi oylar uchun)"), month: "", amount: rest });
    lines.forEach((l, i) => s03.push({ ...base, ...l, receiptTotal: i === 0 ? p.amount : null }));
  }

  // 04 — debts and advances per student and course
  const s04: SheetRow[] = [];
  for (const s of [...students].sort((a, b) => (bName(a.branchId) + a.lastName + a.firstName).localeCompare(bName(b.branchId) + b.lastName + b.firstName))) {
    const e2 = accE.get(s.id)!, p2 = accP.get(s.id)!;
    let first = true;
    for (const e of db.enrollments.filter((x) => x.studentId === s.id && x.billing)) {
      const open = (obs: typeof e2.obligations, until: string) => obs.filter((o) => o.enrollmentId === e.id && o.status !== "frozen" && o.periodStart <= until).reduce((t, o) => t + o.balance, 0);
      const opening = open(p2.obligations, before), closing = open(e2.obligations, E);
      const charges = monthObs.filter((o) => o.enrollmentId === e.id).reduce((t, o) => t + o.baseAmount - o.discountAmount, 0);
      const adjustments = adjs.filter((a) => a.enrollmentId === e.id).reduce((t, a) => t + a.amount, 0);
      const overdueDays = Math.max(0, ...e2.obligations.filter((o) => o.enrollmentId === e.id && o.periodStart <= E).map((o) => o.overdueDays));
      const credit = first ? e2.credit : 0;
      if (!opening && !closing && !charges && !adjustments && !credit) continue;
      s04.push({ studentCode: s.code, studentName: `${s.lastName} ${s.firstName}`, branch: bName(s.branchId), course: course(e.courseId), group: group(e.groupId),
        opening, charges, adjustments, applied: opening + charges - adjustments - closing, closing, overdueDays, credit });
      first = false;
    }
    if (first && e2.credit > 0) s04.push({ studentCode: s.code, studentName: `${s.lastName} ${s.firstName}`, branch: bName(s.branchId), course: "—", group: "—", opening: 0, charges: 0, adjustments: 0, applied: 0, closing: 0, overdueDays: 0, credit: e2.credit });
  }

  // 05 — discounts, adjustments, refunds, voided/corrected receipts
  const s05: SheetRow[] = [
    ...monthObs.filter((o) => o.discountAmount > 0).map((o) => {
      const e = enrollment(o.enrollmentId)!;
      const v = e.billing ? versionAt(e.billing, o.periodStart) : undefined;
      return { date: o.periodStart, type: tl("Chegirma"), studentCode: sCode(o.studentId), studentName: sName(o.studentId), branch: bName(o.branchId), course: course(o.courseId), amount: o.discountAmount, reason: v?.discount.reason || "—", linked: tl("{0} hisobi", o.month), staff: v?.setBy || "—" };
    }),
    ...adjs.map((a) => { const o = monthObs.find((x) => x.id === a.obligationId); return { date: a.date, type: tl("Tuzatish (kamaytirish)"), studentCode: sCode(a.studentId), studentName: sName(a.studentId), branch: bName(a.branchId), course: course(enrollment(a.enrollmentId)?.courseId ?? ""), amount: a.amount, reason: a.reason, linked: o ? tl("{0} hisobi", o.month) : a.obligationId, staff: a.createdByName }; }),
    ...txs.filter((p) => p.kind === "refund").map((p) => ({ date: p.date, type: tl("Qaytarish"), studentCode: sCode(p.studentId), studentName: sName(p.studentId), branch: bName(p.branchId), course: enrLabel(p.enrollmentId), amount: p.amount, reason: p.note || "—", linked: p.receiptNo, staff: p.createdByName })),
    ...db.payments.filter((p) => p.status === "voided" && inB(p.branchId) && ((p.voidedAt ?? "").slice(0, 7) === month || p.date.slice(0, 7) === month)).map((p) => {
      const fixed = p.correctedBy ? db.payments.find((x) => x.id === p.correctedBy) : undefined;
      return { date: (p.voidedAt ?? p.date).slice(0, 10), type: fixed ? tl("Tuzatilgan to'lov") : tl("Bekor qilingan to'lov"), studentCode: sCode(p.studentId), studentName: sName(p.studentId), branch: bName(p.branchId), course: enrLabel(p.enrollmentId), amount: p.amount, reason: p.voidReason, linked: fixed ? `${p.receiptNo} → ${fixed.receiptNo}` : p.receiptNo, staff: p.voidedByName };
    }),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)));

  // 01 — summary per branch
  const s01: SheetRow[] = branches.map((b) => {
    const ids = students.filter((s) => s.branchId === b.id).map((s) => s.id);
    const net = (m: Map<string, ReturnType<typeof accountOf>>) => ids.reduce((t, id) => { const a = m.get(id)!; return t + a.debt - a.credit; }, 0);
    const bObs = monthObs.filter((o) => student(o.studentId)?.branchId === b.id);
    const bTx = txs.filter((p) => p.branchId === b.id);
    return {
      branch: b.name, opening: net(accP), charges: bObs.reduce((t, o) => t + o.baseAmount - o.discountAmount, 0), discounts: bObs.reduce((t, o) => t + o.discountAmount, 0),
      adjustments: adjs.filter((a) => a.branchId === b.id).reduce((t, a) => t + a.amount, 0),
      received: bTx.filter((p) => p.kind === "payment").reduce((t, p) => t + p.amount, 0), refunds: bTx.filter((p) => p.kind === "refund").reduce((t, p) => t + p.amount, 0),
      expenses: null, closing: net(accE), debt: ids.reduce((t, id) => t + accE.get(id)!.debt, 0), credit: ids.reduce((t, id) => t + accE.get(id)!.credit, 0),
    };
  });

  const NOTE_EXPENSES = tl("Manba yo'q: LMS xarajatlarni yuritmaydi. Ma'lumot to'qib chiqarilmaydi — xarajatlar moliya tizimidan qo'shiladi.");
  const sheets: ReportSheet[] = [
    { code: "01", name: tl("01 Oylik xulosa"), title: tl("Oylik xulosa (filiallar bo'yicha)"), rows: s01, totalKeys: ["opening", "charges", "discounts", "adjustments", "received", "refunds", "closing", "debt", "credit"],
      note: tl("Yakuniy qoldiq = boshlang'ich + hisoblangan − tuzatishlar − qabul qilingan + qaytarilgan. Xarajatlar: {0}", tl("manba yo'q")),
      columns: [col("branch", tl("Filial"), "text", 16), col("opening", tl("Boshlang'ich qoldiq"), "money"), col("charges", tl("Hisoblangan (chegirmadan keyin)"), "money"), col("discounts", tl("Chegirmalar"), "money"), col("adjustments", tl("Tuzatishlar"), "money"), col("received", tl("Qabul qilingan"), "money"), col("refunds", tl("Qaytarilgan"), "money"), col("expenses", tl("Xarajatlar"), "money"), col("closing", tl("Yakuniy qoldiq"), "money"), col("debt", tl("Oy oxiridagi qarz"), "money"), col("credit", tl("Avanslar"), "money")] },
    { code: "02", name: tl("02 Hisoblanganlar"), title: tl("Hisoblangan oylik to'lovlar"), rows: s02, totalKeys: ["price", "discount", "net"],
      columns: [col("studentCode", tl("O'quvchi ID"), "id"), col("studentName", tl("F.I.Sh."), "text", 24), col("branch", tl("Filial"), "text", 14), col("course", tl("Kurs"), "text", 22), col("group", tl("Guruh"), "text", 18), col("month", tl("Hisob oyi"), "id", 11), col("dueDate", tl("To'lov sanasi"), "date"), col("price", tl("Kurs narxi"), "money"), col("discount", tl("Chegirma"), "money"), col("net", tl("Sof hisoblangan"), "money"), col("note", tl("Izoh"), "text", 12)] },
    { code: "03", name: tl("03 To'lovlar"), title: tl("To'lovlar va ularning taqsimoti"), rows: s03, totalKeys: ["amount", "receiptTotal"],
      note: tl("Bir kvitansiya bir necha kursga bo'linsa, har bir qism alohida qatorda. Kvitansiya summasi faqat birinchi qatorda — jami tushumga bir marta kiradi."),
      columns: [col("date", tl("To'lov sanasi"), "date"), col("receiptNo", tl("Kvitansiya"), "id", 18), col("branch", tl("Filial"), "text", 14), col("studentCode", tl("O'quvchi ID"), "id"), col("studentName", tl("F.I.Sh."), "text", 24), col("allocation", tl("Kurs / taqsimot"), "text", 30), col("month", tl("Hisob oyi"), "id", 11), col("amount", tl("Summa"), "money"), col("receiptTotal", tl("Kvitansiya summasi"), "money"), col("method", tl("To'lov usuli"), "text", 22), col("staff", tl("Qabul qilgan"), "text", 20)] },
    { code: "04", name: tl("04 Qarz va avanslar"), title: tl("Qarzlar va avanslar (o'quvchi va kurs bo'yicha)"), rows: s04, totalKeys: ["opening", "charges", "adjustments", "applied", "closing", "credit"],
      columns: [col("studentCode", tl("O'quvchi ID"), "id"), col("studentName", tl("F.I.Sh."), "text", 24), col("branch", tl("Filial"), "text", 14), col("course", tl("Kurs"), "text", 20), col("group", tl("Guruh"), "text", 18), col("opening", tl("Boshlang'ich qoldiq"), "money"), col("charges", tl("Hisoblangan"), "money"), col("adjustments", tl("Tuzatishlar"), "money"), col("applied", tl("To'langan (shu oy)"), "money"), col("closing", tl("Yakuniy qoldiq"), "money"), col("overdueDays", tl("Kechikish (kun)"), "int"), col("credit", tl("Avans"), "money")] },
    { code: "05", name: tl("05 Chegirma va tuzatish"), title: tl("Chegirmalar, tuzatishlar va qaytarishlar"), rows: s05, totalKeys: [],
      columns: [col("date", tl("Sana"), "date"), col("type", tl("Turi"), "text", 20), col("studentCode", tl("O'quvchi ID"), "id"), col("studentName", tl("F.I.Sh."), "text", 24), col("branch", tl("Filial"), "text", 14), col("course", tl("Kurs"), "text", 22), col("amount", tl("Summa"), "money"), col("reason", tl("Sabab"), "text", 30), col("linked", tl("Bog'liq to'lov / kvitansiya"), "text", 24), col("staff", tl("Mas'ul xodim"), "text", 20)] },
    { code: "06", name: tl("06 Xarajatlar"), title: tl("Xarajatlar"), rows: [], totalKeys: [], note: NOTE_EXPENSES,
      columns: [col("date", tl("Sana"), "date"), col("branch", tl("Filial"), "text", 14), col("category", tl("Toifa"), "text", 18), col("description", tl("Tavsif"), "text", 30), col("amount", tl("Summa"), "money"), col("document", tl("Hujjat raqami"), "text", 16)] },
  ];

  const t = (k: string) => sum(s01, k);
  const check = (id: string, label: string, expected: number, actual: number): ReconciliationCheck => ({ id, label, expected, actual, ok: expected === actual });
  const receipts = new Set(s03.map((r) => r.receiptNo)).size;
  const complete = txs.filter((p) => p.receiptNo && p.methodId && p.createdByName && p.studentId).length;
  const checks = [
    check("receipts", tl("03 Kvitansiyalar jami = 01 Qabul qilingan − qaytarilgan"), t("received") - t("refunds"), sum(s03, "receiptTotal")),
    check("allocations", tl("03 Taqsimot jami = 03 Kvitansiyalar jami (har bir kvitansiya bir marta)"), sum(s03, "receiptTotal"), sum(s03, "amount")),
    check("charges", tl("02 Sof hisoblangan jami = 01 Hisoblangan"), t("charges"), sum(s02, "net")),
    check("discounts", tl("02 Chegirmalar jami = 01 Chegirmalar"), t("discounts"), sum(s02, "discount")),
    check("debts", tl("04 Yakuniy qoldiq jami = 01 Oy oxiridagi qarz"), t("debt"), sum(s04, "closing")),
    check("credit", tl("04 Avanslar jami = 01 Avanslar"), t("credit"), sum(s04, "credit")),
    check("rollforward", tl("Boshlang'ich + hisoblangan − tuzatishlar − qabul qilingan + qaytarilgan = yakuniy qoldiq"), t("closing"), t("opening") + t("charges") - t("adjustments") - t("received") + t("refunds")),
    check("complete", tl("Har bir to'lovda kvitansiya, usul va qabul qilgan xodim bor"), txs.length, complete),
  ];
  const idByCode = new Map(db.students.map((s) => [s.code, s.id]));
  for (const sh of sheets) {
    for (const row of sh.rows) if (typeof row.studentCode === "string" && !row.studentId) row.studentId = idByCode.get(row.studentCode) ?? null;
    for (const c of sh.columns) if (c.key === "studentName") c.link = "student";
  }
  return {
    sheets, checks, checksOk: checks.every((c) => c.ok),
    totals: { opening: t("opening"), charged: t("charges"), discounts: t("discounts"), adjustments: t("adjustments"), received: t("received"), refunds: t("refunds"), net: t("received") - t("refunds"),
      expenses: null, closing: t("closing"), debt: t("debt"), credit: t("credit"), transactions: txs.length, receipts },
  };
}
