/** Read-only Phase 4 stock verification before committing a linked PO. */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { stockItemCodeAliases, stockItems } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { kinshasaEurogulfStockGroupId } from "./payment-core/kinshasaEurogulfCatalog";
import { loadKinshasaHistoricalStockProofs } from "./payment-core/kinshasaHistoricalStockProof";
import { db } from "../../db";
import { eligibleDestinations, withinTrustedPair } from "./containerTradingImport";
import { type WorkbookPreview, TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { planDestinationStockMapping, type IncomingStockLine } from "./destinationStockMapping";

export interface StockPreviewSelection {
  containerNumber: string;
  destinationCompanyId: number;
}

export async function previewDestinationStock(args: {
  sourceCompanyId: number;
  userId: string;
  role: string;
  externalSupplierId?: number;
  preview: WorkbookPreview;
  selections: StockPreviewSelection[];
}) {
  const { sourceCompanyId, userId, role, preview, selections, externalSupplierId } = args;
  const allowed = await eligibleDestinations(sourceCompanyId, userId, role, true);
  const allowedIds = new Set(allowed.map((destination) => destination.id));
  if (selections.length !== preview.containers.length) {
    throw new TradingImportError(400, "Verify one destination for every container");
  }
  const selectedByContainer = new Map<string, number>();
  for (const selection of selections) {
    const name = selection.containerNumber.trim().toUpperCase();
    if (
      !name ||
      selectedByContainer.has(name) ||
      !Number.isSafeInteger(selection.destinationCompanyId) ||
      !allowedIds.has(selection.destinationCompanyId)
    ) {
      throw new TradingImportError(400, "Duplicate or unauthorized destination selection");
    }
    selectedByContainer.set(name, selection.destinationCompanyId);
  }
  const destinations = [...new Set(selections.map((selection) => selection.destinationCompanyId))];
  const lines: IncomingStockLine[] = [];
  for (const container of preview.containers) {
    const companyId = selectedByContainer.get(container.containerNumber.trim().toUpperCase());
    if (!companyId)
      throw new TradingImportError(400, "Missing destination company for container " + container.containerNumber);
    for (const line of container.items) {
      lines.push({
        containerNumber: container.containerNumber,
        destinationCompanyId: companyId,
        rowNum: line.rowNum,
        barcode: line.barcode || "",
        itemName: line.itemName,
      });
    }
  }

  return withinTrustedPair(sourceCompanyId, destinations, async () => {
    const companyIds = [sourceCompanyId, ...destinations];
    const [items, aliases] = await Promise.all([
      db.select().from(stockItems).where(inArray(stockItems.companyId, companyIds)),
      db.select().from(stockItemCodeAliases).where(inArray(stockItemCodeAliases.companyId, companyIds)),
    ]);
    const [supplier] =
      externalSupplierId === undefined
        ? []
        : await db
            .select()
            .from(companyScopedSuppliers)
            .where(
              and(
                eq(companyScopedSuppliers.id, externalSupplierId),
                eq(companyScopedSuppliers.companyId, sourceCompanyId),
                eq(companyScopedSuppliers.active, true),
                isNull(companyScopedSuppliers.deletedAt)
              )
            );
    if (externalSupplierId !== undefined && !supplier) {
      throw new TradingImportError(400, "Select an active supplier in Properties");
    }
    const verifiedGroupId = await kinshasaEurogulfStockGroupId(db, sourceCompanyId, destinations, supplier);
    const historicalStockProofs = await loadKinshasaHistoricalStockProofs(db, verifiedGroupId, {
      items,
      aliases,
      lines,
    });
    const plan = planDestinationStockMapping({
      historicalStockProofs,
      sourceCompanyId,
      items,
      aliases,
      allowedDestinationIds: destinations,
      kinshasaEurogulfStockGroupId: verifiedGroupId,
      lines,
    });
    return {
      fileSha256: preview.sha256,
      sourceCompanyId,
      verifiedRows: plan.assignments.length,
      createdItemCount: plan.creations.length,
      createdPropertiesItemCount: plan.sourceCreations.length,
      reusedLineCount: plan.reusedCount,
      rows: plan.assignments.map((assignment) => ({
        containerNumber: assignment.containerNumber,
        destinationCompanyId: assignment.destinationCompanyId,
        excelRow: assignment.rowNum,
        code: assignment.code,
        name: assignment.name,
        uom: assignment.uom,
        sourceStockItemId: assignment.sourceItemId > 0 ? assignment.sourceItemId : null,
        destinationStockItemId: assignment.destinationItemId,
        action: assignment.creationKey ? ("create" as const) : ("reuse" as const),
      })),
    };
  });
}
