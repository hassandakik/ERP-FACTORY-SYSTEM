import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { containers } from "@shared/schema";
import { db } from "../../db";
import { plusMoney, sumMoney, toMoney, type MoneyInput } from "../../lib/money";
import { round2 } from "../../netPositionHelper";
import type { ErpNetPositionReport } from "./erpNetPositionAccountPolicy";

export interface ErpOtwContext {
  companyId: number;
  asOf: string | null;
  report: ErpNetPositionReport;
  ledgerStock: boolean;
  isSupplierPartner: boolean;
}

export type ErpOtwSource = "ledger" | "supplier-partner" | "formal-offload-status" | "legacy-offload-date";

export function erpOtwSource(context: ErpOtwContext): ErpOtwSource {
  if (context.ledgerStock) return "ledger";
  if (context.isSupplierPartner && context.report !== "excel") return "supplier-partner";
  return context.report === "historical" ? "legacy-offload-date" : "formal-offload-status";
}

function formalOffloadPredicate(companyId: number, asOf: string | null) {
  if (!asOf) return and(eq(containers.companyId, companyId), eq(containers.status, "OTW"));
  return and(
    eq(containers.companyId, companyId),
    lte(containers.importDate, asOf),
    or(eq(containers.status, "OTW"), and(eq(containers.status, "OFFLOADED"), sql`${containers.offloadDate} > ${asOf}`))
  );
}

/** Error code: historical OTW valuation was asked for without an as-of date. */
export const ERP_NET_POSITION_OTW_AS_OF_REQUIRED = "ERP_NET_POSITION_OTW_AS_OF_REQUIRED" as const;

function legacyOffloadPredicate(companyId: number, asOf: string | null) {
  if (!asOf) throw new Error(ERP_NET_POSITION_OTW_AS_OF_REQUIRED);
  return and(
    eq(containers.companyId, companyId),
    lte(containers.importDate, asOf),
    or(isNull(containers.offloadDate), sql`${containers.offloadDate} > ${asOf}`)
  );
}

type OtwValueRow = { grandTotal?: MoneyInput; itemsTotal?: MoneyInput };

/** Preserve historical and current report semantics until the parity review is approved. */
export function sumErpOtwValues(rows: readonly OtwValueRow[], source: ErpOtwSource): number {
  if (source === "ledger" || source === "supplier-partner") return 0;
  if (source === "legacy-offload-date") {
    let total = 0;
    for (const row of rows) total = plusMoney(total, row.grandTotal || row.itemsTotal);
    return round2(total);
  }
  return sumMoney(
    rows.map((row) => {
      const grandTotal = toMoney(row.grandTotal);
      return grandTotal.isZero() ? row.itemsTotal : grandTotal;
    })
  ).toNumber();
}

/** One scoped read and one valuation policy, never a second read of ledger-owned goods. */
export async function readErpNetPositionOtw(context: ErpOtwContext): Promise<{ value: number; source: ErpOtwSource }> {
  const source = erpOtwSource(context);
  if (source === "ledger" || source === "supplier-partner") return { value: 0, source };
  const predicate =
    source === "legacy-offload-date"
      ? legacyOffloadPredicate(context.companyId, context.asOf)
      : formalOffloadPredicate(context.companyId, context.asOf);
  const rows = await db
    .select({ grandTotal: containers.grandTotal, itemsTotal: containers.itemsTotal })
    .from(containers)
    .where(predicate)
    .execute();
  return { value: sumErpOtwValues(rows, source), source };
}
