import { useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/ConfirmHost";
import { initial, type Preview, type Payload, type Result } from "./retailSackOffloadSelection";
import { useRetailSackOffload, type OffloadProps, type OffloadView } from "./useRetailSackOffload";
import { SackOffloadSelection } from "./RetailSackOffloadQuantities";
import { OffloadHistory } from "./RetailSackOffloadHistory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { FormDialog } from "@/components/form-dialog/FormDialog";
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function RetailSackOffloadDialog(props: OffloadProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const view = useRetailSackOffload(props);
  const { canOffload, active, close, ids, companyId, locations, save, error, result, total } = view;
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      form={view.form}
      title={sackDialogTitle(canOffload, ids.length)}
      description={canOffload ? t("retail.reviewCountedPiecesBefore") : t("retail.reviewRecordedMovementsFor")}
      onSubmit={() => confirmOffload(view)}
      submitKey="none"
      // A recorded offload can be closed while the lists refresh.
      pending={save.isPending && !result}
      cancel={{ hidden: true }}
      // Once sent, the request is retried as it was; without a preview there is nothing to send.
      submit={{
        hidden: !active || !offloadable(view),
        disabled: offloadBlocked(view),
        label: tNode("retail.retailSackOffloadDialog.offloadPieces", { total: total.toLocaleString() }),
      }}
      contentClassName="max-w-4xl"
    >
      {!active ? (
        <p role="alert">{t("retail.retailSackOffloadDialog.verifyingActiveCompany")}</p>
      ) : (
        <>
          <OffloadReview view={view} />
          {save.isPending && <p role="status">{t("retail.retailSackOffloadDialog.offloadingSelectedSacks")}</p>}
          {error && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {error}
            </ErrorText>
          )}
          {result && <OffloadResult result={result} view={view} />}
          {ids.length === 1 && (
            <OffloadHistory companyId={companyId} sackId={ids[0]} locations={locations} active={active} />
          )}
        </>
      )}
    </FormDialog>
  );
}

