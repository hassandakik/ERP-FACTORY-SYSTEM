import { and, eq, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { readPropertiesCutoverOtw } from "./readPropertiesCutoverOtw";
import { containers } from "@shared/schema";
import { db } from "../../db";
import { plusMoney, toMoney } from "../../lib/money";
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

/** One scoped read and one valuation policy, never a second read of ledger-owned goods. */
export async function readErpNetPositionOtw(context: ErpOtwContext): Promise<{ value: number; source: ErpOtwSource }> {
  const source = erpOtwSource(context);
  if (source === "ledger" || source === "supplier-partner") return { value: 0, source };
  const cutover=await readPropertiesCutoverOtw(context.companyId,context.asOf);
  const outsideCutover=cutover.excludedPhysicalIds.length?notInArray(containers.id,cutover.excludedPhysicalIds):undefined;
  if (source === "formal-offload-status") {
    // Match toMoney's per-row handling of non-finite legacy amounts before SUM.
    // A zero or missing grand total falls back to the item total.
    const grandTotal = sql`NULLIF(NULLIF(${containers.grandTotal}, 'NaN'::numeric), 0)`;
    const itemsTotal = sql`NULLIF(${containers.itemsTotal}, 'NaN'::numeric)`;
    const [total] = await db
      .select({
        value: sql<string>`COALESCE(SUM(COALESCE(${grandTotal}, ${itemsTotal})), 0)`,
      })
      .from(containers)
      .where(and(formalOffloadPredicate(context.companyId, context.asOf),outsideCutover))
      .execute();
    return { value: plusMoney(toMoney(total.value).toNumber(),cutover.additionalUsd), source };
  }
  const rows = await db
    .select({ grandTotal: containers.grandTotal, itemsTotal: containers.itemsTotal })
    .from(containers)
    .where(and(legacyOffloadPredicate(context.companyId, context.asOf),outsideCutover))
    .execute();
  // Historical reports have always retained the stored "0.00" grand total.
  let total = toMoney(cutover.additionalUsd).toNumber();
  for (const row of rows) total = plusMoney(total, row.grandTotal || row.itemsTotal);
  return { value: round2(total), source };
}
