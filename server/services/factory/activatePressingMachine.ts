import type { DbTransaction } from "../../db";
import { db } from "../../db";
import { sql, eq, and, isNull } from "drizzle-orm";
import { users, factoryPressingSessions, factoryPressingAssignments, factoryPressingMachines } from "@shared/schema";
import { AccessError, currentAssignment } from "./pressingMachineAssignment";
import { logAudit } from "../helpers/auditHelpers";
import type { ActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";

interface ActivatePressingMachineInput {
  ctx: ActiveCompanyPermissionContext;
  sessionUsername: string | undefined;
}

async function endInactiveStationSession(
  tx: DbTransaction,
  {
    existing,
    ctx,
  }: {
    existing: {
      assignmentId: number;
      machineId: number;
      machineCode: string;
      machineName: string;
      machineActive: boolean;
      assignedAt: Date;
    };
    ctx: ActiveCompanyPermissionContext;
  }
) {
  if (existing) {
    const now = new Date();
    await tx
      .update(factoryPressingSessions)
      .set({ endedAt: now })
      .where(
        and(
          eq(factoryPressingSessions.companyId, ctx.companyId),
          eq(factoryPressingSessions.userId, ctx.userId),
          isNull(factoryPressingSessions.endedAt)
        )
      );
    await tx
      .update(factoryPressingAssignments)
      .set({
        unassignedAt: now,
        unassignedBy: ctx.userId,
      })
      .where(
        and(
          eq(factoryPressingAssignments.companyId, ctx.companyId),
          eq(factoryPressingAssignments.id, existing.assignmentId)
        )
      );
  }
}

async function openPressingStation(tx: DbTransaction, { ctx }: { ctx: ActiveCompanyPermissionContext }) {
  await tx
    .insert(factoryPressingMachines)
    .values({
      companyId: ctx.companyId,
      machineCode: "PRESSING-SCAN",
      name: "Pressing Scan",
      active: true,
      createdBy: ctx.userId,
    })
    .onConflictDoNothing();
  const [station] = await tx
    .select()
    .from(factoryPressingMachines)
    .where(
      and(
        eq(factoryPressingMachines.companyId, ctx.companyId),
        eq(factoryPressingMachines.machineCode, "PRESSING-SCAN")
      )
    )
    .for("update")
    .limit(1);
  if (!station) throw new AccessError(500, "PRESSING_STATION_MISSING", "Cannot prepare pressing scanner");
  if (!station.active) {
    await tx
      .update(factoryPressingMachines)
      .set({ active: true, updatedAt: new Date() })
      .where(and(eq(factoryPressingMachines.companyId, ctx.companyId), eq(factoryPressingMachines.id, station.id)));
  }
  return station;
}

export function activatePressingMachine({ ctx, sessionUsername }: ActivatePressingMachineInput) {
  return db.transaction(async (tx) => {
    // Serialized with pressing confirmations so a user cannot be assigned
    // to different internal stations in an in-flight scan.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${ctx.companyId}::integer, hashtext(${ctx.userId}))`);
    const [user] = await tx.select({ active: users.active }).from(users).where(eq(users.id, ctx.userId)).limit(1);
    if (!user?.active) throw new AccessError(403, "PRESSING_USER_INACTIVE", "Inactive users cannot scan bales");

    const existing = await currentAssignment(ctx.companyId, ctx.userId, tx);
    if (existing?.machineActive) return existing;
    await endInactiveStationSession(tx, { existing, ctx });
    const station = await openPressingStation(tx, { ctx });

    const [assignment] = await tx
      .insert(factoryPressingAssignments)
      .values({
        companyId: ctx.companyId,
        machineId: station.id,
        userId: ctx.userId,
        assignedBy: ctx.userId,
      })
      .onConflictDoNothing()
      .returning();
    if (assignment) {
      await logAudit(
        {
          userId: ctx.userId,
          username: String(sessionUsername || ctx.userId),
          companyId: ctx.companyId,
          action: "create",
          tableName: "factory_pressing_assignments",
          recordId: assignment.id,
          recordIdentifier: "PRESSING-SCAN",
        },
        tx
      );
    }
    const result = await currentAssignment(ctx.companyId, ctx.userId, tx);
    if (!result) throw new AccessError(409, "PRESSING_ACCESS_RETRY", "Please retry pressing access");
    return { ...result, machineActive: true };
  });
}
