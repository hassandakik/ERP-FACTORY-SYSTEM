import { db } from "../../db";
import { supplierRepository } from "./supplierRepository";
import { SupplierRouteError } from "./supplierErrors";
import { logAudit } from "../../routes/helpers/_helpers";
import type { SupplierAuditActor } from "./supplierInput";

interface LinkSupplierToStockGroupInput {
  supplierId: number;
  companyId: number;
  stockGroupId: number | null;
  actor: SupplierAuditActor;
  supplier: { legalName: string; stockGroupId: number | null };
}

export function linkSupplierToStockGroup({
  supplierId,
  companyId,
  stockGroupId,
  actor,
  supplier,
}: LinkSupplierToStockGroupInput) {
  return db.transaction(async (tx) => {
    const row = await supplierRepository.updateStockGroup(supplierId, companyId, stockGroupId, tx);
    if (!row) throw new SupplierRouteError(404, "Supplier not found");
    await logAudit(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "suppliers",
        recordId: supplierId,
        recordIdentifier: supplier.legalName,
        changes: { stockGroupId: { old: supplier.stockGroupId ?? null, new: stockGroupId } },
      },
      tx
    );
    return row;
  });
}
