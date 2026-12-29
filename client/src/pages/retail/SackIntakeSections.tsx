import { PaginationBar } from "@/components/PaginationBar";
import { CodeLabel } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
import { SackProductionCost } from "./SackProductionCost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import type { SackManagementModel } from "./useSackManagement";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { ExternalSackReceiptFields } from "./ExternalSackReceiptFields";
import { SackCommercialInvoiceImport } from "./SackCommercialInvoiceImport";
export function SackDraftSection({ model }: { model: SackManagementModel }) {
  const { t } = useModuleTranslation(retailCatalog);

  const {
    error,
    suppliers,
    locations,
    source,
    setSource,
    external,
    save,
    valid,
    disabled,
    invoiceBatch,
    importNotice,
  } = model;
  const invoiceMode = source === "external" && invoiceBatch !== null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{t("retail.sackIntakeSections.importSack")}</h3>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={source === "factory" ? "default" : "outline"}
          disabled={disabled}
          onClick={() => setSource("factory")}
        >
          {t("retail.sackIntakeSections.factoryDispatch")}
        </Button>
        <Button
          variant={source === "external" ? "default" : "outline"}
          disabled={disabled}
          onClick={() => setSource("external")}
        >
          {t("retail.sackIntakeSections.externalSupplier")}
        </Button>
      </div>
      <SackCommercialInvoiceImport model={model} />
      {source === "external" && (
        <>
          <ExternalSackReceiptFields
            form={external}
            invoiceMode={invoiceMode}
            disabled={disabled}
            suppliers={suppliers.data ?? []}
            locations={locations.data ?? []}
          />
          {invoiceMode && !model.access.postReceipt && <p role="alert">{t("retail.intake.invoicePermission")}</p>}
          <Button disabled={!valid || disabled} onClick={() => save.mutate()}>
            <Plus className="me-2 h-4 w-4" />
            {save.isPending
              ? t("retail.saving")
              : invoiceMode
                ? t("retail.importSeparateSacks", { count: String(invoiceBatch.sacks.length) })
                : t("retail.importSackSaveDraft")}
          </Button>
        </>
      )}
      {importNotice && (
        <p role="status" className="text-sm">
          {importNotice}
        </p>
      )}
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </section>
  );
}
export function SavedSacksSection({ model }: { model: SackManagementModel }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { setSelected, page, setPage, contentsBusy, offloadSack, list, supplierName, locationName } = model;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <SavedSackHeader model={model} />
      <p className="text-xs text-muted-foreground">{t("retail.intake.catalogueCostNote")}</p>
      {list.isLoading ? (
        <p>{t("retail.sackIntakeSections.loading")}</p>
      ) : list.isError ? (
        <p role="alert">
          {t("retail.sackIntakeSections.couldNotLoadSacks")}{" "}
          <Button variant="outline" onClick={() => void list.refetch()}>
            {t("retail.sackIntakeSections.retry")}
          </Button>
        </p>
      ) : (
        <DataTable
          columns={[
            {
              id: "reference",
              header: t("retail.reference"),
              cell: (row) => (
                <Button
                  variant="ghost"
                  className="h-auto p-0 underline"
                  disabled={contentsBusy || offloadSack !== null}
                  onClick={() => setSelected(row.operationId)}
                >
                  {row.sackReference}
                </Button>
              ),
            },
            { id: "name", header: t("retail.sackName"), cell: (row) => row.baleType || row.articleCode || "—" },
            {
              id: "status",
              header: t("retail.status"),
              className: "capitalize",
              cell: (row) => <CodeLabel code={row.status} />,
            },
            { id: "supplier", header: t("retail.supplier2"), cell: (row) => supplierName(row.supplierId) },
            { id: "location", header: t("retail.location"), cell: (row) => locationName(row.locationId) },
            {
              id: "productionCost",
              header: t("retail.factoryCostCharges"),
              cell: (row) => renderSavedSackProductionCost(model, row),
            },
            { id: "cost", header: t("retail.bookedCost"), cell: (row) => `${row.currency} ${row.totalCost}` },
            { id: "voucher", header: t("retail.voucher"), cell: (row) => row.voucherId ?? t("retail.notPosted") },
          ]}
          rows={list.data?.rows ?? []}
          rowKey={(row) => row.operationId}
          emptyMessage={t("retail.noSackIntakesYet")}
        />
      )}
      <PaginationBar
        page={page}
        loadedCount={list.data?.rows.length ?? 0}
        hasMore={list.data?.nextOffset != null}
        onPageChange={setPage}
        loadMore={list.loadMore}
      />
    </section>
  );
}

function renderSavedSackProductionCost(
  model: SackManagementModel,
  row: NonNullable<SackManagementModel["list"]["data"]>["rows"][number]
) {
  return (
    <SackProductionCost
      model={model}
      reference={row.invoiceReference}
      date={row.invoiceDate}
      article={row.articleCode}
      barcode={row.sackReference}
      totalCents={row.invoiceBatchTotalCents}
      index={row.invoiceBatchIndex}
      quantity={row.invoiceBatchSize}
    />
  );
}

function SavedSackHeader({ model }: { model: SackManagementModel }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{t("retail.sackIntakeSections.savedSacks")}</h3>
      <select
        aria-label={t("retail.status")}
        className="rounded-md border bg-background px-2 py-1 text-sm"
        disabled={model.disabled}
        value={model.status}
        onChange={(event) => {
          model.setStatus(event.target.value);
          model.setPage(1);
          model.setSelected(null);
        }}
      >
        {["pending", "draft", "awaiting_receipt", "submitted"].map((status) => (
          <option key={status} value={status}>
            <CodeLabel code={status} />
          </option>
        ))}
      </select>
    </div>
  );
}
