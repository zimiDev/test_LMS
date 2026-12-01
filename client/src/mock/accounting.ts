/**
 * Monthly accounting workbook (10 sheets + reconciliation checks).
 *
 * The mock builds the report data; the browser turns it into .xlsx
 * (src/lib/accountingExcel.ts). The backend must produce the same sheets,
 * columns and checks — see docs/API_CONTRACTS.md §Accounting and
 * docs/BUSINESS_RULES.md §6.
 */
import type { MonthlyReport, ObligationStatus, ReconciliationCheck, ReportSheet, SheetColumn, SheetRow } from "@/api/contracts";
import { addDaysIso, monthEnd, monthStart } from "@/domain/billing";
import { accountOf, signed } from "./ledger";
import type { MockDb } from "./seed";

const OB_STATUS: Record<ObligationStatus, string> = { paid: "To'langan", partial: "Qisman", pending: "Kutilmoqda", overdue: "Muddati o'tgan", frozen: "Muzlatilgan", upcoming: "Kelgusi" };
const ACC_STATUS = { clear: "Qarzi yo'q", due_soon: "To'lov kutilmoqda", overdue: "Qarzdor", advance: "Avans" };
const DISCOUNT = { none: "—", percent: "Foiz", amount: "Summa" };

const col = (key: string, label: string, type: SheetColumn["type"] = "text", width?: number): SheetColumn => ({ key, label, type, width });
const sum = (rows: SheetRow[], key: string) => rows.reduce((t, r) => t + (Number(r[key]) || 0), 0);

