/**
 * Mock-side bridge between stored records and the billing engine: computes a
 * student's account at any date. Nothing here is stored — balances are always
 * recomputed from enrollments, payments and adjustments.
 */
import type { BalanceSummary, Enrollment, EnrollmentBilling, Payment } from "@/api/contracts";
import { studentAccount, type AccountResult } from "@/domain/billing";
import type { MockDb } from "./seed";

type Billed = Enrollment & { billing: EnrollmentBilling };

const cache = new Map<string, AccountResult>();
let cacheKey = "";

/** Account of one student as of `asOf` (YYYY-MM-DD). Cached per database revision. */
export function accountOf(db: MockDb, studentId: string, asOf: string): AccountResult {
  const key = `${db.seq}|${db.payments.length}|${db.adjustments.length}|${JSON.stringify(db.billing)}`;
  if (key !== cacheKey) { cache.clear(); cacheKey = key; }
  const k = `${studentId}|${asOf}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const enrollments = db.enrollments.filter((e) => e.studentId === studentId && e.billing) as Billed[];
  const result = studentAccount(enrollments, db.payments.filter((p) => p.studentId === studentId), db.adjustments.filter((a) => a.studentId === studentId), db.billing, asOf);
  cache.set(k, result);
  return result;
}
/** Drop the cache after any write that changes money without touching `seq` (e.g. voiding). */
export function invalidateLedger() { cacheKey = ""; cache.clear(); }

export function summaryOf(acc: AccountResult): BalanceSummary {
  const { obligations: _o, allocations: _a, ...rest } = acc;
  return rest;
}

export const signed = (p: Payment) => (p.kind === "refund" ? -p.amount : p.amount);
