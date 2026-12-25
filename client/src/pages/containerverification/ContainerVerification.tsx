import { HiddenFileInput } from "@/components/ui/hidden-file-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ExternalLink, FileCheck, List } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { PageHeader } from "@/components/PageHeader";

import { AliasConflictAlert, ComparisonCards } from "./ComparisonCards";
import { LoadedItemsCard } from "./LoadedItemsCard";
import { SummaryCards } from "./SummaryCards";
import type { LoadedItemDraft } from "./types";
import { useContainerVerificationData } from "./useContainerVerificationData";
import { useContainerVerificationComparison } from "./useContainerVerificationComparison";
import { voidAsync } from "@/lib/voidAsync";
import { VerificationProformaOptions, VerificationSupplierOptions } from "./VerificationProformaOptions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog } from "@/i18n/catalog/containerverification";

function useContainerVerificationState() {
  const {
    addItemMutation,
    autoCompare,
    autoCompareTriggered,
    autoPopulateMutation,
    autoSupplierId,
    autoDestinationCompanyId,
    containerData,
    containerId,
    deleteItemMutation,
    fileInputRef,
    generateComparison,
    handleFileImport,
    isDeveloper,
    loadedItems,
    navigate,
    proformas,
    selectedProformaId,
    selectedSupplierData,
    selectedSupplierId,
    setAutoCompareTriggered,
    setSelectedProformaId,
    setSelectedSupplierId,
    setVerificationResult,
    setViewMode,
    suppliers,
    toast,
    updateItemMutation,
    verificationResult,
    viewMode,
  } = useContainerVerificationData();
  const {
    container,
    exportSummaryExcel,
    exportToExcel,
    lessLoaded,
    notRequested,
    openSelectedProforma,
    overloaded,
    priceDiffs,
    requestAutoPopulate,
    selectedSupplier,
    selectedSupplierMissingFromList,
  } = useContainerVerificationComparison({
    autoCompare,
    autoCompareTriggered,
    autoPopulateMutation,
    autoSupplierId,
    autoDestinationCompanyId,
    containerData,
    containerId,
    generateComparison,
    proformas,
    selectedProformaId,
    selectedSupplierData,
    selectedSupplierId,
    setAutoCompareTriggered,
    setSelectedProformaId,
    setSelectedSupplierId,
    suppliers,
    toast,
    verificationResult,
  });
  return {
    addItemMutation,
    autoPopulateMutation,
    container,
    containerId,
    deleteItemMutation,
    exportSummaryExcel,
    exportToExcel,
    fileInputRef,
    generateComparison,
    handleFileImport,
    isDeveloper,
    lessLoaded,
    loadedItems,
    navigate,
    notRequested,
    openSelectedProforma,
    overloaded,
    priceDiffs,
    proformas,
    requestAutoPopulate,
    selectedProformaId,
    selectedSupplier,
    selectedSupplierId,
    selectedSupplierMissingFromList,
    setSelectedProformaId,
    setSelectedSupplierId,
    setVerificationResult,
    setViewMode,
    suppliers,
    updateItemMutation,
    verificationResult,
    viewMode,
  };
}

