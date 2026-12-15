import { createHmdContainerOffloadBindings } from "./containerOffloadBindings";
import { createHmdContainerTrackingBindings } from "./containerTrackingBindings";
import { createHmdInventoryCoreBindings } from "./inventoryCoreBindings";
import { createHmdInventoryReadBindings } from "./inventoryReadBindings";
import type { InventoryBinding } from "../../../../hmd-system-connector/src/inventory/index.mjs";

export function createHmdInventoryMutationBindings(input: { erpCommit: string }): readonly InventoryBinding<unknown>[] {
  return [
    ...createHmdContainerTrackingBindings(input),
    ...createHmdInventoryReadBindings(input),
    ...createHmdContainerOffloadBindings(input),
    ...createHmdInventoryCoreBindings(input),
  ] as unknown as readonly InventoryBinding<unknown>[];
}
