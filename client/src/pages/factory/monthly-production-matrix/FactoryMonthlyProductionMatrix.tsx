import { ErrorText } from "@/components/error-help/ErrorText";
import { MonthlyProductionFilters } from "./MonthlyProductionFilters";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import type { EmbeddablePageProps } from "./FactoryMonthlyProductionMatrixCurrentMonth";
import { useFactoryMonthlyProductionMatrixState } from "./useFactoryMonthlyProductionMatrixState";
import { FactoryMonthlyProductionMatrixSection } from "./FactoryMonthlyProductionMatrixSection";
import { FactoryMonthlyProductionMatrixDialogSection } from "./FactoryMonthlyProductionMatrixDialogSection";
import { FactoryMonthlyProductionMatrixContent } from "./FactoryMonthlyProductionMatrixContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

/** `embedded`: rendered as the Overview hub "Monthly Production" tab, whose PageHeader already titles the page. */
export default function FactoryMonthlyProductionMatrix(props: EmbeddablePageProps) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const state = useFactoryMonthlyProductionMatrixState(props);
  const {
    byId,
    canReorder,
    columnRules,
    currentPosition,
    data,
    destinationId,
    draggingId,
    embedded,
    error,
    headerActions,
    isLoading,
    language,
    mhd,
    monthLabel,
    months,
    moveItemId,
    moveMatches,
    moveNextToItem,
    moveOne,
    moveRowNumber,
    moveSearch,
    moveToPosition,
    movingProduct,
    openMoveDialog,
    openWorkerBreakdown,
    orderedProducts,
    overallTotal,
    parsedMoveRow,
    recordChanges,
    refetch,
    reorder,
    rowPositionById,
    rowTotal,
    saving,
    selectedDestination,
    setDestinationId,
    setDraggingId,
    setMoveItemId,
    setMoveRowNumber,
    setMoveSearch,
    showMobileCards,
    t,
    totals,
    validMoveRow,
    visibleProducts,
  } = state;
  const renderFactoryMonthlyProductionMatrixSection = () =>
    error ? (
      <ErrorText className="rounded-lg border p-8 text-center text-destructive">
        {t("monthlyProduction.loadError")}{" "}
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t("monthlyProduction.retry")}
        </Button>
      </ErrorText>
    ) : isLoading || !data ? (
      <div className="rounded-lg border p-10 text-center text-muted-foreground">{t("monthlyProduction.loading")}</div>
    ) : !showMobileCards ? (
      <FactoryMonthlyProductionMatrixSection
        byId={byId}
        canReorder={canReorder}
        draggingId={draggingId}
        mhd={mhd}
        monthLabel={monthLabel}
        months={months}
        moveOne={moveOne}
        openMoveDialog={openMoveDialog}
        openWorkerBreakdown={openWorkerBreakdown}
        overallTotal={overallTotal}
        recordChanges={recordChanges}
        columnRulesActive={columnRules.active}
        reorder={reorder}
        rowPositionById={rowPositionById}
        rowTotal={rowTotal}
        saving={saving}
        setDraggingId={setDraggingId}
        t={t}
        totals={totals}
        visibleProducts={visibleProducts}
      />
    ) : null;
  return (
    <main className="p-3 sm:p-5 space-y-4" data-testid="factory-monthly-production-matrix">
      {embedded ? (
        // Overview hub "Monthly Production" tab: the hub PageHeader titles the page; keep the actions only.
        <div className="flex flex-wrap justify-end gap-2">{headerActions}</div>
      ) : (
        <PageHeader title={t("monthlyProduction.title")} subtitle={t("monthlyProduction.subtitle")}>
          {headerActions}
        </PageHeader>
      )}
      <MonthlyProductionFilters state={state} />
      {!error && !isLoading && data && !saving && (
        <div className="rounded-xl border bg-card p-3">
          {columnRules.controls}
          {columnRules.active && (
            <p className="text-xs text-muted-foreground">{mt("factory-production.clearColumnFiltersTo")}</p>
          )}
        </div>
      )}
      {!error && !isLoading && data && showMobileCards && (
        <FactoryMonthlyProductionMatrixContent
          byId={byId}
          canReorder={canReorder}
          language={language}
          mhd={mhd}
          monthLabel={monthLabel}
          months={months}
          openMoveDialog={openMoveDialog}
          openWorkerBreakdown={openWorkerBreakdown}
          overallTotal={overallTotal}
          rowTotal={rowTotal}
          saving={saving}
          t={t}
          visibleProducts={visibleProducts}
        />
      )}
      {renderFactoryMonthlyProductionMatrixSection()}
      <FactoryMonthlyProductionMatrixDialogSection
        currentPosition={currentPosition}
        destinationId={destinationId}
        mhd={mhd}
        moveItemId={moveItemId}
        moveMatches={moveMatches}
        moveNextToItem={moveNextToItem}
        moveRowNumber={moveRowNumber}
        moveSearch={moveSearch}
        moveToPosition={moveToPosition}
        movingProduct={movingProduct}
        orderedProducts={orderedProducts}
        parsedMoveRow={parsedMoveRow}
        rowPositionById={rowPositionById}
        saving={saving}
        selectedDestination={selectedDestination}
        setDestinationId={setDestinationId}
        setMoveItemId={setMoveItemId}
        setMoveRowNumber={setMoveRowNumber}
        setMoveSearch={setMoveSearch}
        t={t}
        validMoveRow={validMoveRow}
      />
      {saving && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("monthlyProduction.saving")}
        </p>
      )}
    </main>
  );
}
