import { db } from "../../../../db";
import { factoryProductionPositions } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { writeRuleVersion } from "./production-positions-parts";
import { replaceMemberships } from "./production-positions-helpers";

interface UpdateProductionPositionInput {
  body: { name?: string };
  current: {
    name: string;
    targetBales: number;
    bonusPerExtraBale: string;
    bonusEnabled: boolean;
    ruleEffectiveFrom: string;
  };
  active: boolean;
  positionId: number;
  companyId: number;
  targetBales: number;
  bonusPerExtraBale: number;
  bonusEnabled: boolean;
  effectiveFrom: string;
  createdBy: string;
  workerIds: number[];
}

export function updateProductionPosition({
  body,
  current,
  active,
  positionId,
  companyId,
  targetBales,
  bonusPerExtraBale,
  bonusEnabled,
  effectiveFrom,
  createdBy,
  workerIds,
}: UpdateProductionPositionInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(factoryProductionPositions)
      .set({ name: body.name ?? current.name, active, updatedAt: new Date() })
      .where(and(eq(factoryProductionPositions.id, positionId), eq(factoryProductionPositions.companyId, companyId)));
    const ruleChanged =
      targetBales !== current.targetBales ||
      Number(bonusPerExtraBale) !== Number(current.bonusPerExtraBale || 0) ||
      bonusEnabled !== current.bonusEnabled;
    if (ruleChanged || !current.ruleEffectiveFrom) {
      await writeRuleVersion(
        tx,
        companyId,
        positionId,
        effectiveFrom,
        {
          targetBales,
          bonusPerExtraBale: String(bonusPerExtraBale),
          bonusEnabled,
        },
        createdBy
      );
    }
    await replaceMemberships(tx, companyId, positionId, effectiveFrom, active ? workerIds : [], createdBy);
  });
}