export default function ContainerVerification() {
  const { t } = useModuleTranslation(containerverificationCatalog);
  const {
    addItemMutation,
    autoPopulateMutation,
    container,
    containerId,
    deleteItemMutation,
    exportSummaryExcel,
    exportToExcel,
    fileInputRef,
    generateComparison,
    handleFileImport,
    isDeveloper,
    lessLoaded,
    loadedItems,
    navigate,
    notRequested,
    openSelectedProforma,
    overloaded,
    priceDiffs,
    proformas,
    requestAutoPopulate,
    selectedProformaId,
    selectedSupplier,
    selectedSupplierId,
    selectedSupplierMissingFromList,
    setSelectedProformaId,
    setSelectedSupplierId,
    setVerificationResult,
    setViewMode,
    suppliers,
    updateItemMutation,
    verificationResult,
    viewMode,
  } = useContainerVerificationState();

  return (
    <div className="flex flex-col h-full overflow-y-auto sm:p-4 lg:p-6">
      <ImportSection fileInputRef={fileInputRef} handleFileImport={handleFileImport} />

      <ContainerVerificationPageHeader container={container} containerId={containerId} navigate={navigate} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <LoadedItemsCard
          items={loadedItems}
          autoPopulatePending={autoPopulateMutation.isPending}
          onAutoPopulate={requestAutoPopulate}
          onImportClick={() => fileInputRef.current?.click()}
          onAdd={(draft: LoadedItemDraft) => addItemMutation.mutateAsync(draft)}
          onUpdate={(id: number, draft: LoadedItemDraft) => updateItemMutation.mutateAsync({ id, data: draft })}
          onDelete={(id: number) => deleteItemMutation.mutate(id)}
        />
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("containerverification.generateComparison")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="text-xs font-medium mb-1 block">{t("containerverification.supplier")}</label>
              <Select
                value={selectedSupplierId}
                onValueChange={(v) => {
                  setSelectedSupplierId(v);
                  setSelectedProformaId("");
                  setVerificationResult(null);
                }}
              >
                <SelectTrigger aria-label={t("containerverification.supplier")} data-testid="select-supplier">
                  <SelectValue placeholder={t("containerverification.selectSupplier")} />
                </SelectTrigger>
                <VerificationSupplierOptions
                  suppliers={suppliers}
                  isMissing={selectedSupplierMissingFromList}
                  selectedId={selectedSupplierId}
                  selected={selectedSupplier}
                />
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">{t("containerverification.proforma")}</label>
              <div className="flex items-center gap-2">
                <Select value={selectedProformaId} onValueChange={setSelectedProformaId} disabled={!selectedSupplierId}>
                  <SelectTrigger
                    aria-label={t("containerverification.proforma")}
                    className="flex-1"
                    data-testid="select-proforma"
                  >
                    <SelectValue
                      placeholder={
                        selectedSupplierId
                          ? t("containerverification.selectProforma")
                          : t("containerverification.selectSupplierFirst")
                      }
                    />
                  </SelectTrigger>
                  <VerificationProformaOptions {...{ proformas }} />
                </Select>
                <Button
                  variant="outline"
                  onClick={openSelectedProforma}
                  disabled={!selectedSupplierId || !selectedProformaId}
                  className="shrink-0"
                  data-testid="button-view-proforma"
                >
                  <ExternalLink className="me-1.5 h-4 w-4" />
                  {t("containerverification.viewProforma")}
                </Button>
              </div>
              {proformas.length > 0 && !proformas.some((p) => p.isStarred) && (
                <p className="text-xs text-muted-foreground mt-1">{t("containerverification.tipStarProforma")}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={voidAsync(() => generateComparison())}
                disabled={!selectedSupplierId || !selectedProformaId || autoPopulateMutation.isPending}
                className="flex-1"
                data-testid="button-generate-comparison"
              >
                <FileCheck className="me-2 h-4 w-4" />
                {t("containerverification.generateComparison")}
              </Button>
              {verificationResult && (
                <>
                  <ExportButton onClick={() => void exportToExcel()} data-testid="button-export-excel" />
                  <ExportExcelSummarySection exportSummaryExcel={exportSummaryExcel} />
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {verificationResult && (
        <>
          {isDeveloper && <AliasConflictAlert conflicts={verificationResult.aliasConflicts ?? []} />}
          <HideSummarySection viewMode={viewMode} setViewMode={setViewMode} />

          <ComparisonCards
            overloaded={overloaded}
            lessLoaded={lessLoaded}
            notRequested={notRequested}
            priceDiffs={priceDiffs}
          />

          {viewMode === "summary" && (
            <SummaryCards
              overloaded={overloaded}
              lessLoaded={lessLoaded}
              notRequested={notRequested}
              priceDiffs={priceDiffs}
            />
          )}
        </>
      )}
    </div>
  );
}

function ExportExcelSummarySection({
  exportSummaryExcel,
}: {
  exportSummaryExcel: ReturnType<typeof useContainerVerificationState>["exportSummaryExcel"];
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <ExportButton
      label={t("containerverification.exportExcelSummary")}
      onClick={() => void exportSummaryExcel()}
      data-testid="button-export-summary-excel"
    />
  );
}

function HideSummarySection({
  viewMode,
  setViewMode,
}: {
  viewMode: ReturnType<typeof useContainerVerificationState>["viewMode"];
  setViewMode: ReturnType<typeof useContainerVerificationState>["setViewMode"];
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <div className="flex items-center gap-2 mb-4">
      <Button
        variant={viewMode === "summary" ? "default" : "outline"}
        size="sm"
        onClick={() => setViewMode(viewMode === "summary" ? "detailed" : "summary")}
        className="toggle-elevate"
        data-testid="button-toggle-summary"
      >
        <List className="me-1.5 h-3.5 w-3.5" />
        {viewMode === "summary" ? t("containerverification.hideSummary") : t("containerverification.showSummary")}
      </Button>
    </div>
  );
}

function ImportSection({
  fileInputRef,
  handleFileImport,
}: {
  fileInputRef: ReturnType<typeof useContainerVerificationState>["fileInputRef"];
  handleFileImport: ReturnType<typeof useContainerVerificationState>["handleFileImport"];
}) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <HiddenFileInput
      ref={fileInputRef}
      aria-label={t("containerverification.import")}
      accept=".xlsx,.csv"
      onChange={handleFileImport}
    />
  );
}

function ContainerVerificationPageHeader({
  container,
  containerId,
  navigate,
}: {
  container: ReturnType<typeof useContainerVerificationState>["container"];
  containerId: ReturnType<typeof useContainerVerificationState>["containerId"];
  navigate: ReturnType<typeof useContainerVerificationState>["navigate"];
}) {
  const { t, tNode } = useModuleTranslation(containerverificationCatalog);
  return (
    <PageHeader
      title={t("containerverification.containerVerification")}
      meta={
        <span>
          {tNode("containerverification.proformaVsLoaded", {
            containerNumber:
              container?.containerNumber || t("containerverification.container", { containerId: String(containerId) }),
          })}
        </span>
      }
      onBack={() => navigate(`/containers/${containerId}`)}
    />
  );
}