function OffloadReview({ view }: { view: OffloadView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { canOffload, preview, data, editable, choices, setChoices, locationName, result, total, ids } = view;
  return (
    <>
      {canOffload &&
        (preview.isError ? (
          <ErrorText role="alert" className="text-sm text-destructive">
            {preview.error.message}
          </ErrorText>
        ) : preview.isLoading ? (
          <p>{t("retail.retailSackOffloadDialog.loadingReceivingPieces")}</p>
        ) : (
          data && (
            <>
              <DestinationField view={view} data={data} />
              {data.sacks.map((sack) => (
                <SackOffloadSelection
                  key={sack.sackId}
                  sack={sack}
                  choice={choices[sack.sackId] ?? initial()}
                  disabled={!editable}
                  setChoice={(value) => setChoices((p) => ({ ...p, [sack.sackId]: value }))}
                  locationName={locationName}
                />
              ))}
              {!result && (
                <p className="text-sm font-medium">
                  {t("retail.piecesAcrossSacks", { total: total.toLocaleString(), count: ids.length })}
                </p>
              )}
              {!data.offloadAvailable && (
                <p className="text-sm text-muted-foreground">
                  {t("retail.retailSackOffloadDialog.offloadingIsDisabledPendingFullStock")}
                </p>
              )}
              <RequestRetry view={view} data={data} />{" "}
            </>
          )
        ))}
    </>
  );
}

function sackDialogTitle(canOffload: boolean, sackCount: number) {
  if (!canOffload) return retailText("retail.sackMovementHistory");
  return sackCount === 1 ? retailText("retail.offloadSack") : retailText("retail.bulkSackOffload");
}

/** The counted pieces are on screen and nothing has been sent yet. */
function offloadable({ canOffload, preview, data, result, retryPayload }: OffloadView) {
  return canOffload && !preview.isError && !preview.isLoading && Boolean(data) && !result && !retryPayload;
}

function offloadBlocked({ data, editable, busy, valid, total, selectedDestination }: OffloadView) {
  return (
    !editable ||
    busy ||
    !valid ||
    !total ||
    !Number.isSafeInteger(total) ||
    !data?.offloadAvailable ||
    !data.destinations.some((l) => String(l.id) === selectedDestination)
  );
}

/** Asks first, checks that the reviewed stock is still current, then sends. */
async function confirmOffload({
  companyId,
  selectedDestination,
  selections,
  total,
  locationName,
  reviewIsCurrent,
  perform,
}: OffloadView) {
  const payload: Payload = {
    companyId,
    idempotencyKey: crypto.randomUUID(),
    toLocationId: Number(selectedDestination),
    sacks: selections,
  };
  const confirmed = await confirmAction({
    title: retailText("retail.offloadSelectedSackStock"),
    description: retailText("retail.movePiecesToAll", { total, locationName: locationName(payload.toLocationId) }),
    confirmText: retailText("retail.offloadStock"),
    tone: "warning",
  });
  if (confirmed && (await reviewIsCurrent())) perform(payload);
}

function RequestRetry({ view, data }: { view: OffloadView; data: Preview }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { retryPayload, result, save, busy, perform, preview, setChoices, setRetryPayload, setError } = view;
  return (
    retryPayload &&
    !result &&
    !save.isPending && (
      <div className="space-y-2 rounded border p-3">
        <p className="text-sm">{t("retail.retailSackOffloadDialog.thePreviousRequestDidNotReturn")}</p>
        <div className="flex gap-2">
          <Button type="button" disabled={busy || !data.offloadAvailable} onClick={() => perform(retryPayload)}>
            {t("retail.retailSackOffloadDialog.retrySameRequest")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={voidAsync(async () => {
              const refreshed = await preview.refetch();
              if (refreshed.isSuccess) {
                setChoices({});
                setRetryPayload(null);
                setError("");
              } else setError(t("retail.couldNotReloadCurrent"));
            })}
          >
            {t("retail.retailSackOffloadDialog.reloadAndReviewStock")}
          </Button>
        </div>
      </div>
    )
  );
}

function OffloadResult({ result, view }: { result: Result; view: OffloadView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { close, locationName } = view;
  return (
    <section className="space-y-2 rounded-lg border p-3" role="status">
      <h4 className="font-semibold">
        {result.replayed ? t("retail.offloadAlreadyRecorded") : t("retail.offloadRecorded")} · #{result.operationId}
      </h4>
      <p>
        {tNode("retail.retailSackOffloadDialog.piecesUsdOriginalCost", {
          movedQuantity: result.movedQuantity.toLocaleString(),
          movedValue: result.movedValue,
          locationName: locationName(result.toLocationId),
        })}
      </p>
      {result.sacks.map((s) => (
        <p className="text-sm" key={s.operationId}>
          {tNode("retail.retailSackOffloadDialog.movedReceivingRemaining", {
            sackReference: s.sackReference,
            movedQuantity: s.movedQuantity,
            remainingQuantity: s.remainingQuantity,
          })}{" "}
          {s.voucherId ? t("retail.voucher2", { voucherId: s.voucherId }) : t("retail.noSeparateJournal")}
        </p>
      ))}
      <Button type="button" onClick={close}>
        {t("retail.retailSackOffloadDialog.done")}
      </Button>
    </section>
  );
}

function DestinationField({ view, data }: { view: OffloadView; data: Preview }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { editable, selectedDestination, form } = view;
  const [, setDestination] = useFormDialogValue(form, "destination");
  return (
    <>
      {" "}
      <label className="text-sm">
        {t("retail.retailSackOffloadDialog.mainDestination")}
        <select
          className={fieldClass}
          disabled={!editable}
          value={selectedDestination}
          onChange={(e) => setDestination(e.target.value)}
        >
          <option value="">{t("retail.retailSackOffloadDialog.selectDestination")}</option>
          {data.destinations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {!data.destinations.length && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("retail.retailSackOffloadDialog.noCommonActiveDestinationSelectSacks")}
        </ErrorText>
      )}
    </>
  );
}
