import type { useOffloadDialogModel } from "./OffloadDialogModel";
type Model = ReturnType<typeof useOffloadDialogModel>;
export function receiptStatus(m: Model) {
  if (!m.linkedTrade) return null;
  const received = m.linkedTrade.received && !m.correcting;
  const invalidAccount = m.receivingOptions.data && m.receivingOptions.data.inventoryAccountStatus !== "ready";
  if (!received && !hasAccountNotice(m)) return null;
  return (
    <div className="space-y-2 rounded border p-3 text-sm">
      {m.receivingOptions.isLoading && <p>Checking destination inventory account…</p>}
      {m.receivingOptions.isError && <p className="text-destructive">Could not verify receiving options.</p>}
      {invalidAccount && <p className="text-destructive">Destination INVENTORY account must be uniquely configured.</p>}
      {received && <p>This linked container is already received. A second receipt is not allowed.</p>}
    </div>
  );
}
export function submissionDisabled(m: Model) {
  return (
    m.offloadMutation.isPending ||
    m.reviewDraft.busy ||
    (m.offline && !m.canQueueOffload) ||
    (!m.locationId && !(m.correcting && m.correctionAction === "reverse")) ||
    (!!m.linkedTrade && !m.canSubmitLinkedReceipt)
  );
}
export function submitLabel(m: Model) {
  return m.offloadMutation.isPending
    ? "Saving..."
    : m.offline
      ? "Queue offload"
      : m.correcting
        ? m.correctionAction === "reverse"
          ? "Reverse Linked Offload"
          : "Save Corrected Offload"
        : "Offload Container";
}

function hasAccountNotice(m: Model) {
  return (
    m.receivingOptions.isLoading ||
    m.receivingOptions.isError ||
    (m.receivingOptions.data && m.receivingOptions.data.inventoryAccountStatus !== "ready")
  );
}
