import { getErrorMessage } from "../../../lib/httpHandlers";
import type { DbTransaction } from "../../../db";
import { writeAuditEvent } from "../../audit/auditService";
import { assertStockImportAllowedTx, RAW_STOCK_IMPORT_AUDIT } from "../stockImportPolicy";
import { factoryContainers, factoryRawStock, factorySuppliers } from "@shared/schema";
import { and, eq, ilike } from "drizzle-orm";

export type RawStockInput = {
  containerNumber: string;
  receivedKg: string;
  usedKg?: string;
  costPerKg: string;
  arrivalDate?: string;
  supplierName?: string;
};
export async function importRawStockTx(
  tx: DbTransaction,
  companyId: number,
  items: RawStockInput[],
  actor: { userId: string; username: string }
) {
  await assertStockImportAllowedTx(tx, companyId);
  let imported = 0;
  const errors: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.containerNumber || !item.containerNumber.trim()) {
      errors.push(`Row ${i + 1}: Container number is required`);
      continue;
    }
    if (!item.receivedKg) {
      errors.push(`Row ${i + 1}: Received KG is required`);
      continue;
    }
    if (!item.costPerKg) {
      errors.push(`Row ${i + 1}: Cost per KG is required`);
      continue;
    }
    try {
      await tx.transaction(async (row) => {
        let supplierId: number | null = null;
        if (item.supplierName && item.supplierName.trim()) {
          const [supplier] = await row
            .select()
            .from(factorySuppliers)
            .where(
              and(eq(factorySuppliers.companyId, companyId), ilike(factorySuppliers.name, item.supplierName.trim()))
            );
          if (supplier) {
            supplierId = supplier.id;
          }
        }

        let [container] = await row
          .select()
          .from(factoryContainers)
          .where(
            and(
              eq(factoryContainers.companyId, companyId),
              eq(factoryContainers.containerNumber, item.containerNumber.trim())
            )
          );

        const containerCreated = !container;
        if (!container) {
          [container] = await row
            .insert(factoryContainers)
            .values({
              companyId,
              containerNumber: item.containerNumber.trim(),
              supplierId,
              totalKg: item.receivedKg,
              ratePerKg: item.costPerKg,
              arrivalDate: item.arrivalDate || null,
              status: "RECEIVED",
            })
            .returning();
        } else if (supplierId && !container.supplierId) {
          await row.update(factoryContainers).set({ supplierId }).where(eq(factoryContainers.id, container.id));
        }
        // The import carries no currency: the cost is in the container's
        // currency, so it is the USD cost only for a USD container. Any other
        // currency stays without a USD cost (not valued) until its rate is
        // confirmed (wave 11: never a native-currency cost as USD).
        const containerIsUsd = (container.currencyCode || "USD").toUpperCase() === "USD";
        const [rawStock] = await row
          .insert(factoryRawStock)
          .values({
            companyId,
            containerId: container.id,
            receivedKg: item.receivedKg,
            usedKg: item.usedKg || "0",
            costPerKg: item.costPerKg,
            costPerKgUsd: containerIsUsd ? String(item.costPerKg) : null,
          })
          .returning({ id: factoryRawStock.id });
        // One audit row per raw-stock row: it is also how the readiness
        // report finds the rows imported at spreadsheet cost.
        const buildWriteAuditEventInput = () => ({
          userId: actor.userId,
          username: actor.username,
          companyId,
          action: RAW_STOCK_IMPORT_AUDIT.action,
          tableName: RAW_STOCK_IMPORT_AUDIT.tableName,
          recordId: rawStock.id,
          recordIdentifier: `raw-stock import: container ${container.containerNumber}`,
          metadata: {
            source: "factory_raw_stock_import",
            containerId: container.id,
            containerCreated,
            receivedKg: String(item.receivedKg),
            usedKg: String(item.usedKg || "0"),
            costPerKg: String(item.costPerKg),
            costPerKgUsd: containerIsUsd ? String(item.costPerKg) : null,
          },
        });
        await writeAuditEvent(buildWriteAuditEventInput(), row);
      });
      imported++;
    } catch (err: unknown) {
      errors.push(`Row ${i + 1}: ${getErrorMessage(err)}`);
    }
  }
  return { imported, errors };
}
