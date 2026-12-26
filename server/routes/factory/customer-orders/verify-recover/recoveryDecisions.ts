import type { ProformaArticleCapacityDecision } from "../../../../services/factory/customer-orders/proformaCapacityEnforcement";
import type { ProformaCapacitySnapshot } from "../../../../services/factory/customer-orders/proforma-capacity/proformaCapacityHelpers";
import { customerOrders } from "@shared/schema";
import { evaluateProformaArticleCapacity } from "../../../../services/factory/customer-orders/proformaCapacityEnforcement";
import { RECOVERABLE_STATUSES } from "../../../../services/factory/customer-orders/verify-recover/recoverBalesAtomicActiveBaleLinkExists";

export class RecoverBalesError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400
  ) {
    super(message);
    this.name = "RecoverBalesError";
  }
}

export function assertOrderUnchanged(
  before: typeof customerOrders.$inferSelect,
  locked: typeof customerOrders.$inferSelect | undefined
) {
  if (!locked) throw new RecoverBalesError("Order not found", 404);
  if (locked.proformaIdUsed !== before.proformaIdUsed || locked.status !== before.status) {
    throw new RecoverBalesError("Order changed while recovery was starting. Please retry.");
  }
  if (!RECOVERABLE_STATUSES.includes(locked.status)) {
    throw new RecoverBalesError(
      "Recovery is only available for LOADING, PENDING_VERIFICATION, VERIFIED, or FINALIZED orders"
    );
  }
  return locked;
}

export function recordRejectedBale(notFound: string[], decision: ProformaArticleCapacityDecision, refClean: string) {
  notFound.push(
    decision.reason === "not_in_proforma"
      ? `${refClean} (article not on linked proforma)`
      : `${refClean} (proforma quantity exceeded)`
  );
}

export function evaluatePendingQuantity(
  pendingByArticle: Map<string, number>,
  normalized: string,
  capacity: ProformaCapacitySnapshot,
  effectiveArticleCode: string
) {
  const proposed = (pendingByArticle.get(normalized) || 0) + 1;
  const decision = evaluateProformaArticleCapacity(capacity, effectiveArticleCode, proposed);
  return { proposed, decision };
}

export function rejectExistingBales(existingCount: number) {
  if (existingCount > 0) {
    throw new RecoverBalesError(
      `Order already has ${existingCount} bale(s) linked. Recovery is only for orders with 0 linked bales.`
    );
  }
}
