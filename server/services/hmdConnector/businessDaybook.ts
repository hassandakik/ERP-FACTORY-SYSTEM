import { and, eq } from "drizzle-orm";
import { containers, factoryDaybookEntries as entries, factoryDaybookEntryEdits } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
const entryId = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const reason = { type: "string", minLength: 1, maxLength: 250 } as const;
export const daybookSchemas = {
  edit: closedObject({ entryId, reason, description: reason }),
  delete: closedObject({ entryId, reason }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function lockDocumentEntry(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof daybookSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { entryId: id, reason, description } = input as { entryId: number; reason: string; description?: string };
  const scope = and(eq(entries.id, id), eq(entries.companyId, companyId));
  const [row] = await tx.select().from(entries).where(scope).for("update");
  const invalidDocumentChange = () =>
    !row ||
    !reason.trim() ||
    !["DOC_UPLOAD", "DOC_DELETE"].includes(row.txType) ||
    row.referenceTable !== "containers" ||
    !row.referenceId ||
    Number(row.amountUsd) !== 0 ||
    Number(row.amountCurrency) !== 0 ||
    (action === "edit" && (!description?.trim() || description === row.description));
  if (!row.referenceId || invalidDocumentChange()) reject();
  return { userId, companyId, action, tx, actor, id, reason, description, scope, row, containerId: row.referenceId };
}
export async function daybookPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof daybookSchemas,
  input: Json
) {
  const documentEntryState = await lockDocumentEntry(db, userId, companyId, action, input);
  const { tx, actor, id, reason, description, scope, row, containerId } = documentEntryState;
  const [container] = await tx
    .select({ number: containers.containerNumber })
    .from(containers)
    .where(and(eq(containers.id, containerId), eq(containers.companyId, companyId)))
    .for("share");
  if (!container) reject();
  async function apply() {
    if (action === "edit") {
      const [saved] = await tx.update(entries).set({ description }).where(scope).returning();
      if (!saved || saved.description !== description) reject();
      await tx.insert(factoryDaybookEntryEdits).values({
        daybookEntryId: id,
        editedBy: userId,
        beforeJson: JSON.stringify(row),
        afterJson: JSON.stringify(saved),
        reason: reason.trim(),
      });
    } else if (!(await tx.delete(entries).where(scope).returning()).length) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: action === "edit" ? "update" : "delete",
        tableName: "factory_daybook_entries",
        recordId: id,
        recordIdentifier: container.number,
        changes: { description: { old: row.description, new: description ?? null }, reason: { new: reason } },
      },
      tx
    );
    return "daybook-" + action + "-" + companyId + "-" + id;
  }
  return {
    summary: { container: container.number, previous: row.description, type: row.txType, date: row.txDate },
    revision: JSON.stringify(row),
    apply,
  };
}
