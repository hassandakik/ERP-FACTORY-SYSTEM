import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { factoryPressingMachines, factoryPressingAssignments } from "@shared/schema";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

// client/src/pages/factory/bale-stock-entry/PressingMachineManagement.tsx posts {}.
export const activateInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export class AccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}
export async function currentAssignment(
  companyId: number,
  userId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
) {
  const [record] = await tx
    .select({
      assignmentId: factoryPressingAssignments.id,
      machineId: factoryPressingMachines.id,
      machineCode: factoryPressingMachines.machineCode,
      machineName: factoryPressingMachines.name,
      machineActive: factoryPressingMachines.active,
      assignedAt: factoryPressingAssignments.assignedAt,
    })
    .from(factoryPressingAssignments)
    .innerJoin(
      factoryPressingMachines,
      and(
        eq(factoryPressingMachines.companyId, factoryPressingAssignments.companyId),
        eq(factoryPressingMachines.id, factoryPressingAssignments.machineId)
      )
    )
    .where(
      and(
        eq(factoryPressingAssignments.companyId, companyId),
        eq(factoryPressingAssignments.userId, userId),
        isNull(factoryPressingAssignments.unassignedAt)
      )
    )
    .limit(1);
  return record ?? null;
}
