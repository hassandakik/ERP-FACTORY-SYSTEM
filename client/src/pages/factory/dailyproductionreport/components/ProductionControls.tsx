// Extracted from ./ProductionTabPanel.tsx
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { productionOverviewExport } from "./productionOverviewExport";
import { ProductionDateControls } from "./ProductionDateControls";
import { useProductionTabPanelState } from "./ProductionTabPanelSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function ProductionOverviewExportMenu({
  data,
  costsHidden,
  valuationMode,
}: Pick<ReturnType<typeof useProductionTabPanelState>, "data" | "costsHidden" | "valuationMode">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const projection = useUsdReportProjection();
  const overviewExport = productionOverviewExport(data, costsHidden, valuationMode, projection);
  return (
    <RowsExportMenu
      title={t("factory-production.productionOverview")}
      sheetName={t("factory-production.products2")}
      rows={overviewExport.products}
      columns={overviewExport.productColumns}
      extraSheets={[
        {
          name: t("factory-production.mixBatches"),
          rows: overviewExport.batches,
          columns: overviewExport.batchColumns,
        },
      ]}
      period={{ from: data?.from ?? null, to: data?.to ?? null }}
      currencyCode={projection.currencyCode}
      resource="factory.production"
    />
  );
}

export function ProductionControls({ state }: { state: ReturnType<typeof useProductionTabPanelState> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { data, costsHidden, valuationMode } = state;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <h2 className="text-xl font-semibold tracking-tight">{t("factory-production.productionOverview")}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <ProductionDateControls report={state.report} />

        <ProductionOverviewExportMenu {...{ data, costsHidden, valuationMode }} />
      </div>
    </div>
  );
}
