import { lineAmount, toMoney } from "../../../lib/money";
import { logAudit } from "../../helpers/auditHelpers";
import { HttpError } from "../../../lib/httpHandlers";
import type { DbTransaction } from "../../../db";
import { factoryBales, customerOrderBales, factoryV3LoadBales, factoryInvoiceLoadingBales } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { setFactoryBaleCostTx } from "../factory-stock-writes/factoryBaleWrites";

export async function correctBaleWeightTx(
  tx: DbTransaction,
  companyId: number,
  id: number,
  rawWeight: number,
  actor: { userId: string; username: string }
) {
  const newWeightStr = rawWeight.toFixed(3);
  // Fetch bale and verify ownership
  const [bale] = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.id, id), eq(factoryBales.companyId, companyId)));

  if (!bale) throw new HttpError(404, `Bale #${id} was not found in this company`);

  // Exact weight x rate, rounded once: 3.000 kg at 1.115 is 3.35, not 3.34.
  const newTotalCost = lineAmount(newWeightStr, bale.costPerKg).toFixed(2);
  const oldWeight = toMoney(bale.weightKg).toNumber();

  // 1. Update the bale itself
  const updatedBale = await setFactoryBaleCostTx(
    tx,
    { companyId, baleId: id },
    { weightKg: newWeightStr, totalCost: newTotalCost }
  );

  if (!updatedBale) throw new HttpError(404, `Bale #${id} was not found in this company`);

  // 2. Update factory_v3_load_bales (loading order scans)
  const loadBalesResult = await tx
    .update(factoryV3LoadBales)
    .set({ weightKg: newWeightStr })
    .where(eq(factoryV3LoadBales.baleId, id));

  // 3. Update factory_invoice_loading_bales (invoice loading session scans)
  const invoiceBalesResult = await tx
    .update(factoryInvoiceLoadingBales)
    .set({ weightKg: newWeightStr })
    .where(eq(factoryInvoiceLoadingBales.baleId, id));

  // 4. Update customer_order_bales (weight column is "weight", not "weightKg")
  const orderBalesResult = await tx
    .update(customerOrderBales)
    .set({ weight: newWeightStr })
    .where(eq(customerOrderBales.baleId, id));

  const weightResult = {
    bale: updatedBale,
    oldWeight,
    newWeight: rawWeight,
    updatedLoadBales: loadBalesResult?.rowCount ?? 0,
    updatedInvoiceBales: invoiceBalesResult?.rowCount ?? 0,
    updatedOrderBales: orderBalesResult?.rowCount ?? 0,
  };
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "update",
      tableName: "factory_bales",
      recordId: id,
      recordIdentifier: weightResult.bale.referenceNumber || `Bale #${id}`,
      changes: { weightKg: { old: weightResult.oldWeight, new: weightResult.newWeight } },
    },
    tx
  );
  return weightResult;
}
