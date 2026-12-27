import { db } from "../../../../db";
import { factoryProductionPositions } from "@shared/schema";
import { writeRuleVersion } from "./production-positions-parts";
import { replaceMemberships } from "./production-positions-helpers";

interface CreateProductionPositionInput {
  companyId: number;
  body: { name: string; active: boolean; targetBales: number; bonusPerExtraBale: number; bonusEnabled: boolean };
  createdBy: string;
  effectiveFrom: string;
  workerIds: number[];
}

export function createProductionPosition({
  companyId,
  body,
  createdBy,
  effectiveFrom,
  workerIds,
}: CreateProductionPositionInput) {
  return db.transaction(async (tx) => {
    const [position] = await tx
      .insert(factoryProductionPositions)
      .values({ companyId, name: body.name, active: body.active, createdBy })
      .returning({ id: factoryProductionPositions.id });
    await writeRuleVersion(
      tx,
      companyId,
      position.id,
      effectiveFrom,
      {
        targetBales: body.targetBales,
        bonusPerExtraBale: String(body.bonusPerExtraBale),
        bonusEnabled: body.bonusEnabled,
      },
      createdBy
    );
    if (body.active) await replaceMemberships(tx, companyId, position.id, effectiveFrom, workerIds, createdBy);
    return position.id;
  });
}
