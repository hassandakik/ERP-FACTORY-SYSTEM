import { formatQuantity, formatNumber } from "@/lib/format";
import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryDispatchBatchDetail.tsx to keep that module under the source-size cap.
import { memo, useMemo } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

import { EmptyState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { AuditScan } from "./types";
import {
  FactoryDispatchAddRideDialog,
  useFactoryDispatchBatchDetailState,
} from "./FactoryDispatchBatchDetailStateAndAddRideDialog";
export { useFactoryDispatchBatchDetailState } from "./FactoryDispatchBatchDetailStateAndAddRideDialog";
import { FactoryDispatchReopenRideDialog } from "./FactoryDispatchReopenRideDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { sumRows } from "@/lib/sumRows";

const scanColumns = defineLoadedTableColumns(
  ["ride", "reference", "article", "product", "weight"] as const,
  labelSet(
    {
      ride: "factory-loading.ride",
      reference: "factory-loading.reference",
      article: "factory-loading.article",
      product: "factory-loading.product",
      weight: "factory-loading.weightKg",
    },
    factoryLoadingText
  ),
  { ride: "number", reference: "text", article: "text", product: "text", weight: "number" },
  {
    ride: (row: AuditScan) => String(row.rideNumber),
    reference: (row: AuditScan) => row.baleReference || null,
    article: (row: AuditScan) => row.articleCode || null,
    product: (row: AuditScan) => row.productName || null,
    weight: (row: AuditScan) =>
      row.weightKg != null && Number.isFinite(Number(row.weightKg)) ? String(Number(row.weightKg)) : null,
  }
);

const WEIGHT_COLUMN: DataTableColumn<AuditScan> = {
  id: "weightKg",
  header: <FactoryLoadingMessage k="factory-loading.weightKg" />,
  numeric: true,
  className: "text-xs font-mono",
  cell: (s) => formatQuantity(s.weightKg, 3),
  total: (rows) =>
    formatQuantity(
      sumRows(rows, (s) => s.weightKg),
      3
    ),
};

/**
 * Memoised on the audit response, so typing in the page's dialogs (Add Truck
 * Ride, Reopen, invoice date) does not re-render every scan; rows mount in
 * nearby chunks.
 */
export const FactoryDispatchBatchDetailSection = memo(function FactoryDispatchBatchDetailSection({
  auditScans,
  batchId,
}: Pick<ReturnType<typeof useFactoryDispatchBatchDetailState>, "auditScans" | "batchId">) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const liveScans = useMemo(() => auditScans.filter((s) => !s.removedAt), [auditScans]);
  const rules = useToolbarColumnRules(
    liveScans,
    scanColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, batchId]),
    "dispatch-batch-audit",
    t("factory-loading.scannedBaleColumnFilters")
  );
  return (
    <div className="mt-3 border-t pt-3">
      {rules.controls}
      {rules.noMatches && (
        <p className="py-3 text-center text-sm text-muted-foreground">{t("factory-loading.noScansMatchThe")}</p>
      )}
      {liveScans.length === 0 ? (
        <EmptyState title={t("factory-loading.noActiveBaleScans")} />
      ) : (
        <div className="overflow-x-auto">
          <DataTable
            columns={[
              {
                id: "rideNumber",
                header: t("factory-loading.ride"),
                className: "text-xs font-mono",
                cell: (s) => <>#{s.rideNumber}</>,
              },
              {
                id: "reference",
                header: t("factory-loading.reference"),
                className: "text-xs font-mono font-medium",
                cell: (s) => s.baleReference,
              },
              {
                id: "article",
                header: t("factory-loading.article"),
                className: "text-xs",
                cell: (s) => s.articleCode || "—",
              },
              {
                id: "product",
                header: t("factory-loading.product"),
                className: "text-xs text-muted-foreground",
                cell: (s) => s.productName || "—",
              },
              WEIGHT_COLUMN,
              {
                id: "amount",
                header: t("factory-loading.amount"),
                numeric: true,
                className: "text-xs font-mono",
                cell: (s) => formatNumber(s.amount),
                total: (rows) => formatNumber(sumRows(rows, (s) => s.amount)),
              },
            ]}
            rows={rules.filteredRows}
            rowKey={(s) => s.id}
            chunked
            rowProps={(s) => ({ "data-testid": `row-scan-${s.id}` })}
          />
        </div>
      )}
    </div>
  );
});

export function FactoryDispatchBatchDetailDialogSection({
  addRideMutation,
  addRideOpen,
  rideForm,
  setAddRideOpen,
  setRideForm,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchDetailState>,
  "addRideMutation" | "addRideOpen" | "rideForm" | "setAddRideOpen" | "setRideForm"
>) {
  return (
    <FactoryDispatchAddRideDialog
      addRideOpen={addRideOpen}
      setAddRideOpen={setAddRideOpen}
      rideForm={rideForm}
      setRideForm={setRideForm}
      addRideMutation={addRideMutation}
    />
  );
}

export function FactoryDispatchBatchDetailReopenDialog({
  reopenRideId,
  reopenRideMutation,
  setReopenRideId,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchDetailState>,
  "reopenRideId" | "reopenRideMutation" | "setReopenRideId"
>) {
  return (
    <FactoryDispatchReopenRideDialog
      reopenRideId={reopenRideId}
      setReopenRideId={setReopenRideId}
      reopenRideMutation={reopenRideMutation}
    />
  );
}
