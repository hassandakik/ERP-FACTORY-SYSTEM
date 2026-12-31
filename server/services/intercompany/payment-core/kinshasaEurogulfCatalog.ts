import { companyHasRule } from "../../company-rules/companyRuleRegistry";
import { COMPANY } from "@shared/knownCompanies";
import { and, eq, isNull } from "drizzle-orm";
import { stockGroups } from "@shared/schema";
import type { db, DbTransaction } from "../../../db";

export async function kinshasaEurogulfStockGroupId(
  reader: typeof db | DbTransaction,
  sourceCompanyId: number,
  destinations: readonly number[],
  supplier: { code: string | null; legalName: string } | undefined
): Promise<number | undefined> {
  if (
    sourceCompanyId !== COMPANY.HASSAN_PROPERTIES ||
    !destinations.includes(COMPANY.KINSHASA) ||
    !companyHasRule(COMPANY.KINSHASA, "eurogulf_stock_codes") ||
    supplier?.code?.trim().toUpperCase() !== "EG" ||
    !/^eurogulf\b/i.test(supplier.legalName.trim())
  )
    return undefined;
  const groups = await reader
    .select({ id: stockGroups.id })
    .from(stockGroups)
    .where(
      and(
        eq(stockGroups.companyId, COMPANY.KINSHASA),
        eq(stockGroups.code, "3AP"),
        eq(stockGroups.active, true),
        isNull(stockGroups.deletedAt)
      )
    );
  return groups.length === 1 ? groups[0].id : undefined;
}
