/** Post-offload charge rows, previews and results as the server returns them, and the dialog opener. */
import { fireEvent, screen, within } from "@testing-library/react";
import type { RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { expandAtlas, OFFLOADED, openContainers } from "./containerFixtures";

export const HISTORY = [
  {
    id: 21,
    description: "Port duty",
    amount: "100.00",
    currencyCode: "EUR",
    fxRateToUsd: "1.10000000",
    fxRateConfirmed: true,
    fxRateDate: "2026-11-20",
    ledgerAccountId: 502,
    supplierId: null,
    voucherId: 1,
    daybookEntryId: 2,
    supplierLockedRateBefore: "0.6",
    supplierLockedRateAfter: "0.61",
    supplierRemainingKgAtApply: "4000",
    fullContainerValueDeltaUsd: "110",
    supplierInventoryValueDeltaUsd: "55.5",
    remainingFractionAtApply: "0.5",
    createdAt: "2026-11-20T10:00:00Z",
    updatedAt: "2026-11-20T10:00:00Z",
    deletedAt: null,
    version: 3,
  },
  {
    id: 22,
    description: "Handling",
    amount: "40",
    currencyCode: "USD",
    fxRateToUsd: "1",
    fxRateConfirmed: false,
    fxRateDate: null,
    ledgerAccountId: null,
    supplierId: null,
    voucherId: null,
    daybookEntryId: null,
    supplierLockedRateBefore: null,
    supplierLockedRateAfter: null,
    supplierRemainingKgAtApply: null,
    fullContainerValueDeltaUsd: null,
    supplierInventoryValueDeltaUsd: null,
    remainingFractionAtApply: null,
    createdAt: "2026-11-21T10:00:00Z",
    updatedAt: "2026-11-21T10:00:00Z",
    deletedAt: null,
    version: 1,
  },
];

export const RESULT = {
  message: "1 charge applied",
  oldContainerCostPerKgUsd: 0.25,
  newContainerCostPerKgUsd: 0.28125,
  supplierLockedRateBefore: "0.6",
  supplierLockedRateAfter: "0.61",
  supplierInventoryValueDeltaUsd: "125.5",
  supplierRemainingKg: 4000,
  remainingFraction: "0.5",
  fullContainerValueDeltaUsd: "250",
  rawStockRowsUpdated: 2,
  affectedBalesCount: 7,
  affectedBatches: [
    {
      batchId: 1,
      batchCode: "MIX-9",
      status: "COMPLETED",
      wasCompleted: true,
      weightKgFromContainer: 1500,
      oldCostPerKg: 0.9,
      newCostPerKg: 0.95,
    },
  ],
};

export const PREVIEW = {
  confirmationToken: "tok-1",
  preview: {
    containerNumber: "OOLU-004",
    currentContainerCostPerKgUsd: "0.25",
    projectedContainerCostPerKgUsd: "0.28",
    fullContainerValueDeltaUsd: "250",
    containerRemainingKg: "4000",
    remainingFraction: "0.5",
    supplierLockedRateBefore: null,
    supplierLockedRateProjected: null,
    supplierInventoryValueDeltaUsd: "125",
    historicalReplaySafe: true,
    historicalReplayBlockedReasons: [],
    scope: {
      supplierOwnedSources: 1,
      affectedSourceRows: 1,
      affectedBatches: 1,
      openBatches: 0,
      completedBatches: 0,
      availableBales: 7,
      finalizedBalesExcluded: 0,
    },
  },
};

export const BASE = "/api/factory/containers/4/post-offload-charges";

export async function openCharges(
  extra?: (api: FakeApi) => void
): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = openContainers({
    containers: [OFFLOADED],
    api: (api) => {
      api.get(BASE, [...HISTORY, { ...HISTORY[1], id: 23, description: "Old fee", deletedAt: "2026-11-25T10:00:00Z" }]);
      extra?.(api);
    },
  });
  await expandAtlas(page);
  await page.user.click(screen.getByRole("button", { name: "Add Post-Offload Charges" }));
  const dialog = await screen.findByRole("dialog", { name: "Post-Offload Charges" });
  await within(dialog).findByText("Port duty");
  return { page, dialog };
}

export function setDate(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}
