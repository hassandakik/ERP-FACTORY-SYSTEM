import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { confirmAction } from "@/components/ConfirmHost";
import { initial, type Preview, type Payload, type Result } from "./retailSackOffloadSelection";
import { useRetailSackOffload, type OffloadProps, type OffloadView } from "./useRetailSackOffload";
import { SackOffloadSelection } from "./RetailSackOffloadQuantities";
import { OffloadHistory } from "./RetailSackOffloadHistory";
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function RetailSackOffloadDialog(props: OffloadProps) {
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
          <p role="alert">Verifying active company…</p>
        ) : (
          <>
            <OffloadReview view={view} />
            {save.isPending && <p role="status">Offloading selected sacks…</p>}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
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
  const { canOffload, preview, data, editable, choices, setChoices, locationName, result, total, ids } = view;
  return (
    <>
      {canOffload &&
        (preview.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {preview.error.message}
          </p>
        ) : preview.isLoading ? (
          <p>Loading receiving pieces…</p>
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
                  {total.toLocaleString()} pieces selected across {ids.length} sack{ids.length === 1 ? "" : "s"}
                </p>
              )}
              {!data.offloadAvailable && (
                <p className="text-sm text-muted-foreground">
                  Offloading is disabled pending full stock-writer and accounting verification.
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
        onClick={async () => {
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
        }}
      >
        Offload {total.toLocaleString()} pieces
      </Button>
    )
  );
}

function RequestRetry({ view, data }: { view: OffloadView; data: Preview }) {
  const { retryPayload, result, save, busy, perform, preview, setChoices, setRetryPayload, setError } = view;
  return (
    retryPayload &&
    !result &&
    !save.isPending && (
      <div className="space-y-2 rounded border p-3">
        <p className="text-sm">
          The previous request did not return a confirmed result. Retry the identical request to avoid duplicate
          movement, or reload the saved stock before making a new selection.
        </p>
        <div className="flex gap-2">
          <Button disabled={busy || !data.offloadAvailable} onClick={() => perform(retryPayload)}>
            Retry same request
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              const refreshed = await preview.refetch();
              if (refreshed.isSuccess) {
                setChoices({});
                setRetryPayload(null);
                setError("");
              } else setError("Could not reload current stock. Retry the original request or refresh again.");
            }}
          >
            Reload and review stock
          </Button>
        </div>
      </div>
    )
  );
}

function OffloadResult({ result, view }: { result: Result; view: OffloadView }) {
  const { close, locationName } = view;
  return (
    <section className="space-y-2 rounded-lg border p-3" role="status">
      <h4 className="font-semibold">
        {result.replayed ? "Offload already recorded" : "Offload recorded"} · #{result.operationId}
      </h4>
      <p>
        {result.movedQuantity.toLocaleString()} pieces · USD {result.movedValue} original cost ·{" "}
        {locationName(result.toLocationId)}
      </p>
      {result.sacks.map((s) => (
        <p className="text-sm" key={s.operationId}>
          {s.sackReference}: {s.movedQuantity} moved, {s.remainingQuantity} receiving remaining ·{" "}
          {s.voucherId ? `Voucher #${s.voucherId}` : "No separate journal"}
        </p>
      ))}
      <Button onClick={close}>Done</Button>
    </section>
  );
}

function DestinationField({ view, data }: { view: OffloadView; data: Preview }) {
  const { editable, selectedDestination, setDestination } = view;
  return (
    <>
      {" "}
      <label className="text-sm">
        Main destination
        <select
          className={fieldClass}
          disabled={!editable}
          value={selectedDestination}
          onChange={(e) => setDestination(e.target.value)}
        >
          <option value="">Select destination</option>
          {data.destinations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      {!data.destinations.length && (
        <p role="alert" className="text-sm text-destructive">
          No common active destination. Select sacks with compatible receiving locations and main destinations.
        </p>
      )}
    </>
  );
}
