import type { PoolClient } from "pg";
import type { SecurityStore } from "hmd-system-connector/security";
import { eq } from "drizzle-orm";
import { hmdConnectorSwitch } from "@shared/schema";
import { db } from "../../../db";
import { connectorTransaction } from "../connectorTransaction";

/** Read inside every connector request, so switching off works at once and on every server. No row: off. */
export async function connectorSwitchedOn(client: PoolClient): Promise<boolean> {
  const [row] = await connectorTransaction(client)
    .select({ enabled: hmdConnectorSwitch.enabled })
    .from(hmdConnectorSwitch)
    .where(eq(hmdConnectorSwitch.id, 1));
  return row?.enabled === true;
}

export async function readConnectorSwitch() {
  const [row] = await db
    .select({ enabled: hmdConnectorSwitch.enabled, changedAt: hmdConnectorSwitch.changedAt })
    .from(hmdConnectorSwitch)
    .where(eq(hmdConnectorSwitch.id, 1));
  return { enabled: row?.enabled === true, changedAt: row?.changedAt ?? null };
}

/** The switch and its line in the audit log are saved together. */
export function changeConnectorSwitch(store: SecurityStore<PoolClient>, enabled: boolean, userId: string) {
  return store.transaction(async (tx) => {
    const change = { enabled, changedBy: userId, changedAt: new Date() };
    await connectorTransaction(tx.context)
      .insert(hmdConnectorSwitch)
      .values({ id: 1, ...change })
      .onConflictDoUpdate({ target: hmdConnectorSwitch.id, set: change });
    await tx.audit({ event: "connector_switch", outcome: "allowed", at: Date.now(), actorId: userId, enabled });
  });
}
