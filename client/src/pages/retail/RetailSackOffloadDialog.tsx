import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { confirmAction } from "@/components/ConfirmHost";
import { initial, type Preview, type Payload, type Result } from "./retailSackOffloadSelection";
import { useRetailSackOffload, type OffloadProps, type OffloadView } from "./useRetailSackOffload";
import { SackOffloadSelection } from "./RetailSackOffloadQuantities";
import { OffloadHistory } from "./RetailSackOffloadHistory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function RetailSackOffloadDialog(props: OffloadProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const view = useRetailSackOffload(props);
  const { canOffload, active, close, ids, companyId, locations, save, error, result } = view;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {!canOffload ? "Sack movement history" : ids.length === 1 ? "Offload sack" : "Bulk sack offload"}
          </DialogTitle>
          <DialogDescription>
            {canOffload
              ? "Review counted pieces before moving them to the main location."
              : "Review recorded movements for this sack."}
          </DialogDescription>
        </DialogHeader>
        {!active ? (
          <p role="alert">{t("retail.retailSackOffloadDialog.verifyingActiveCompany")}</p>
        ) : (
          <>
            <OffloadReview view={view} />
            {save.isPending && <p role="status">{t("retail.retailSackOffloadDialog.offloadingSelectedSacks")}</p>}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
                <ErrorHelpButton />
              </p>
            )}
            {result && <OffloadResult result={result} view={view} />}
            {ids.length === 1 && (
              <OffloadHistory companyId={companyId} sackId={ids[0]} locations={locations} active={active} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OffloadReview({ view }: { view: OffloadView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { canOffload, preview, data, editable, choices, setChoices, locationName, result, total, ids } = view;
  return (
    <>
      {canOffload &&
        (preview.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {preview.error.message}
            <ErrorHelpButton />
          </p>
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
                  {tNode("retail.retailSackOffloadDialog.piecesSelectedAcrossSack", {
                    total: total.toLocaleString(),
                    count: ids.length,
                  })}
                  {ids.length === 1 ? "" : "s"}
                </p>
              )}
              {!data.offloadAvailable && (
                <p className="text-sm text-muted-foreground">
                  {t("retail.retailSackOffloadDialog.offloadingIsDisabledPendingFullStock")}
                </p>
              )}
              <OffloadSubmit view={view} data={data} />
              <RequestRetry view={view} data={data} />{" "}
            </>
          )
        ))}
    </>
  );
}

function OffloadSubmit({ view, data }: { view: OffloadView; data: Preview }) {
  const { tNode } = useModuleTranslation(retailCatalog);

  const {
    result,
    retryPayload,
    editable,
    busy,
    valid,
    total,
    selectedDestination,
    companyId,
    selections,
    locationName,
    reviewIsCurrent,
    perform,
  } = view;
  return (
    !result &&
    !retryPayload && (
      <Button
        disabled={
          !editable ||
          busy ||
          !valid ||
          !total ||
          !Number.isSafeInteger(total) ||
          !data.offloadAvailable ||
          !data.destinations.some((l) => String(l.id) === selectedDestination)
        }
        onClick={voidAsync(async () => {
          const payload: Payload = {
            companyId,
            idempotencyKey: crypto.randomUUID(),
            toLocationId: Number(selectedDestination),
            sacks: selections,
          };
          if (
            (await confirmAction({
              title: "Offload selected sack stock?",
              description: `Move ${total} pieces to ${locationName(payload.toLocationId)}. All selected sacks must succeed in the same transaction. Supplier balances will not change.`,
              confirmText: "Offload stock",
              tone: "warning",
            })) &&
            (await reviewIsCurrent())
          )
            perform(payload);
        })}
      >
        {tNode("retail.retailSackOffloadDialog.offloadPieces", { total: total.toLocaleString() })}
      </Button>
    )
  );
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
          <Button disabled={busy || !data.offloadAvailable} onClick={() => perform(retryPayload)}>
            {t("retail.retailSackOffloadDialog.retrySameRequest")}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={voidAsync(async () => {
              const refreshed = await preview.refetch();
              if (refreshed.isSuccess) {
                setChoices({});
                setRetryPayload(null);
                setError("");
              } else setError("Could not reload current stock. Retry the original request or refresh again.");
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
        {result.replayed ? "Offload already recorded" : "Offload recorded"} · #{result.operationId}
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
          {s.voucherId ? `Voucher #${s.voucherId}` : "No separate journal"}
        </p>
      ))}
      <Button onClick={close}>{t("retail.retailSackOffloadDialog.done")}</Button>
    </section>
  );
}

function DestinationField({ view, data }: { view: OffloadView; data: Preview }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { editable, selectedDestination, setDestination } = view;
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
        <p role="alert" className="text-sm text-destructive">
          {t("retail.retailSackOffloadDialog.noCommonActiveDestinationSelectSacks")}
          <ErrorHelpButton />
        </p>
      )}
    </>
  );
}
