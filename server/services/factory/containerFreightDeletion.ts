/**
 * Deleting a container freight charge.
 *
 * The freight row is deleted first, scoped to the company and the container,
 * so a freight id that belongs to another company matches nothing and nothing
 * else is touched. Its payments (scoped to the same company) and the daybook
 * entry follow in the same transaction, so the charge and its payments go
 * together or not at all.
 */
import { and, eq } from "drizzle-orm";
import { containerFreight, containerFreightPayments } from "@shared/schema";
import { db } from "../../db";
import { writeDaybookEntry } from "./factoryDaybookWriter";

export interface DeleteContainerFreightInput {
  companyId: number;
  containerId: number;
  freightId: number;
  txDate: string;
  createdBy?: string;
}

/** Returns false when no freight with that id exists on this company's container. */
export async function deleteContainerFreight(input: DeleteContainerFreightInput): Promise<boolean> {
  const { companyId, containerId, freightId } = input;
  return db.transaction(async (tx) => {
    const [freight] = await tx
      .delete(containerFreight)
      .where(
        and(
          eq(containerFreight.id, freightId),
          eq(containerFreight.containerId, containerId),
          eq(containerFreight.companyId, companyId)
        )
      )
      .returning();
    if (!freight) return false;

    await tx
      .delete(containerFreightPayments)
      .where(
        and(
          eq(containerFreightPayments.containerFreightId, freight.id),
          eq(containerFreightPayments.companyId, companyId)
        )
      );

    await writeDaybookEntry(tx, {
      companyId,
      txDate: input.txDate,
      txType: "FREIGHT_DELETE",
      referenceId: containerId,
      referenceTable: "containers",
      description: `Deleted freight charge ${freight.currency} ${freight.freightAmount} from container #${containerId}`,
      currencyCode: freight.currency,
      amountCurrency: Number(freight.freightAmount),
      createdBy: input.createdBy,
    });
    return true;
  });
}
