import type { SackManagementModel } from "./useSackManagement";
import type { Intake } from "./useSackIntakeQueries";
import { RetailSackProfitabilityLink } from "./RetailSackProfitabilityLink";
import { RetailSackContents } from "./RetailSackContents";
import { RetailSackSubmissionReview } from "./RetailSackSubmissionReview";
import { RetailSackTripCorrection } from "./RetailSackTripCorrection";
import { RetailSackFactoryReconciliation } from "./RetailSackFactoryReconciliation";
import { canUseSackFactory } from "./useSackOperatorAccess";
import { SackReceiptConfirmation, SackDraftDiscard } from "./SackReceiptConfirmation";
import { SackReceiptReversal, SackReceiptHistory } from "./SackReceiptReversal";
function SackReceiptSummary({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { companyId, supplierName, locationName } = model;
  return (
    <>
      <p className="font-medium">
        {record.sackReference} · {record.status}
      </p>
      <p className="text-sm">
        {supplierName(record.supplierId)} · {locationName(record.locationId)} · {record.currency} {record.totalCost}
      </p>
      <p className="text-sm">
        Invoice date: {record.invoiceDate} · Items: {record.contents?.reduce((n, line) => n + line.quantity, 0) ?? 0}
      </p>
      {(["pending", "submitted"].includes(record.status) ||
        (record.status === "reversed" && ["pending", "submitted"].includes(record.reversedFromStatus ?? ""))) && (
        <RetailSackProfitabilityLink companyId={companyId} sackId={record.operationId} />
      )}
      {record.dispatchId && (
        <p className="text-sm">
          Factory dispatch #{record.dispatchId} · Bale #{record.baleId}
        </p>
      )}
      {record.tripCorrectionId && <p>Factory trip correction #{record.tripCorrectionId}</p>}
      <p className="text-sm text-muted-foreground">
        {record.voucherId
          ? `Accounting voucher #${record.voucherId}`
          : "No supplier credit or inventory has been posted."}
      </p>
    </>
  );
}
function LinkedFactoryActions({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { companyId, access, detail, factory, canReverse, disabled } = model;
  if (record.sourceType !== "factory" || ["reversed", "discarded"].includes(record.status)) return null;
  const loading = disabled || detail.isFetching;
  return (
    <>
      {access.reconcile && canUseSackFactory(factory) && (
        <RetailSackFactoryReconciliation
          key={companyId + ":" + record.operationId}
          companyId={companyId}
          sackId={record.operationId}
          version={record.version}
          canApproveInFactory={canUseSackFactory(factory, true)}
          disabled={disabled}
          refreshing={detail.isFetching}
        />
      )}
      {canReverse && record.reversalAvailable && (
        <RetailSackTripCorrection
          key={companyId + ":" + record.operationId}
          companyId={companyId}
          sackId={record.operationId}
          disabled={loading}
        />
      )}
    </>
  );
}
function SackContentActions({ model, record }: { model: SackManagementModel; record: Intake }) {
  const { companyId, access, active, setContentsBusy, detail, disabled, postingBusy } = model;
  return (
    <>
      {(record.status === "draft" || record.status === "pending") && (
        <RetailSackContents
          key={companyId + ":" + record.operationId}
          companyId={companyId}
          record={record}
          disabled={postingBusy || !active}
          refreshing={detail.isFetching}
          onBusyChange={setContentsBusy}
        />
      )}
      {record.status === "pending" && (
        <RetailSackSubmissionReview
          key={companyId + ":" + record.operationId + ":" + record.version}
          companyId={companyId}
          record={record}
          canPost={access.postReceipt}
          disabled={disabled || detail.isFetching}
          onBusyChange={setContentsBusy}
        />
      )}
    </>
  );
}
export function SackReceiptDetails({ model }: { model: SackManagementModel }) {
  const { error, detail } = model;
  return (
    <section className="space-y-2 rounded-lg border p-4">
      <h3 className="font-semibold">Sack details</h3>
      {detail.isLoading ? (
        <p>Loading…</p>
      ) : detail.isError ? (
        <p role="alert">Could not reopen this sack.</p>
      ) : (
        detail.data && (
          <>
            <SackReceiptSummary record={detail.data} model={model} />
            <LinkedFactoryActions record={detail.data} model={model} />
            <SackDraftDiscard record={detail.data} model={model} />
            <SackReceiptConfirmation record={detail.data} model={model} />
            <SackContentActions record={detail.data} model={model} />
            <SackReceiptReversal record={detail.data} model={model} />
            <SackReceiptHistory record={detail.data} model={model} />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
