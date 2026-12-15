import { createHmdContainerOffloadBindings } from "./containerOffloadBindings";
import { createHmdContainerTrackingBindings } from "./containerTrackingBindings";
import { createHmdInventoryCoreBindings } from "./inventoryCoreBindings";
import { createHmdInventoryReadBindings } from "./inventoryReadBindings";

export function createHmdInventoryMutationBindings(input: { erpCommit: string }) {
  return [
    ...createHmdContainerTrackingBindings(input),
    ...createHmdInventoryReadBindings(input),
    ...createHmdContainerOffloadBindings(input),
    ...createHmdInventoryCoreBindings(input),
  ];
}
