import { ErrorText } from "@/components/error-help/ErrorText";
import type { ImportContainer } from "./PropertiesIntercompanyPOImportTypes";
import { Download, PackageCheck, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { updatePropertiesContainerDestination } from "./propertiesDestinationSelections";
import { usePropertiesIntercompanyPOImportState } from "./usePropertiesIntercompanyPOImportState";
import { PropertiesIntercompanyPOImportCardSection } from "./PropertiesIntercompanyPOImportCardSection";
import { ExistingPoReviewPanel } from "./ExistingPoReviewPanel";
import { currency, renderDataTable, ImportOutcomeCard } from "./ImportOutcomeCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

/** Totals of one container. */
function ContainerImportTotals({
  container,
  chargeRows,
}: {
  container: ImportContainer;
  chargeRows: [string, number, (boolean | undefined)?][];
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="grid grid-cols-2 gap-4 rounded-md bg-muted p-4 md:grid-cols-3">
      <div>
        <p className="text-sm text-muted-foreground">{t("poimport.itemsTotal")}</p>
        <p className="text-lg font-semibold">{currency(container.itemsTotal)}</p>
      </div>
      {chargeRows
        .filter(([, amount]) => amount > 0)
        .map(([label, amount, negative]) => (
          <div key={label}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className={`text-lg font-semibold ${negative ? "text-destructive-soft-foreground" : ""}`}>
              {negative ? "-" : ""}
              {currency(amount)}
            </p>
          </div>
        ))}
      <div className="col-span-full border-t pt-2">
        <p className="text-sm text-muted-foreground">{t("poimport.grandTotal")}</p>
        <p className="text-xl font-bold">{currency(container.grandTotal)}</p>
      </div>
    </div>
  );
}

export default function PropertiesIntercompanyPOImport() {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const {
    canConfigureTrading,
    changeDefault,
    changeFile,
    companyId,
    copy,
    currentStockReview,
    defaultDestinationId,
    destinations,
    file,
    fileInputVersion,
    importDate,
    importMutation,
    navigate,
    outcome,
    preview,
    previewCompanyId,
    previewMutation,
    readyToPost,
    setDestinations,
    setImportDate,
    setPreview,
    setPreviewCompanyId,
    setSupplierId,
    setup,
    setupError,
    setupLoading,
    stockSignature,
    supplierId,
    verifyStockMutation,
  } = usePropertiesIntercompanyPOImportState();

  return (
    <div className="space-y-4 pb-10" data-testid="properties-po-import">
      <PageHeader title={t("poimport.poImportExcel")}>
        <Button variant="outline" asChild data-testid="button-download-template">
          <a href="/api/po-import/template" download="po-import-template.xlsx">
            <Download className="me-2 h-4 w-4" />
            {t("poimport.downloadTemplate")}
          </a>
        </Button>
      </PageHeader>

      {setupError && (
        <ErrorText role="alert" className="text-destructive">
          {(setupError as Error).message}
        </ErrorText>
      )}
      {setupLoading && <p className="text-sm text-muted-foreground">{copy.parsing}</p>}

      <PropertiesIntercompanyPOImportCardSection
        changeDefault={changeDefault}
        changeFile={changeFile}
        companyId={companyId}
        copy={copy}
        defaultDestinationId={defaultDestinationId}
        file={file}
        fileInputVersion={fileInputVersion}
        importDate={importDate}
        importMutation={importMutation}
        navigate={navigate}
        previewMutation={previewMutation}
        setImportDate={setImportDate}
        setSupplierId={setSupplierId}
        setup={setup}
        supplierId={supplierId}
      />

      {preview && previewCompanyId === companyId && (
        <Card data-testid="intercompany-po-preview">
          <CardHeader>
            <CardTitle>{t("poimport.previewValidation")}</CardTitle>
            <CardDescription>
              {tNode("poimport.reviewTheDataAnd2", { count: preview.containers.length })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview.containers.map((container) => {
              const selected = destinations[container.containerNumber];
              const defaultName =
                setup?.destinations.find((company) => String(company.id) === defaultDestinationId)?.name ?? "";
              const charges = container.charges;
              const chargeRows: Array<[string, number, boolean?]> = charges
                ? [
                    [t("poimport.freight"), Number(charges.freight)],
                    [t("poimport.surcharge"), Number(charges.surcharge)],
                    [t("poimport.fumigation"), Number(charges.fumigation)],
                    [t("poimport.discount"), Number(charges.discount), true],
                    [t("poimport.documentCharges"), Number(charges.documentCharges)],
                  ]
                : [[t("poimport.charges"), Number(container.chargesTotal)]];
              return (
                <div
                  key={container.containerNumber}
                  className="mb-6 space-y-4"
                  data-testid={`po-container-${container.containerNumber}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">
                      {tNode("poimport.container", { containerNumber: container.containerNumber })}
                    </h3>
                    <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:w-auto">
                      <span className="text-muted-foreground">
                        {tNode("poimport.items", { itemsCount: container.itemsCount })}
                      </span>
                      <span className="text-muted-foreground">
                        {tNode("poimport.poS", { posCount: container.posCount })}
                      </span>
                      <select
                        aria-label={t("poimport.destination", { containerNumber: String(container.containerNumber) })}
                        className="flex h-11 w-full rounded-md sm:h-9 sm:w-auto sm:min-w-[200px] border border-input bg-background px-3 text-sm"
                        value={selected?.overridden ? selected.destinationCompanyId : "__default"}
                        disabled={importMutation.isPending}
                        data-testid={`select-destination-${container.containerNumber}`}
                        onChange={(event) =>
                          setDestinations((current) =>
                            updatePropertiesContainerDestination(
                              current,
                              container.containerNumber,
                              event.target.value === "__default" ? null : event.target.value,
                              defaultDestinationId
                            )
                          )
                        }
                      >
                        <option value="__default">{defaultName || t("poimport.selectDestination")}</option>
                        {(setup?.destinations ?? []).map((company) => (
                          <option key={company.id} value={company.id}>
                            {company.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {container.items && container.items.length > 0 && renderDataTable(container)}
                  <ContainerImportTotals container={container} chargeRows={chargeRows} />
                </div>
              );
            })}
            <div className="space-y-3 rounded-md border p-3" data-testid="properties-po-stock-review">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!readyToPost || verifyStockMutation.isPending}
                  onClick={() =>
                    verifyStockMutation.mutate({
                      requestedCompanyId: companyId,
                      signature: stockSignature,
                    })
                  }
                  data-testid="button-verify-destination-stock"
                >
                  <ShieldCheck className="me-2 h-4 w-4" />
                  {verifyStockMutation.isPending ? copy.verifyingStock : copy.verifyStock}
                </Button>
                {currentStockReview && (
                  <div className="text-sm" data-testid="stock-review-counts">
                    {copy.stockCreatedCount}: <strong>{currentStockReview.createdItemCount}</strong> ·{" "}
                    {copy.stockReusedCount}: <strong>{currentStockReview.reusedLineCount}</strong>
                    {!!currentStockReview.createdPropertiesItemCount && (
                      <>
                        {" "}
                        · {copy.stockPropertiesCreatedCount}:{" "}
                        <strong>{currentStockReview.createdPropertiesItemCount}</strong>
                      </>
                    )}
                  </div>
                )}
              </div>
              {currentStockReview && (
                <>
                  <p className="text-xs text-muted-foreground">{copy.stockReviewDetails}</p>
                  <DataTable
                    columns={[
                      { id: "container", header: copy.container, cell: (row) => row.containerNumber },
                      {
                        id: "destination",
                        header: copy.destination,
                        cell: (row) =>
                          setup?.destinations.find((company) => company.id === row.destinationCompanyId)?.name ??
                          row.destinationCompanyId,
                      },
                      { id: "code", header: copy.code, cell: (row) => `${row.code} — ${row.name} (${row.uom})` },
                      {
                        id: "action",
                        header: copy.stockAction,
                        cell: (row) => (row.action === "create" ? copy.stockCreate : copy.stockReuse),
                      },
                    ]}
                    rows={currentStockReview.rows.slice(0, 30)}
                    rowKey={(row) => `${row.containerNumber}:${row.excelRow}`}
                  />
                  {currentStockReview.rows.length > 30 && (
                    <p className="text-xs text-muted-foreground">{copy.stockReviewMore}</p>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={importMutation.isPending}
                onClick={() => {
                  setPreview(null);
                  setDestinations({});
                  setPreviewCompanyId(null);
                }}
              >
                {copy.clear}
              </Button>
              <div className="text-end">
                <p className="text-xs text-muted-foreground">{copy.ready}</p>
                <Button
                  type="button"
                  data-testid="button-import"
                  disabled={!readyToPost}
                  onClick={() => importMutation.mutate(companyId)}
                >
                  <PackageCheck className="me-2 h-4 w-4" />
                  {importMutation.isPending ? copy.confirming : copy.confirm}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {copy.readyExplanation} {copy.rerunBlocked}
            </p>
          </CardContent>
        </Card>
      )}

      {outcome && <ImportOutcomeCard {...{ outcome, copy, setup, navigate }} />}

      {canConfigureTrading && <ExistingPoReviewPanel key={companyId} companyId={companyId} />}
    </div>
  );
}
