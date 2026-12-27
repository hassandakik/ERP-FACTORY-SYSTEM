import type { DbTransaction } from "../../../db";
import {
  factoryContainers,
  factoryRawStock,
  factoryContainerCommissions,
  factoryDaybookEntries,
  vouchers,
} from "@shared/schema";
import { eq, and, or, inArray, ilike, isNull } from "drizzle-orm";
import { removeContainerCommissionJournalTx } from "../containerCommissionJournal";
import { retireVouchersTx, sessionRetirementActor } from "../../accounting/voucher-retirement/voucherRetirement";
import { z } from "zod";
import { emptyQuery, identityOnlyBody, idParams, type RequestSchemas } from "../../../lib/validateRequest";

// ids stays optional so the handler keeps its "No container IDs provided" answer.
export const bulkDeleteContainersInput = {
  query: emptyQuery,
  body: z.strictObject({ ids: z.array(z.number()).optional() }),
} satisfies RequestSchemas;

export const deleteContainerInput = {
  params: idParams,
  query: emptyQuery,
  body: identityOnlyBody,
} satisfies RequestSchemas;

export async function deleteFactoryContainerTx(
  tx: DbTransaction,
  companyId: number,
  id: number,
  actor: ReturnType<typeof sessionRetirementActor>
) {
  // Soft-delete the container
  const [updated] = await tx
    .update(factoryContainers)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(factoryContainers.id, id), eq(factoryContainers.companyId, companyId), isNull(factoryContainers.deletedAt))
    )
    .returning({ id: factoryContainers.id });
  if (!updated) return;

  // 1. Collect child IDs for daybook cleanup
  const rsRows = await tx
    .select({ id: factoryRawStock.id })
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, id)));
  const rsIds = rsRows.map((r) => r.id);

  const commRows = await tx
    .select({ id: factoryContainerCommissions.id })
    .from(factoryContainerCommissions)
    .where(and(eq(factoryContainerCommissions.companyId, companyId), eq(factoryContainerCommissions.containerId, id)));
  const commIds = commRows.map((r) => r.id);

  // 2. Delete daybook entries linked to this container
  if (rsIds.length > 0) {
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
          inArray(factoryDaybookEntries.referenceId, rsIds)
        )
      );
  }
  if (commIds.length > 0) {
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "COMMISSION"),
          inArray(factoryDaybookEntries.referenceId, commIds)
        )
      );
  }
  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        inArray(factoryDaybookEntries.txType, ["FREIGHT", "OTHER_CHARGE", "DUTY", "CONTAINER_IMPORT", "PURCHASE"]),
        eq(factoryDaybookEntries.referenceId, id)
      )
    );

  // 3. Delete accounting vouchers and their entries. The commission
  // journal FACTORY-COMM-{container} carries a posting identity, so it is
  // removed with it (wave 8.4 continuation).
  await removeContainerCommissionJournalTx(tx, companyId, id);
  const containerVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.sourceModule, "FACTORY"),
        or(
          ilike(vouchers.voucherNumber, `FACTORY-IMPORT-${id}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-COMM-${id}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-FREIGHT-${id}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-OC-${id}-%`)
        )
      )
    );
  if (containerVouchers.length > 0) {
    const vIds = containerVouchers.map((v) => v.id);
    // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
    await retireVouchersTx(tx, {
      companyId,
      voucherIds: vIds,
      reason: "factory-container-delete",
      actor,
    });
  }
  return updated.id;
}