export function buildMonthlyReport(db: MockDb, month: string, branchId: string | null): Pick<MonthlyReport, "sheets" | "checks" | "totals" | "checksOk"> {
  const S = monthStart(month), E = monthEnd(month), before = addDaysIso(S, -1);
  const inB = (b: string) => !branchId || b === branchId;
  const branches = db.branches.filter((b) => inB(b.id));
  const bCode = (id: string) => db.branches.find((b) => b.id === id)?.code ?? id;
  const bName = (id: string) => db.branches.find((b) => b.id === id)?.name ?? id;
  const student = (id: string) => db.students.find((s) => s.id === id)!;
  const name = (id: string) => { const s = student(id); return s ? `${s.lastName} ${s.firstName}` : "—"; };
  const course = (id: string) => db.courses.find((c) => c.id === id)?.name ?? "—";
  const group = (id: string) => db.groups.find((g) => g.id === id)?.name ?? "—";
  const method = (id: string) => db.paymentMethods.find((m) => m.id === id)?.name ?? id;
  const enrCourse = (id: string | null) => { const e = id ? db.enrollments.find((x) => x.id === id) : undefined; return e ? course(e.courseId) : "—"; };

  const students = db.students.filter((s) => inB(s.branchId) && s.registeredAt.slice(0, 10) <= E);
  const accE = new Map(students.map((s) => [s.id, accountOf(db, s.id, E)]));
  const accP = new Map(students.map((s) => [s.id, accountOf(db, s.id, before)]));
  const monthObs = students.flatMap((s) => accE.get(s.id)!.obligations.filter((o) => o.month === month && o.status !== "frozen"));
  const txs = db.payments.filter((p) => p.status === "active" && inB(p.branchId) && p.date >= S && p.date <= E).sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  const adjs = db.adjustments.filter((a) => inB(a.branchId) && a.date >= S && a.date <= E);
  const activeAt = (sid: string) => db.enrollments.filter((e) => e.studentId === sid && e.startDate <= E && (!e.endDate || e.endDate >= E));

  // 04 — obligations
  const s04Rows: SheetRow[] = monthObs.sort((a, b) => (a.branchId + a.dueDate + a.studentId).localeCompare(b.branchId + b.dueDate + b.studentId)).map((o) => ({
    obligationId: o.id, enrollmentId: o.enrollmentId, studentCode: student(o.studentId).code, studentName: name(o.studentId), branch: bCode(o.branchId), course: course(o.courseId),
    periodStart: o.periodStart, periodEnd: o.periodEnd, dueDate: o.dueDate, deadline: o.deadline, base: o.baseAmount, discount: o.discountAmount, adjustment: o.adjustmentAmount,
    amount: o.amount, paid: o.paidAmount, balance: o.balance, status: OB_STATUS[o.status] + (o.prorated ? " (qisman oy)" : ""),
  }));
  // 05 — transactions
  const s05Rows: SheetRow[] = txs.map((p) => ({
    id: p.id, receiptNo: p.receiptNo, date: p.date, studentCode: student(p.studentId).code, studentName: name(p.studentId), branch: bCode(p.branchId), enrollmentId: p.enrollmentId ?? "—",
    course: enrCourse(p.enrollmentId), kind: p.kind === "refund" ? "Qaytarish" : "To'lov", method: method(p.methodId), reference: p.reference || "—", amount: signed(p),
    admin: p.createdByName, createdAt: p.createdAt, correctionOf: p.correctionOf ?? "—",
  }));
  // 06 — debts at month end
  const s06Rows: SheetRow[] = students.map((s) => ({ s, a: accE.get(s.id)! })).filter(({ a }) => a.debt > 0).sort((x, y) => y.a.overdueDays - x.a.overdueDays || y.a.debt - x.a.debt).map(({ s, a }) => ({
    studentCode: s.code, studentName: `${s.lastName} ${s.firstName}`, phone: s.phone, guardianPhone: s.guardianPhone || "—", branch: bCode(s.branchId), debt: a.debt, overdue: a.overdue,
    oldestMonth: a.oldestUnpaidMonth ?? "—", debtStart: a.debtStartDate, overdueDays: a.overdueDays, unpaid: a.obligations.filter((o) => o.periodStart <= E && o.balance > 0).length, status: ACC_STATUS[a.status],
  }));
  // 07 — payment methods
  const s07Rows: SheetRow[] = [];
  branches.forEach((b) => db.paymentMethods.forEach((m) => {
    const list = txs.filter((p) => p.branchId === b.id && p.methodId === m.id);
    if (!list.length) return;
    const received = list.filter((p) => p.kind === "payment").reduce((t, p) => t + p.amount, 0);
    const refunded = list.filter((p) => p.kind === "refund").reduce((t, p) => t + p.amount, 0);
    s07Rows.push({ branch: b.code, method: m.name, count: list.length, received, refunded, net: received - refunded, share: 0 });
  }));
  const net07 = sum(s07Rows, "net");
  s07Rows.forEach((r) => { r.share = net07 ? Math.round((Number(r.net) / net07) * 1000) / 10 : 0; });
  // 08 — discounts
  const s08Rows: SheetRow[] = monthObs.filter((o) => o.discountAmount > 0).map((o) => {
    const e = db.enrollments.find((x) => x.id === o.enrollmentId)!;
    const v = [...(e.billing?.versions ?? [])].sort((a, b) => a.from.localeCompare(b.from)).reverse().find((x) => x.from <= o.periodStart) ?? e.billing!.versions[0];
    return { obligationId: o.id, enrollmentId: o.enrollmentId, studentCode: student(o.studentId).code, studentName: name(o.studentId), branch: bCode(o.branchId), course: course(o.courseId),
      base: o.baseAmount, kind: DISCOUNT[v.discount.kind], value: v.discount.kind === "percent" ? `${v.discount.value}%` : v.discount.value, discount: o.discountAmount, reason: v.discount.reason || "—" };
  });
  // 09 — refunds and corrections
  const s09Rows: SheetRow[] = [
    ...txs.filter((p) => p.kind === "refund").map((p) => ({ type: "Qaytarish", id: p.id, relatedId: p.receiptNo, date: p.date, studentCode: student(p.studentId).code, studentName: name(p.studentId), branch: bCode(p.branchId), amount: -p.amount, reason: p.note || "—", admin: p.createdByName })),
    ...db.payments.filter((p) => p.status === "voided" && inB(p.branchId) && ((p.voidedAt ?? "").slice(0, 7) === month || p.date.slice(0, 7) === month)).map((p) => ({ type: p.correctedBy ? "Tuzatilgan (bekor)" : "Bekor qilingan", id: p.id, relatedId: p.correctedBy ?? "—", date: p.date, studentCode: student(p.studentId).code, studentName: name(p.studentId), branch: bCode(p.branchId), amount: 0, reason: p.voidReason, admin: p.voidedByName })),
    ...adjs.map((a) => ({ type: "Majburiyat tuzatish", id: a.id, relatedId: a.obligationId, date: a.date, studentCode: student(a.studentId).code, studentName: name(a.studentId), branch: bCode(a.branchId), amount: -a.amount, reason: a.reason, admin: a.createdByName })),
  ];
  // 10 — attendance
  const s10Rows: SheetRow[] = [];
  db.enrollments.filter((e) => inB(e.branchId) && e.startDate <= E && (!e.endDate || e.endDate >= S)).forEach((e) => {
    const ls = db.lessons.filter((l) => l.groupId === e.groupId && l.date >= S && l.date <= E && l.status === "done");
    const recs = ls.map((l) => (db.attendance[l.id] ?? []).find((r) => r.studentId === e.studentId)).filter((r): r is NonNullable<typeof r> => !!r);
    if (!recs.length) return;
    const c = (m: string) => recs.filter((r) => r.mark === m).length;
    const counted = recs.length - c("excused");
    s10Rows.push({ studentCode: student(e.studentId).code, studentName: name(e.studentId), branch: bCode(e.branchId), enrollmentId: e.id, group: group(e.groupId), course: course(e.courseId),
      lessons: recs.length, present: c("present"), late: c("late"), absent: c("absent"), excused: c("excused"), rate: counted ? Math.round(((c("present") + c("late")) / counted) * 1000) / 10 : null });
  });
  s10Rows.sort((a, b) => `${a.branch}${a.group}${a.studentName}`.localeCompare(`${b.branch}${b.group}${b.studentName}`));
  // 03 — new registrations
  const s03Rows: SheetRow[] = db.students.filter((s) => inB(s.branchId) && s.registeredAt.slice(0, 7) === month).sort((a, b) => a.registeredAt.localeCompare(b.registeredAt)).map((s) => {
    const ens = db.enrollments.filter((e) => e.studentId === s.id && e.history[0]?.at.slice(0, 7) <= month);
    const first = txs.find((p) => p.studentId === s.id && p.kind === "payment");
    return { studentCode: s.code, studentName: `${s.lastName} ${s.firstName}`, phone: s.phone, branch: bCode(s.branchId), registeredAt: s.registeredAt.slice(0, 10), admin: s.registeredByName,
      enrollmentIds: ens.map((e) => e.id).join(", ") || "—", courses: ens.map((e) => course(e.courseId)).join(", ") || "—", groups: ens.map((e) => group(e.groupId)).join(", ") || "—",
      fee: ens.reduce((t, e) => t + (e.billing?.versions[0]?.monthlyFee ?? 0), 0), firstPayment: first?.amount ?? 0 };
  });
  // 02 — students
  const s02Rows: SheetRow[] = students.filter((s) => s.status === "active" || accE.get(s.id)!.debt > 0).map((s) => {
    const a = accE.get(s.id)!;
    const ens = activeAt(s.id);
    return { studentCode: s.code, studentName: `${s.lastName} ${s.firstName} ${s.middleName}`.trim(), phone: s.phone, branch: bCode(s.branchId), registeredAt: s.registeredAt.slice(0, 10),
      enrollmentIds: ens.map((e) => e.id).join(", ") || "—", courses: ens.map((e) => course(e.courseId)).join(", ") || "—",
      charged: a.obligations.filter((o) => o.month === month && o.status !== "frozen").reduce((t, o) => t + o.amount, 0),
      paid: txs.filter((p) => p.studentId === s.id).reduce((t, p) => t + signed(p), 0), debt: a.debt, credit: a.credit, status: ACC_STATUS[a.status] };
  }).sort((a, b) => String(a.branch + a.studentName).localeCompare(String(b.branch + b.studentName)));

  // 01 — summary per branch
  const s01Rows: SheetRow[] = branches.map((b) => {
    const ids = students.filter((s) => s.branchId === b.id).map((s) => s.id);
    const net = (m: Map<string, ReturnType<typeof accountOf>>) => ids.reduce((t, id) => { const a = m.get(id)!; return t + a.debt - a.credit; }, 0);
    const bTx = txs.filter((p) => p.branchId === b.id);
    // Money is attributed to the student's home branch so each branch's roll-forward balances.
    const bObs = monthObs.filter((o) => student(o.studentId).branchId === b.id);
    const att = s10Rows.filter((r) => r.branch === b.code);
    const counted = att.reduce((t, r) => t + Number(r.lessons) - Number(r.excused), 0);
    return {
      branchCode: b.code, branch: b.name,
      activeStudents: new Set(db.enrollments.filter((e) => e.branchId === b.id && e.startDate <= E && (!e.endDate || e.endDate >= E)).map((e) => e.studentId)).size,
      newStudents: s03Rows.filter((r) => r.branch === b.code).length,
      opening: net(accP), chargedGross: bObs.reduce((t, o) => t + o.baseAmount - o.discountAmount, 0), discounts: bObs.reduce((t, o) => t + o.discountAmount, 0),
      adjustments: adjs.filter((a) => a.branchId === b.id).reduce((t, a) => t + a.amount, 0),
      received: bTx.filter((p) => p.kind === "payment").reduce((t, p) => t + p.amount, 0), refunds: bTx.filter((p) => p.kind === "refund").reduce((t, p) => t + p.amount, 0),
      net: bTx.reduce((t, p) => t + signed(p), 0), closing: net(accE),
      debt: ids.reduce((t, id) => t + accE.get(id)!.debt, 0), overdue: ids.reduce((t, id) => t + accE.get(id)!.overdue, 0),
      debtors: ids.filter((id) => accE.get(id)!.debt > 0).length,
      attendance: counted ? Math.round((att.reduce((t, r) => t + Number(r.present) + Number(r.late), 0) / counted) * 1000) / 10 : null,
    };
  });

  const sheets: ReportSheet[] = [
    { code: "01", name: "01 Umumiy", title: "Umumiy hisobot (filiallar bo'yicha)", totalKeys: ["activeStudents", "newStudents", "opening", "chargedGross", "discounts", "adjustments", "received", "refunds", "net", "closing", "debt", "overdue", "debtors"], rows: s01Rows,
      columns: [col("branchCode", "Filial kodi", "id", 10), col("branch", "Filial", "text", 16), col("activeStudents", "Faol o'quvchilar", "int"), col("newStudents", "Yangi o'quvchilar", "int"), col("opening", "Boshlang'ich qoldiq", "money"), col("chargedGross", "Hisoblangan (chegirmadan keyin)", "money"), col("discounts", "Chegirmalar", "money"), col("adjustments", "Tuzatishlar", "money"), col("received", "Qabul qilingan", "money"), col("refunds", "Qaytarilgan", "money"), col("net", "Sof tushum", "money"), col("closing", "Yakuniy qoldiq", "money"), col("debt", "Qarz (oy oxiri)", "money"), col("overdue", "Muddati o'tgan qarz", "money"), col("debtors", "Qarzdorlar", "int"), col("attendance", "Davomat %", "pct")] },
    { code: "02", name: "02 O'quvchilar", title: "O'quvchilar", totalKeys: ["charged", "paid", "debt", "credit"], rows: s02Rows,
      columns: [col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 30), col("phone", "Telefon", "text", 18), col("branch", "Filial", "id"), col("registeredAt", "Ro'yxatdan o'tgan", "date"), col("enrollmentIds", "Yozilish ID", "text", 16), col("courses", "Kurslar", "text", 28), col("charged", "Oy hisoblangan", "money"), col("paid", "Oy to'langan", "money"), col("debt", "Qarz", "money"), col("credit", "Avans", "money"), col("status", "Holat", "text", 16)] },
    { code: "03", name: "03 Yangi o'quvchilar", title: "Yangi ro'yxatdan o'tganlar", totalKeys: ["fee", "firstPayment"], rows: s03Rows,
      columns: [col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 26), col("phone", "Telefon", "text", 18), col("branch", "Filial", "id"), col("registeredAt", "Sana", "date"), col("admin", "Administrator", "text", 20), col("enrollmentIds", "Yozilish ID", "text", 16), col("courses", "Kurslar", "text", 26), col("groups", "Guruhlar", "text", 22), col("fee", "Oylik to'lov", "money"), col("firstPayment", "Birinchi to'lov", "money")] },
    { code: "04", name: "04 Majburiyatlar", title: "Oylik to'lov majburiyatlari", totalKeys: ["base", "discount", "adjustment", "amount", "paid", "balance"], rows: s04Rows,
      columns: [col("obligationId", "Majburiyat ID", "id", 24), col("enrollmentId", "Yozilish ID", "id"), col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("branch", "Filial", "id"), col("course", "Kurs", "text", 22), col("periodStart", "Davr boshi", "date"), col("periodEnd", "Davr oxiri", "date"), col("dueDate", "To'lov sanasi", "date"), col("deadline", "Oxirgi muddat", "date"), col("base", "Narx", "money"), col("discount", "Chegirma", "money"), col("adjustment", "Tuzatish", "money"), col("amount", "To'lanishi kerak", "money"), col("paid", "To'langan", "money"), col("balance", "Qoldiq", "money"), col("status", "Holat", "text", 18)] },
    { code: "05", name: "05 Tranzaksiyalar", title: "To'lov tranzaksiyalari", totalKeys: ["amount"], rows: s05Rows,
      columns: [col("id", "Tranzaksiya ID", "id"), col("receiptNo", "Kvitansiya", "id", 18), col("date", "Sana", "date"), col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("branch", "Filial", "id"), col("enrollmentId", "Yozilish ID", "id"), col("course", "Kurs", "text", 20), col("kind", "Turi", "text"), col("method", "To'lov usuli", "text", 22), col("reference", "Chek/ref. raqami", "text", 16), col("amount", "Summa", "money"), col("admin", "Administrator", "text", 20), col("createdAt", "Kiritilgan vaqt", "datetime", 18), col("correctionOf", "Tuzatgan to'lov", "id")] },
    { code: "06", name: "06 Qarzdorlik", title: "Qarzdorlik (oy oxiriga)", totalKeys: ["debt", "overdue", "unpaid"], rows: s06Rows,
      columns: [col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("phone", "Telefon", "text", 18), col("guardianPhone", "Vasiy telefoni", "text", 18), col("branch", "Filial", "id"), col("debt", "Qarz", "money"), col("overdue", "Muddati o'tgan", "money"), col("oldestMonth", "Eng eski oy", "id"), col("debtStart", "Qarz boshlangan", "date"), col("overdueDays", "Kechikish (kun)", "int"), col("unpaid", "To'lanmagan oylar", "int"), col("status", "Holat", "text", 16)] },
    { code: "07", name: "07 To'lov usullari", title: "To'lov usullari bo'yicha", totalKeys: ["count", "received", "refunded", "net"], rows: s07Rows,
      columns: [col("branch", "Filial", "id"), col("method", "To'lov usuli", "text", 26), col("count", "Tranzaksiyalar", "int"), col("received", "Qabul qilingan", "money"), col("refunded", "Qaytarilgan", "money"), col("net", "Sof summa", "money"), col("share", "Ulush %", "pct")] },
    { code: "08", name: "08 Chegirmalar", title: "Chegirmalar", totalKeys: ["base", "discount"], rows: s08Rows,
      columns: [col("obligationId", "Majburiyat ID", "id", 24), col("enrollmentId", "Yozilish ID", "id"), col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("branch", "Filial", "id"), col("course", "Kurs", "text", 20), col("base", "Narx", "money"), col("kind", "Chegirma turi", "text"), col("value", "Qiymati", "text"), col("discount", "Chegirma summasi", "money"), col("reason", "Sabab", "text", 24)] },
    { code: "09", name: "09 Qaytarish va tuzatish", title: "Qaytarishlar va tuzatishlar", totalKeys: ["amount"], rows: s09Rows,
      columns: [col("type", "Turi", "text", 20), col("id", "ID", "id"), col("relatedId", "Bog'liq ID", "id", 24), col("date", "Sana", "date"), col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("branch", "Filial", "id"), col("amount", "Summa", "money"), col("reason", "Sabab", "text", 36), col("admin", "Mas'ul", "text", 20)] },
    { code: "10", name: "10 Davomat", title: "Davomat", totalKeys: ["lessons", "present", "late", "absent", "excused"], rows: s10Rows,
      columns: [col("studentCode", "O'quvchi ID", "id"), col("studentName", "F.I.Sh.", "text", 24), col("branch", "Filial", "id"), col("enrollmentId", "Yozilish ID", "id"), col("group", "Guruh", "text", 20), col("course", "Kurs", "text", 20), col("lessons", "Darslar", "int"), col("present", "Keldi", "int"), col("late", "Kechikdi", "int"), col("absent", "Kelmadi", "int"), col("excused", "Sababli", "int"), col("rate", "Davomat %", "pct")] },
  ];

  const t01 = (k: string) => sum(s01Rows, k);
  const check = (id: string, label: string, expected: number, actual: number): ReconciliationCheck => ({ id, label, expected, actual, ok: expected === actual });
  const complete = s05Rows.filter((r) => r.receiptNo && r.method && r.admin && r.studentCode).length;
  const checks = [
    check("tx-net", "05 Tranzaksiyalar jami = 01 Sof tushum", t01("net"), sum(s05Rows, "amount")),
    check("methods", "07 To'lov usullari jami = 05 Tranzaksiyalar jami", sum(s05Rows, "amount"), net07),
    check("charged", "04 Majburiyatlar (narx − chegirma) = 01 Hisoblangan", t01("chargedGross"), sum(s04Rows, "base") - sum(s04Rows, "discount")),
    check("discounts", "08 Chegirmalar jami = 04 Chegirmalar jami", sum(s04Rows, "discount"), sum(s08Rows, "discount")),
    check("debts", "06 Qarzdorlik jami = 01 Qarz (oy oxiri)", t01("debt"), sum(s06Rows, "debt")),
    check("rollforward", "Boshlang'ich + hisoblangan − tuzatishlar − sof tushum = yakuniy qoldiq", t01("closing"), t01("opening") + t01("chargedGross") - t01("adjustments") - t01("net")),
    check("complete", "Har bir tranzaksiyada kvitansiya, usul va administrator bor", s05Rows.length, complete),
  ];
  return {
    sheets, checks, checksOk: checks.every((c) => c.ok),
    totals: { received: t01("received"), charged: t01("chargedGross"), debt: t01("debt"), refunds: t01("refunds"), discounts: t01("discounts"), transactions: s05Rows.length },
  };
}
