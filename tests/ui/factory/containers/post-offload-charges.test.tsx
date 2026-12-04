/**
 * Factory Containers — post-offload charges on an offloaded container: history,
 * the previewed + confirmed create, edit, legacy rebuild and undo requests.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { OFFLOADED, openContainers } from "./containerFixtures";

const HISTORY = [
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

const RESULT = {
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

const PREVIEW = {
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

const BASE = "/api/factory/containers/4/post-offload-charges";

async function openCharges(extra?: (api: FakeApi) => void): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = openContainers({
    containers: [OFFLOADED],
    api: (api) => {
      api.get(BASE, [...HISTORY, { ...HISTORY[1], id: 23, description: "Old fee", deletedAt: "2026-11-25T10:00:00Z" }]);
      extra?.(api);
    },
  });
  await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
  await page.user.click(await screen.findByTestId("row-supplier-group-Atlas Textiles"));
  await page.user.click(screen.getByRole("button", { name: "Add Post-Offload Charges" }));
  const dialog = await screen.findByRole("dialog", { name: "Post-Offload Charges" });
  await within(dialog).findByText("Port duty");
  return { page, dialog };
}

function setDate(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

describe("Post-offload charges", () => {
  it("lists active and undone charges with their USD conversion", async () => {
    const { page, dialog } = await openCharges();
    expect(within(dialog).getByText(/EUR 100\.00 × 1\.100000 = \$110\.0000/)).toHaveTextContent(
      "EUR 100.00 × 1.100000 = $110.0000 · FX ✓ · 2026-11-20"
    );
    expect(within(dialog).getByText("Inventory impact: $55.5000")).toBeInTheDocument();
    expect(within(dialog).getByText("USD 40.00 ·")).toHaveTextContent("USD 40.00 · FX unconfirmed");
    expect(within(dialog).getByText(/USD 40\.00 · Undone/)).toBeInTheDocument();
    expect(within(dialog).getByText("Legacy — rate input required for edit/undo")).toBeInTheDocument();
    expect(within(dialog).getByText("Old fee")).toBeInTheDocument();

    await page.user.click(within(dialog).getByRole("button", { name: /Post-Offload Charge History/ }));
    expect(within(dialog).queryByText("Old fee")).not.toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("previews the impact, asks for confirmation, then saves the charges", async () => {
    const { page, dialog } = await openCharges((api) => {
      api.post(`${BASE}/preview`, PREVIEW);
      api.post(BASE, RESULT);
    });
    expect(within(dialog).getByText('No charges added yet — click "Add Row" to begin.')).toBeInTheDocument();
    setDate(within(dialog).getByTestId("input-post-offload-date"), "2026-12-01");
    await page.user.click(within(dialog).getByRole("button", { name: "Add Row" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Add Row" }));
    await page.user.type(within(dialog).getByTestId("input-poc-description-0"), "Storage");
    await page.user.type(within(dialog).getByTestId("input-poc-amount-0"), "250");
    await page.user.click(within(dialog).getByTestId("button-remove-poc-1"));

    await page.user.click(within(dialog).getByRole("button", { name: "Save Charges" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Review post-offload cost impact" });
    expect(confirm).toHaveTextContent("Container cost/kg: $0.25 → $0.28");
    await page.user.click(within(confirm).getByRole("button", { name: "Confirm" }));

    expect(await within(dialog).findByText("1 charge applied")).toBeInTheDocument();
    const charges = [
      { description: "Storage", amount: "250", currencyCode: "USD", ledgerAccountId: null, supplierId: null },
    ];
    expect(page.sent("POST", `${BASE}/preview`)).toEqual([{ charges, txDate: "2026-12-01" }]);
    expect(page.sent("POST", BASE)).toEqual([
      { charges, txDate: "2026-12-01", impactPreviewVersion: 1, impactPreviewToken: "tok-1" },
    ]);
    expect(within(dialog).getByText("$0.250000")).toBeInTheDocument();
    expect(within(dialog).getByText("$0.281250")).toBeInTheDocument();
    expect(within(dialog).getByText("$0.61000000")).toBeInTheDocument();
    expect(within(dialog).getByText("4,000 kg")).toBeInTheDocument();
    expect(within(dialog).getByText("$125.50")).toBeInTheDocument();
    expect(within(dialog).getByText("Only 50% of this container remains in inventory.")).toBeInTheDocument();
    expect(within(dialog).getByText("MIX-9")).toHaveTextContent("MIX-9Completed");
    expect(within(dialog).getByText("$0.9500")).toBeInTheDocument();
    expect(within(dialog).getByText("1,500 kg")).toBeInTheDocument();

    await page.user.click(within(dialog).getByRole("button", { name: "Add More" }));
    expect(within(dialog).getByRole("button", { name: "Add Row" })).toBeInTheDocument();
  });

  it("sends nothing when the impact review is cancelled, and reports preview errors", async () => {
    let previews = 0;
    const { page, dialog } = await openCharges((api) => {
      api.post(`${BASE}/preview`, () => {
        previews += 1;
        return previews === 1 ? PREVIEW : respond(409, { message: "Container cost is locked" });
      });
    });
    await page.user.click(within(dialog).getByRole("button", { name: "Add Row" }));
    await page.user.type(within(dialog).getByTestId("input-poc-amount-0"), "10");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Charges" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Review post-offload cost impact" });
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(page.api.callsTo("POST", BASE)).toEqual([]);

    await page.user.click(within(dialog).getByRole("button", { name: "Save Charges" }));
    expect(await screen.findByText("Container cost is locked")).toBeInTheDocument();
    expect(page.api.callsTo("POST", BASE)).toEqual([]);
  });

  it("edits a charge with its expected version", async () => {
    const { page, dialog } = await openCharges((api) =>
      api.patch(`${BASE}/:id`, { ...RESULT, message: "Charge updated" })
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Edit charge" })[0]);
    const edit = await screen.findByRole("dialog", { name: "Edit Post-Offload Charge" });
    expect(edit).toHaveTextContent("Container OOLU-004 — editing charge #21");
    expect(within(edit).getByText("Inventory value applied")).toBeInTheDocument();
    const amount = within(edit).getByPlaceholderText("0.00");
    await page.user.clear(amount);
    await page.user.type(amount, "120");
    setDate(within(edit).getByDisplayValue(/^\d{4}-\d{2}-\d{2}$/), "2026-12-02");
    await page.user.click(within(edit).getByRole("button", { name: "Save Edit" }));
    expect(await within(edit).findByText("Charge updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/21`)).toEqual([
      {
        description: "Port duty",
        amount: "120",
        currencyCode: "EUR",
        ledgerAccountId: 502,
        txDate: "2026-12-02",
        expectedVersion: 3,
      },
    ]);
    await page.user.click(within(edit).getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("dialog", { name: "Post-Offload Charges" })).toBeInTheDocument();
  });

  it("rebuilds a legacy charge's supplier rate only", async () => {
    const { page, dialog } = await openCharges((api) =>
      api.patch(`${BASE}/:id/legacy-rebuild`, { ...RESULT, message: "Rate rebuilt" })
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Edit charge" })[1]);
    const edit = await screen.findByRole("dialog", { name: "Edit Post-Offload Charge" });
    expect(within(edit).getByText("Legacy charge — original supplier rate required")).toBeInTheDocument();
    await page.user.type(within(edit).getByPlaceholderText("e.g. 0.607861"), "0.607861");
    await page.user.click(within(edit).getByRole("button", { name: "Rebuild Rate Only" }));
    expect(await within(edit).findByText("Rate rebuilt")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/22/legacy-rebuild`)).toEqual([
      { legacyBaselineRate: 0.607861, expectedVersion: 1 },
    ]);
  });

  it("undoes a legacy charge only after its baseline rate is given", async () => {
    const { page, dialog } = await openCharges((api) =>
      api.delete(`${BASE}/:id`, { ...RESULT, message: "Charge reversed" })
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Undo charge" })[1]);
    const undo = await screen.findByRole("dialog", { name: "Undo Post-Offload Charge" });
    const confirm = within(undo).getByRole("button", { name: "Confirm Undo" });
    expect(confirm).toBeDisabled();
    await page.user.type(within(undo).getByPlaceholderText("e.g. 0.607861"), "0.5");
    setDate(within(undo).getByDisplayValue(/^\d{4}-\d{2}-\d{2}$/), "2026-12-03");
    await page.user.click(confirm);
    const done = await screen.findByRole("dialog", { name: "Charge Undone" });
    expect(within(done).getByText("Charge reversed")).toBeInTheDocument();
    expect(page.sent("DELETE", `${BASE}/22`)).toEqual([
      { undoDate: "2026-12-03", expectedVersion: 1, legacyBaselineRate: 0.5 },
    ]);
    await page.user.click(within(done).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("tells the user when a charge was already undone", async () => {
    const { page, dialog } = await openCharges((api) => api.delete(`${BASE}/:id`, { alreadyUndone: true }));
    await page.user.click(within(dialog).getAllByRole("button", { name: "Undo charge" })[0]);
    const undo = await screen.findByRole("dialog", { name: "Undo Post-Offload Charge" });
    expect(undo).toHaveTextContent("EUR 100.00 × 1.100000");
    await page.user.click(within(undo).getByRole("button", { name: "Confirm Undo" }));
    expect(await screen.findByText("This charge was already reversed.")).toBeInTheDocument();
    expect(page.sent("DELETE", `${BASE}/21`)).toEqual([
      { undoDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), expectedVersion: 3 },
    ]);
  });
});
