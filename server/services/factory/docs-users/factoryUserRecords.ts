import { db } from "../../../db";
import { containerFreight, containers } from "@shared/schema";
import { eq, and } from "drizzle-orm";

// ── Ownership helpers ──────────────────────────────────────────────────────────

/** Returns true only if the container exists AND belongs to companyId. */
export async function verifyContainerOwnership(containerId: number, companyId: number): Promise<boolean> {
  const rows = await db
    .select({ id: containers.id })
    .from(containers)
    .where(and(eq(containers.id, containerId), eq(containers.companyId, companyId)));
  return rows.length > 0;
}

/** Returns the containerId for a freight row — or null if not found / wrong company. */
export async function getFreightContainerId(freightId: number, companyId: number): Promise<number | null> {
  const rows = await db
    .select({ containerId: containerFreight.containerId })
    .from(containerFreight)
    .where(and(eq(containerFreight.id, freightId), eq(containerFreight.companyId, companyId)));
  return rows.length > 0 ? rows[0].containerId : null;
}
