import { prepareVoucherCharges } from "../../../routes/factory/containers/otherChargePosting";
import type { DbTransaction } from "../../../db";
import { factoryContainerOtherCharges } from "@shared/schema";
import { eq, and } from "drizzle-orm";

/** The container's other charges become exactly the prepared list. */
export async function replaceContainerChargesTx(
  tx: DbTransaction,
  containerId: number,
  companyId: number,
  preparedCharges: ReturnType<typeof prepareVoucherCharges>["preparedCharges"]
) {
  await tx
    .delete(factoryContainerOtherCharges)
    .where(
      and(
        eq(factoryContainerOtherCharges.containerId, containerId),
        eq(factoryContainerOtherCharges.companyId, companyId)
      )
    );

  const insertValues = preparedCharges.map(({ fxRate: _fxRate, ...charge }) => charge);
  return insertValues.length > 0 ? await tx.insert(factoryContainerOtherCharges).values(insertValues).returning() : [];
}
