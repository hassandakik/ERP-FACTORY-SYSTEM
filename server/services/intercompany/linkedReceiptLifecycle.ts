/** Planner only. An event may be committed only in the same transaction as all
 * stock and accounting effects. This module does not grant write authority. */
export type LinkedReceiptLifecycleState = "active" | "suspended" | "reversed";
export type LinkedReceiptLifecycleAction = "suspend" | "restore" | "reverse";
type ReceiptVersion = {
  receiptId: number;
  companyId: number;
  version: number;
  state: LinkedReceiptLifecycleState;
};

export function planLinkedReceiptLifecycle(
  current: ReceiptVersion,
  request: {
    receiptId: number;
    companyId: number;
    expectedVersion: number;
    action: LinkedReceiptLifecycleAction;
  },
) {
  if (
    !Number.isSafeInteger(current.version) ||
    current.version < 1 ||
    current.receiptId !== request.receiptId ||
    current.companyId !== request.companyId ||
    current.version !== request.expectedVersion ||
    current.version >= Number.MAX_SAFE_INTEGER
  ) {
    throw new Error(
      "Linked receipt changed; refresh the authorized destination receipt",
    );
  }
  if (
    current.state === "active" &&
    (request.action === "suspend" || request.action === "reverse")
  ) {
    return {
      version: current.version + 1,
      state:
        request.action === "suspend"
          ? ("suspended" as const)
          : ("reversed" as const),
      effect: "compensate-original-receipt" as const,
    };
  }
  if (current.state === "suspended" && request.action === "restore") {
    return {
      version: current.version + 1,
      state: "active" as const,
      effect: "compensate-suspension" as const,
    };
  }
  throw new Error(
    "This action is not valid for the current linked receipt state",
  );
}
