import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { SuppliersModel } from "./FactorySuppliersDirectoryMetric";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

type DirectorySupplier = SuppliersModel["filteredTopLevel"][number];

/** Excel export of the supplier cards on screen (same order, same balance sign as the cards). */
export function SuppliersDirectoryExport({
  model,
  suppliers,
}: {
  model: SuppliersModel;
  suppliers: readonly DirectorySupplier[];
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const projection = useUsdReportProjection();
  return (
    <RowsExportMenu
      title={t("factory-suppliers.brokersAndSuppliers")}
      rows={suppliers}
      columns={[
        { header: t("factory-suppliers.supplier"), value: (supplier) => supplier.name },
        {
          header: t("factory-suppliers.role"),
          value: (supplier) =>
            model.subAccountsByParent[supplier.id]?.length || supplier.isBroker
              ? factorySuppliersText("factory-suppliers.broker")
              : factorySuppliersText("factory-suppliers.supplier"),
        },
        { header: t("factory-suppliers.containers2"), value: (supplier) => supplier.totalContainers, type: "number" },
        {
          header: "OTW",
          value: (supplier) =>
            supplier.otwByCurrency
              ? Object.values(supplier.otwByCurrency).reduce((left, right) => left + right, 0)
              : supplier.pendingContainers || 0,
          type: "number",
        },
        {
          header: t("factory-suppliers.weightKg"),
          value: (supplier) => parseFloat(supplier.totalKg || "0") || null,
          type: "number",
        },
        {
          header: t("factory-suppliers.lastContainer"),
          value: (supplier) => (supplier.lastContainerDate ? model.formatDate(supplier.lastContainerDate) : null),
        },
        {
          // Positive = we owe them (the card shows it as a negative, red amount).
          header: t("factory-suppliers.balanceEquivalent", { currencyCode: String(projection.currencyCode) }),
          value: (supplier) =>
            supplier.usdEquivalentBalance == null ? null : projection.amount(-Number(supplier.usdEquivalentBalance)),
          type: "money",
          numberFormatOptions: { currencyCode: projection.currencyCode },
        },
        {
          header: t("factory-suppliers.missingFxRates"),
          value: (supplier) =>
            supplier.usdEquivalentBalance == null ? (supplier.usdEquivalentMissingRates || []).join(", ") : null,
        },
      ]}
      resource="factory.accounting"
      size="default"
      data-testid="button-export-suppliers-directory"
    />
  );
}
