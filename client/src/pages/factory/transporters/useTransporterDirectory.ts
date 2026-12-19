import { useMemo } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useQuery } from "@tanstack/react-query";
import { API } from "./FactoryTransportersPaymentDialog";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  readFactoryTransporterDirectory,
  transporterFields,
  transporterKinds,
  transporterLabels,
  transporterValues,
  type TransporterDirectoryRow,
} from "./factoryTransporterFilterModel";

const tableColumns = defineLoadedTableColumns(
  transporterFields,
  transporterLabels,
  transporterKinds,
  transporterValues
);
const noRows: TransporterDirectoryRow[] = [];

export function useTransporterDirectory() {
  const { selectedCompany } = useCompany();
  const {
    data: directoryResponse,
    isLoading,
    isError: transportersError,
    refetch: refetchTransporters,
  } = useQuery<unknown>({
    queryKey: companyQueryKey(API, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const scopedRows = useMemo(
    () => readFactoryTransporterDirectory(directoryResponse, selectedCompany?.id),
    [directoryResponse, selectedCompany?.id]
  );
  const scopeError = directoryResponse !== undefined && scopedRows === null;
  const transporters = scopedRows ?? noRows;
  const headers = useLoadedTableColumnMenus(
    transporters,
    tableColumns,
    String(selectedCompany?.id),
    "factory-transporter-header"
  );

  return { isLoading, transportersError, refetchTransporters, scopeError, transporters, headers };
}
