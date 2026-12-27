// Extracted from ./production-positions.ts
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../../../../db";
import { factoryProductionPositionRules } from "@shared/schema";
import { type ProductionPositionRuleValues } from "./production-positions-helpers";

export async function writeRuleVersion(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  companyId: number,
  positionId: number,
  effectiveFrom: string,
  values: ProductionPositionRuleValues,
  createdBy: string
) {
  const [current] = await tx
    .select()
    .from(factoryProductionPositionRules)
    .where(
      and(
        eq(factoryProductionPositionRules.companyId, companyId),
        eq(factoryProductionPositionRules.positionId, positionId),
        isNull(factoryProductionPositionRules.effectiveTo)
      )
    )
    .orderBy(desc(factoryProductionPositionRules.effectiveFrom))
    .limit(1);

  if (current && effectiveFrom < current.effectiveFrom) {
    throw new Error(`Effective date cannot be before the current rule start (${current.effectiveFrom})`);
  }
  if (current && effectiveFrom === current.effectiveFrom) {
    await tx
      .update(factoryProductionPositionRules)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(factoryProductionPositionRules.id, current.id));
    return;
  }
  if (current) {
    await tx
      .update(factoryProductionPositionRules)
      .set({ effectiveTo: effectiveFrom, updatedAt: new Date() })
      .where(eq(factoryProductionPositionRules.id, current.id));
  }
  await tx.insert(factoryProductionPositionRules).values({
    companyId,
    positionId,
    effectiveFrom,
    effectiveTo: null,
    ...values,
    createdBy,
  });
}
