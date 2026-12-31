import { and, eq, isNull } from "drizzle-orm";
import { DEFAULT_COMPANY_TIME_ZONE } from "@shared/companyTimeZone";
import { canonicalStockMovements, customers, companySettings, inventory, stockItems } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../db";
import { assertCustomRecordDeletion, CustomDeleteWindowRefusal } from "./customBusinessActionGate";

type Party = "supplier" | "customer";
type MasterData = Party | "stockItem";

function calendarDate(created: Date, timezone: string | null | undefined) {
  if (!(created instanceof Date) || !Number.isFinite(created.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || DEFAULT_COMPANY_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(created);
  } catch {
    return null;
  }
}

async function lockPartyCreation(tx: DbTransaction, kind: MasterData, companyId: number, id: number) {
  const table = kind === "supplier" ? companyScopedSuppliers : kind === "customer" ? customers : stockItems;
  const [party] = await tx
    .select({ createdAt: table.createdAt })
    .from(table)
    .where(and(eq(table.id, id), eq(table.companyId, companyId), isNull(table.deletedAt)))
    .for("update");
  if (!party) throw new CustomDeleteWindowRefusal("The record is missing or already deleted.");
  const [settings] = await tx
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, companyId))
    .limit(1);
  return calendarDate(party.createdAt, settings?.timezone);
}

/** Existing legacy callers are unchanged; delegated live deletions recheck a locked record. */
export async function enforceCustomPartyDeletion(
  tx: DbTransaction,
  input: { delegated?: boolean; kind: MasterData; companyId: number; id: number; userId: string }
) {
  if (!input.delegated) return;
  const recordDate = await lockPartyCreation(tx, input.kind, input.companyId, input.id);
  if (input.kind === "stockItem") {
    // Delegated deletion is limited to unused masters, including historical movements.
    const [opening] = await tx
      .select({ quantity: stockItems.openingQty, value: stockItems.openingValue })
      .from(stockItems)
      .where(and(eq(stockItems.companyId, input.companyId), eq(stockItems.id, input.id)));
    if (!opening || Number(opening.quantity ?? 0) !== 0 || Number(opening.value ?? 0) !== 0) {
      throw new CustomDeleteWindowRefusal("This stock item cannot be safely deleted.");
    }
    const hasInventory = await tx
      .select({ id: inventory.id })
      .from(inventory)
      .where(and(eq(inventory.companyId, input.companyId), eq(inventory.stockItemId, input.id)))
      .limit(1);
    const hasMovement = await tx
      .select({ id: canonicalStockMovements.id })
      .from(canonicalStockMovements)
      .where(
        and(eq(canonicalStockMovements.companyId, input.companyId), eq(canonicalStockMovements.stockItemId, input.id))
      )
      .limit(1);
    if (hasInventory.length || hasMovement.length) throw new CustomDeleteWindowRefusal("Stock item has stock history.");
  }
  await assertCustomRecordDeletion(tx, {
    companyId: input.companyId,
    userId: input.userId,
    resource:
      input.kind === "supplier" ? "erp.suppliers" : input.kind === "customer" ? "erp.customers" : "erp.stock_items",
    recordDate,
  });
}
