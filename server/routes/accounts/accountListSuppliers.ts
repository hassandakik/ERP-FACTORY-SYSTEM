import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { companyScopedSuppliers as suppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { liveVouchersOf } from "../../services/accounting/balances/ledgerBalanceEngine";
import { higherPriorityTargetsAbsent } from "../../services/accounting/balances/partyLineRules";

/** All-time directory membership is independent of the dates used to calculate balances. */
export function loadAccountListSuppliers(companyId: number) {
  const ownedOrLegacy = or(eq(suppliers.companyId, companyId), isNull(suppliers.companyId));
  const postedHere = sql`${suppliers.id} IN (
    SELECT ve.supplier_id FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
    WHERE ${liveVouchersOf(companyId, null)} AND ve.supplier_id IS NOT NULL
      AND ${sql.raw(higherPriorityTargetsAbsent("ve", "supplier_id"))}
    GROUP BY ve.supplier_id
  )`;
  return db
    .select({
      id: suppliers.id,
      companyId: suppliers.companyId,
      legalName: suppliers.legalName,
      code: suppliers.code,
      active: suppliers.active,
      openingBalanceSide: sql<string | null>`suppliers.opening_balance_side`,
    })
    .from(suppliers)
    .where(and(isNull(suppliers.deletedAt), or(ownedOrLegacy, postedHere)))
    .orderBy(
      sql`CASE WHEN ${ownedOrLegacy} THEN 0 ELSE 1 END`,
      asc(sql`CASE WHEN ${ownedOrLegacy} THEN ${suppliers.legalName} END`),
      suppliers.id
    );
}
