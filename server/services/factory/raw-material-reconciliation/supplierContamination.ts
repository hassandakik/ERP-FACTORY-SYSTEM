import type { CrossCompanyContaminationRow } from "./rawMaterialReconciliationTypes";

export function checkSupplierCompany(
  ms: { id: number; supplierId: number | null; batchCompanyId: number },
  supplierCompanyById: Map<number, number>,
  crossCompanyContamination: CrossCompanyContaminationRow[]
) {
  const supplierCompanyId = ms.supplierId ? supplierCompanyById.get(ms.supplierId) : undefined;
  if (ms.supplierId && supplierCompanyId !== undefined && supplierCompanyId !== ms.batchCompanyId) {
    crossCompanyContamination.push({
      table: "factory_mix_batch_sources",
      rowId: ms.id,
      rowCompanyId: ms.batchCompanyId,
      referencedEntity: `supplier #${ms.supplierId}`,
      referencedCompanyId: supplierCompanyId,
      detail: `Mix batch source #${ms.id} (batch company ${ms.batchCompanyId}) references supplier #${ms.supplierId} which belongs to company ${supplierCompanyId}`,
    });
  }
}
