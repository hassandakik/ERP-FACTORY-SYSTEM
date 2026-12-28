import { batchColumns, rawColumns } from "./productionSummaryColumns";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { BarChart3, Package, Boxes } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { DataTable } from "@/components/ui/data-table";
import type { FactoryMixBatch } from "@shared/schema";
import { ProductionSummaryKpiCards } from "./ProductionSummaryKpiCards";
import { ProductionSummaryToday } from "./ProductionSummaryToday";
import { ProductionSummaryWeekMonth } from "./ProductionSummaryWeekMonth";
import {
  getToday,
  getWeekStart,
  getMonthStart,
  filterBalesByDate,
  type RawStockRow,
  type ProductionBaleRow,
} from "./ProductionSummaryHelpers";
import { API } from "@/lib/api/endpoints";
import { batchUtilizationColumns, rawStockColumns, renderLoadingSkeleton } from "./productionSummaryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export default function ProductionSummary() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const {
    data: balesData,
    isLoading: balesLoading,
    isError: balesError,
    refetch: refetchBales,
  } = useQuery<ProductionBaleRow[]>({
    queryKey: companyQueryKey(API.factory.bales.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const {
    data: mixBatches,
    isLoading: batchesLoading,
    isError: batchesError,
    refetch: refetchBatches,
  } = useQuery<FactoryMixBatch[]>({
    queryKey: companyQueryKey("/api/factory/mix-batches?profile=summary", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const {
    data: rawStock,
    isLoading: rawStockLoading,
    isError: rawStockError,
    refetch: refetchRawStock,
  } = useQuery<RawStockRow[]>({
    queryKey: companyQueryKey(API.factory.rawStock.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });

  const isLoading = balesLoading || batchesLoading || rawStockLoading;
  const activeRows = (mixBatches ?? []).filter((row) => row.status === "ACTIVE");
  const batchRules = useToolbarColumnRules(
    batchesLoading || batchesError ? [] : activeRows,
    batchColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, batchesLoading, batchesError]),
    "production-summary-batches",
    t("factory-production.batchUtilizationFilters")
  );
  const resolveRawStockLoading = () => (rawStockLoading || rawStockError ? [] : (rawStock ?? []));
  const rawRules = useToolbarColumnRules(
    resolveRawStockLoading(),
    rawColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, rawStockLoading, rawStockError]),
    "production-summary-raw",
    t("factory-production.rawStockFilters")
  );
  if (isLoading) {
    return renderLoadingSkeleton();
  }

  const hasMissingSource = () =>
    (balesError && !balesData) || (batchesError && !mixBatches) || (rawStockError && !rawStock);
  if (hasMissingSource()) {
    return (
      <SummaryLoadError refetchBales={refetchBales} refetchBatches={refetchBatches} refetchRawStock={refetchRawStock} />
    );
  }

  const allBales = balesData || [];
  const allBatches = mixBatches || [];
  const allRawStock = rawStock || [];

  const totalBalesCount = allBales.length;
  const totalWeightProduced = allBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);
  const activeBatches = allBatches.filter((b) => b.status === "ACTIVE");
  const activeBatchCount = activeBatches.length;
  const rawStockAvailable = allRawStock.reduce((sum, r) => sum + parseFloat(r.remainingKg || "0"), 0);

  const today = getToday();
  const weekStart = getWeekStart();
  const monthStart = getMonthStart();

  const todayBales = filterBalesByDate(allBales, today);
  const todayCount = todayBales.length;
  const todayWeight = todayBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  const weekBales = filterBalesByDate(allBales, weekStart);
  const weekCount = weekBales.length;
  const weekWeight = weekBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  const monthBales = filterBalesByDate(allBales, monthStart);
  const monthCount = monthBales.length;
  const monthWeight = monthBales.reduce((sum, row) => sum + parseFloat(row.bale.weightKg || "0"), 0);

  const renderCardContent = () => (
    <CardContent>
      {rawRules.controls}
      {rawRules.noMatches && (
        <p className="text-sm text-muted-foreground">{t("factory-production.noStockRowsMatch")}</p>
      )}
      {allRawStock.length > 0 ? (
        <div className="overflow-x-auto">
          <DataTable
            columns={rawStockColumns()}
            rows={rawStockError ? allRawStock : rawRules.filteredRows}
            rowKey={(row) =>
              row.id ?? JSON.stringify([row.supplierId, row.supplierName, row.sourceType, row.categoryId])
            }
            rowProps={(row) => ({ "data-testid": `row-raw-stock-${row.id ?? row.supplierId}` })}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-6" data-testid="text-no-raw-stock">
          {t("factory-production.noRawStockEntries")}
        </p>
      )}
    </CardContent>
  );
  return (
    <div className="space-y-6">
      <PageHeader title={t("factory-production.productionSummary")} icon={<BarChart3 className="h-5 w-5" />}>
        <RowsExportMenu
          title={t("factory-production.productionSummary")}
          sheetName={t("factory-production.batchUtilization")}
          rows={activeBatches}
          columns={[
            { header: t("factory-production.batch2"), value: (batch) => batch.name || batch.batchCode },
            {
              header: t("factory-production.totalKg2"),
              value: (batch) => parseFloat(batch.totalWeightKg || "0"),
              type: "number",
            },
            {
              header: t("factory-production.usedKg"),
              value: (batch) => parseFloat(batch.usedKg || "0"),
              type: "number",
            },
            {
              header: t("factory-production.remainingKg"),
              value: (batch) => parseFloat(batch.totalWeightKg || "0") - parseFloat(batch.usedKg || "0"),
              type: "number",
            },
            {
              header: t("factory-production.utilization"),
              value: (batch) => {
                const total = parseFloat(batch.totalWeightKg || "0");
                const used = parseFloat(batch.usedKg || "0");
                return `${(total > 0 ? Math.min((used / total) * 100, 100) : 0).toFixed(0)}%`;
              },
            },
          ]}
          extraSheets={[
            {
              name: "Raw Stock Status",
              rows: allRawStock,
              columns: [
                {
                  header: t("factory-production.container3"),
                  value: (row: RawStockRow) => row.containerNumber || row.supplierName || "",
                },
                {
                  header: t("factory-production.receivedKg"),
                  value: (row: RawStockRow) => parseFloat(row.receivedKg || "0"),
                  type: "number",
                },
                {
                  header: t("factory-production.usedKg"),
                  value: (row: RawStockRow) => parseFloat(row.usedKg || "0"),
                  type: "number",
                },
                {
                  header: t("factory-production.remainingKg"),
                  value: (row: RawStockRow) => parseFloat(row.remainingKg || "0"),
                  type: "number",
                },
                {
                  header: t("factory-production.costKg2"),
                  value: (row: RawStockRow) => parseFloat(row.costPerKg || "0"),
                  type: "number",
                },
              ],
            },
          ]}
          resource="factory.production"
        />
      </PageHeader>

      <ProductionSummaryKpiCards
        totalBalesCount={totalBalesCount}
        totalWeightProduced={totalWeightProduced}
        activeBatchCount={activeBatchCount}
        rawStockAvailable={rawStockAvailable}
      />

      <ProductionSummaryToday todayCount={todayCount} todayWeight={todayWeight} />

      <ProductionSummaryWeekMonth
        weekCount={weekCount}
        weekWeight={weekWeight}
        monthCount={monthCount}
        monthWeight={monthWeight}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <Boxes className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">{t("factory-production.batchUtilization")}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {batchRules.controls}
          {batchRules.noMatches && (
            <p className="text-sm text-muted-foreground">{t("factory-production.noBatchesMatchThe")}</p>
          )}
          {activeBatches.length > 0 ? (
            <div className="overflow-x-auto">
              <DataTable
                columns={batchUtilizationColumns()}
                rows={batchesError ? activeBatches : batchRules.filteredRows}
                rowKey={(batch) => batch.id}
                rowProps={(batch) => ({ "data-testid": `row-batch-util-${batch.id}` })}
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-6" data-testid="text-no-active-batches">
              {t("factory-production.noActiveBatches")}
            </p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <Package className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">{t("factory-production.rawStockStatus")}</CardTitle>
          </div>
        </CardHeader>
        {renderCardContent()}
      </Card>
    </div>
  );
}

function SummaryLoadError({
  refetchBales,
  refetchBatches,
  refetchRawStock,
}: {
  refetchBales: () => unknown;
  refetchBatches: () => unknown;
  refetchRawStock: () => unknown;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <ErrorState
      onAction={() => {
        void refetchBales();
        void refetchBatches();
        void refetchRawStock();
      }}
      actionLabel={t("factory-production.tryAgain")}
    />
  );
}
