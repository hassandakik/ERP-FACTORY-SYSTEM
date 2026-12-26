import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export interface PendingLoadingExportRow {
  id: number;
  customerId: number;
  customerName: string;
  totalQtyBales: number;
  totalWeightKg: string | null;
  proformaIdUsed: number | null;
  proformaName: string | null;
  loadingStartedAt: string | null;
  containerNotes: string | null;
}

interface PendingLoadingsExportProps {
  /** The loadings the cards show, in the same (customer-grouped) order. */
  rows: readonly PendingLoadingExportRow[];
  /** The "Started" text the cards show (date and time). */
  formatStarted: (value: string | null) => string;
}

/** Excel export of the Pending Loadings cards under the current search, customer and sort. */
export function PendingLoadingsExport({ rows, formatStarted }: PendingLoadingsExportProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <RowsExportMenu
      title={t("factory-loading.pendingLoadings")}
      rows={rows}
      columns={[
        {
          header: t("factory-loading.customer"),
          value: (load) => load.customerName || t("factory-loading.customer3", { customerId: String(load.customerId) }),
        },
        { header: t("factory-loading.loading4"), value: (load) => load.id, type: "text" },
        {
          header: t("factory-loading.proforma"),
          value: (load) =>
            load.proformaIdUsed
              ? load.proformaName || t("factory-loading.proforma3", { proformaIdUsed: String(load.proformaIdUsed) })
              : t("factory-loading.noProformaLinked"),
        },
        { header: t("factory-loading.started"), value: (load) => formatStarted(load.loadingStartedAt) },
        { header: t("factory-loading.balesScanned2"), value: (load) => load.totalQtyBales || 0, type: "count" },
        {
          header: t("factory-loading.weightKg"),
          value: (load) => (load.totalWeightKg ? Number.parseFloat(load.totalWeightKg) : null),
          type: "weight",
        },
        { header: t("factory-loading.note"), value: (load) => load.containerNotes },
      ]}
      resource="factory.customer_orders"
      className="h-10 rounded-xl"
      data-testid="button-export-pending-loadings"
    />
  );
}
