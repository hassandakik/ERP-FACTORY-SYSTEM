import { db } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { factoryBales, locations } from "@shared/schema";
import { and, eq, isNull, gt, asc } from "drizzle-orm";
import type { ActiveCompanyPermissionContext } from "../../security/activeCompanyPermissionContext";

interface LoadLostBaleHistoryInput {
  ctx: ActiveCompanyPermissionContext;
  query: { expectedCompanyId: number; afterId?: number | undefined };
}

export function loadLostBaleHistory({ ctx, query }: LoadLostBaleHistoryInput) {
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, ctx.companyId);
    return tx
      .select({
        baleId: factoryBales.id,
        reference: factoryBales.referenceNumber,
        articleCode: factoryBales.articleCode,
        productName: factoryBales.productName,
        weightKg: factoryBales.weightKg,
        status: factoryBales.status,
        locationId: factoryBales.erpLocationId,
        locationName: locations.name,
      })
      .from(factoryBales)
      .leftJoin(locations, and(eq(locations.id, factoryBales.erpLocationId), eq(locations.companyId, ctx.companyId)))
      .where(
        and(
          eq(factoryBales.companyId, ctx.companyId),
          eq(factoryBales.status, "LOST"),
          isNull(factoryBales.deletedAt),
          gt(factoryBales.id, query.afterId ?? 0)
        )
      )
      .orderBy(asc(factoryBales.id))
      .limit(201);
  });
}
