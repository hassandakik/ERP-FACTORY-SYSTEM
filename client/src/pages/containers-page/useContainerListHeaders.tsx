// Extracted from ./Containers.tsx
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog, containersText } from "@/i18n/catalog/containers";
import { useCompany } from "@/contexts/CompanyContext";
import { useContainerQueries } from "../containers/useContainerQueries";
import { useContainerFilters } from "../containers/useContainerFilters";
import { useMemo } from "react";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { containerListColumns } from "./containerListColumns";

export function useContainerListHeaders(
  suppliers: ReturnType<typeof useContainerQueries>["suppliers"],
  containers: ReturnType<typeof useContainerFilters>["containers"],
  hasLoadedContainers: boolean,
  hasLoadedSuppliers: boolean,
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]
) {
  const { t } = useModuleTranslation(containersCatalog);
  const getSupplierName = (supplierId: number) => {
    const supplier = suppliers.find((s) => s.id === supplierId);
    return supplier ? supplier.legalName : containersText("containers.unknown");
  };
  const supplierNames = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id, supplier.legalName])),
    [suppliers]
  );
  const listColumns = useMemo(() => containerListColumns(supplierNames, t), [supplierNames, t]);
  const listHeaders = useLoadedTableColumnMenus(
    hasLoadedContainers && hasLoadedSuppliers ? containers : [],
    listColumns,
    `erp-containers:${selectedCompany?.id ?? "none"}`,
    "erp-containers"
  );
  const columnRulesReady = hasLoadedContainers && hasLoadedSuppliers;
  const displayedContainers = columnRulesReady ? listHeaders.filteredRows : containers;
  return { getSupplierName, listHeaders, columnRulesReady, displayedContainers };
}
