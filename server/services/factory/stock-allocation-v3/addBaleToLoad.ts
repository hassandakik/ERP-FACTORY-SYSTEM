import { db } from "../../../db";
import { factoryBales, factoryV3LoadBales } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { operationalLocationAllowed } from "@shared/factoryOperationalLocation";
import type { ScannedBaleRow } from "../../../routes/factory/stock-allocation-v3/registerStockAllocationV3LoadBaleRoutes";

interface AddBaleToLoadInput {
  companyId: number;
  selectedBale: ScannedBaleRow;
  locationPolicy:
    | {
        scoped: boolean;
        restricted: boolean;
        options: { id: number; name: string; companyId: number; active: boolean; deletedAt: Date | null }[];
        defaultLocationId: number | null;
        allowedLocationId: number | null;
      }
    | { restricted: boolean; allowedLocationId: null };
  loadId: number;
  user: { id: string | null; name: string | null };
}

export function addBaleToLoad({ companyId, selectedBale, locationPolicy, loadId, user }: AddBaleToLoadInput) {
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ status: factoryBales.status, erpLocationId: factoryBales.erpLocationId })
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, selectedBale.id)))
      .for("update");
    if (
      !locked ||
      locked.status === "LOST" ||
      locked.status !== selectedBale.status ||
      !operationalLocationAllowed(locationPolicy, locked.erpLocationId)
    )
      return [];
    return tx
      .insert(factoryV3LoadBales)
      .values({
        loadId,
        baleId: selectedBale.id,
        baleReference: selectedBale.referenceNumber || selectedBale.baleCode,
        articleCode: selectedBale.articleCode,
        productName: selectedBale.productName,
        weightKg: selectedBale.weightKg,
        phase: "scanned",
        addedBy: user.id,
        addedByName: user.name,
      })
      .returning();
  });
}
