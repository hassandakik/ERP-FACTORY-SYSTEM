import { sql } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { FREIGHT_HANDOVER_EVENT, freightHandoverKey } from "../../intercompany/historicalFreightAccount";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { AccountMigrationConflict } from "./accountMigrationConflict";
import type { StatementHandoverPreview } from "./statementHandoverPreview";

/**
 * A freight creditor handed over by statement handover is also the successor
 * the converted Properties trades must credit when an authorized freight
 * revision changes their freight. Record the version 2 freight handover and
 * prove, through the same database rule the revision guard uses, that every
 * converted trade now resolves to the successor.
 */
export async function recordFreightStatementHandoverTx(
  tx: DbTransaction,
  input: {
    handoverId: number;
    data: StatementHandoverPreview["data"];
    successorAccountId: number;
    reviewDigest: string;
    actorUserId: string;
    pairs: readonly { mirrorVoucherId: number; reversalVoucherId: number }[];
  }
): Promise<number> {
  const d = input.data;
  if (!["Liability", "Current Liability"].includes(d.original.accountType)) {
    throw new AccountMigrationConflict("A parent freight creditor must be a liability account.");
  }
  await assertTransactionCompanyScope(tx, d.destinationCompanyId);
  const [event] = await tx
    .insert(intercompanyAuditEvents)
    .values({
      eventKey: freightHandoverKey(d.destinationCompanyId, d.original.id),
      eventType: FREIGHT_HANDOVER_EVENT,
      sourceCompanyId: d.destinationCompanyId,
      actorUserId: input.actorUserId,
      sourceReference: String(d.original.id),
      payload: {
        version: 2,
        statementHandoverId: input.handoverId,
        formerParentId: d.sourceCompanyId,
        propertiesId: d.destinationCompanyId,
        originalAccountId: d.original.id,
        originalCode: d.original.code,
        successorAccountId: input.successorAccountId,
        tradeIds: d.freight.tradeIds,
        legacyPoCount: d.freight.legacyPoCount,
        effectiveDate: d.handoverDate,
        reviewDigest: input.reviewDigest,
        historyDigest: d.historyDigest,
        mirroredVoucherCount: input.pairs.length,
        originalVoucherOwnershipPreserved: true,
      },
    })
    .onConflictDoNothing()
    .returning({ id: intercompanyAuditEvents.id });
  if (!event)
    throw new AccountMigrationConflict(
      "This freight creditor already has a freight handover; it must not be handed over again."
    );
  for (const tradeId of d.freight.tradeIds) {
    const check = await tx.execute<{ ok: boolean }>(
      sql`SELECT public.properties_freight_handover_ok(${event.id},${tradeId},${input.successorAccountId}) AS ok`
    );
    if (check.rows[0]?.ok !== true) {
      throw new AccountMigrationConflict(
        `Converted trade #${tradeId} does not resolve to the successor freight account.`
      );
    }
  }
  return event.id;
}
