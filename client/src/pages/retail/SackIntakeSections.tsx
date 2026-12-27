import { CodeLabel } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
import { SackProductionCost } from "./SackProductionCost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import type { SackManagementModel } from "./useSackManagement";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FactorySackIntakeLookup } from "./FactorySackIntakeLookup";
import { ExternalSackReceiptFields } from "./ExternalSackReceiptFields";
import { SackCommercialInvoiceImport } from "./SackCommercialInvoiceImport";
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
function FactoryReservationFields({ model }: { model: SackManagementModel }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const {
    companyId,
    reservations,
    suppliers,
    locations,
    supplierName,
    locationName,
    reservation,
    setReservation,
    availableReservations,
    chosen,
    disabled,
  } = model;
  return (
    <>
      <FactorySackIntakeLookup
        companyId={companyId}
        suppliers={suppliers.data ?? []}
        locations={locations.data ?? []}
        disabled={disabled}
        onReserved={(id) => setReservation(String(id))}
      />
      <label className="block text-sm">
        {t("retail.sackIntakeSections.reservedFactoryBale")}
        <select
          className={fieldClass}
          value={reservation}
          disabled={disabled}
          onChange={(e) => setReservation(e.target.value)}
        >
          <option value="">{t("retail.sackIntakeSections.selectAReservation")}</option>
          {availableReservations?.map((r) => (
            <option key={r.reservationId} value={r.reservationId}>
              {t("retail.usd", { sackReference: r.sackReference, totalCost: r.totalCost })}
            </option>
          ))}
        </select>
      </label>
      {reservations.isError && <p role="alert">{t("retail.sackIntakeSections.couldNotLoadFactoryReservations")}</p>}
      {reservations.isSuccess && !availableReservations?.length && (
        <p className="text-sm text-muted-foreground">
          {t("retail.sackIntakeSections.noFactoryReservationsAreAvailable")}
        </p>
      )}
      {chosen && (
        <p className="text-sm">
          {tNode("retail.sackIntakeSections.supplierReceivingUsd", {
            supplierName: supplierName(chosen.supplierId),
            locationName: locationName(chosen.locationId),
            totalCost: chosen.totalCost,
          })}
        </p>
      )}
    </>
  );
}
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
      {source === "factory" ? (
        <FactoryReservationFields model={model} />
      ) : (
        <ExternalSackReceiptFields
          form={external}
          invoiceMode={invoiceMode}
          disabled={disabled}
          suppliers={suppliers.data ?? []}
          locations={locations.data ?? []}
        />
      )}
      {invoiceMode && !model.access.postReceipt && <p role="alert">{t("retail.intake.invoicePermission")}</p>}
      <Button disabled={!valid || disabled} onClick={() => save.mutate()}>
        <Plus className="me-2 h-4 w-4" />
        {save.isPending
          ? t("retail.saving")
          : invoiceMode
            ? t("retail.importSeparateSacks", { count: String(invoiceBatch.sacks.length) })
            : t("retail.importSackSaveDraft")}
      </Button>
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

  const { setSelected, offset, setOffset, contentsBusy, offloadSack, list, supplierName, locationName } = model;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{t("retail.sackIntakeSections.savedSacks")}</h3>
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
      <div className="flex gap-2">
        <Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>
          {t("retail.sackIntakeSections.previous")}
        </Button>
        <Button
          variant="outline"
          disabled={list.data?.nextOffset == null}
          onClick={() => setOffset(list.data?.nextOffset ?? 0)}
        >
          {t("retail.sackIntakeSections.next")}
        </Button>
      </div>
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
