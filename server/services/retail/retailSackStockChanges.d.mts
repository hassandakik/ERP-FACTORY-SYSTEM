import type { SackRange } from "./retailSackBatchModel";
import type { SaleRange } from "./retailSackPosAllocation.mjs";
export function applyPhysicalRangeChange(
  batches: readonly SackRange[],
  selection: readonly SaleRange[],
  change:
    | {
        kind: "transfer" | "dispatch" | "receive";
        dispatchId?: number;
        locationId: number;
        accountId: number;
        operationId: number;
      }
    | { kind: "discard" },
): SackRange[];
