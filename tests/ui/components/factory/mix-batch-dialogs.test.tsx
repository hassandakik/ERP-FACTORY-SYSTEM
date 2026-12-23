/** Creating, topping up and editing a mix batch: raw material consumption is posted from exactly these requests. */
import { useState } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateMixBatchDialog } from "@/components/CreateMixBatchDialog";
import { EditMixBatchDialog } from "@/components/EditMixBatchDialog";
import type { EditableMixBatch, EditMixBatchDialogProps } from "@/components/editMixBatchSources";
import { ATLAS, CARRIED, LOCAL, mixBatch, MORNING, RAW_STOCK } from "../../factory/production/rawStockFixtures";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";

const BATCHES = "/api/factory/mix-batches";
const stock = (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) => {
  api.get("/api/factory/raw-stock", RAW_STOCK);
  api.get(BATCHES, [
    MORNING,
    CARRIED,
    mixBatch({ id: 24, batchCode: "MB-DONE", totalWeightKg: "9", status: "COMPLETED" }),
  ]);
};
type Page = ReturnType<typeof renderPage>;
async function addSupplier(page: Page, name: RegExp, weight?: string) {
  await pick(page, "Supplier source", name);
  if (weight !== undefined) await retype(page, screen.getByTestId("input-source-weight"), weight);
  await page.user.click(screen.getByTestId("button-add-source"));
}
async function addBatch(page: Page, name: RegExp, weight?: string) {
  await page.user.click(screen.getByTestId("button-source-type-batch"));
  await page.user.click(screen.getByTestId("select-batch-source"));
  await page.user.click(await screen.findByRole("option", { name }));
  if (weight !== undefined) await retype(page, screen.getByTestId("input-source-weight"), weight);
  await page.user.click(screen.getByTestId("button-add-source"));
}

describe("Create", () => {
  function renderCreate(options: RenderPageOptions = {}) {
    const onOpenChange = vi.fn();
    const onCreated = vi.fn();
    function Host() {
      const [open, setOpen] = useState(true);
      const change = (next: boolean) => {
        onOpenChange(next);
        setOpen(next);
      };
      return <CreateMixBatchDialog open={open} onOpenChange={change} onCreated={onCreated} />;
    }
    const page = renderPage(<Host />, {
      ...options,
      api: (api) => {
        stock(api);
        options.api?.(api);
      },
    });
    return { page, onOpenChange, onCreated };
  }

  it("mixes supplier stock with a batch, posts the exact weights and can be undone", async () => {
    const { page, onOpenChange, onCreated } = renderCreate({
      api: (api) => {
        api.post(BATCHES, { id: 30, batchCode: "MB-30" });
        api.delete(`${BATCHES}/30`, { ok: true });
      },
    });
    expect(screen.getByTestId("button-submit")).toBeDisabled();
    await page.user.click(screen.getByRole("combobox", { name: "Supplier source" }));
    await screen.findByRole("option", { name: /Local Sweep/ });
    // Nothing remains of this supplier, so it cannot be mixed.
    expect(screen.queryByRole("option", { name: /Drained Co/ })).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("option", { name: /Local Sweep/ }));
    expect(screen.getByTestId("input-source-weight")).toHaveValue(LOCAL.remainingKg);
    await page.user.click(screen.getByTestId("button-add-source"));
    await addBatch(page, /Morning blend/, "501");
    expect(await screen.findByText("Only 500 kg available in this batch")).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-source-weight"), "0");
    await page.user.click(screen.getByTestId("button-add-source"));
    expect(await screen.findByText("Please enter a valid weight greater than 0")).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-source-weight"), "100");
    await page.user.click(screen.getByTestId("button-add-source"));
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent("349.5 kg");
    expect(screen.getByTestId("text-total-cost")).toHaveTextContent("139.9");
    await page.user.type(screen.getByTestId("input-batch-name"), "Blend");
    await page.user.type(screen.getByTestId("input-notes"), "Dry");
    fireEvent.change(screen.getByLabelText("Batch Date"), { target: { value: "2026-06-14" } });
    await page.user.click(screen.getByTestId("button-submit"));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onCreated).toHaveBeenCalledWith({ id: 30, batchCode: "MB-30" });
    expect(page.sent("POST", BATCHES)).toEqual([
      {
        name: "Blend",
        notes: "Dry",
        batchDate: "2026-06-14",
        supplierSources: [{ supplierId: 3, weightKg: "249.5" }],
        batchSources: [{ sourceBatchId: 21, weightKg: "100" }],
      },
    ]);
    page.api.delete(`${BATCHES}/30`, respond(409, { message: "Already used" }));
    await page.user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Already used")).toBeInTheDocument();
    expect(page.writes().at(-1)).toMatchObject({ method: "DELETE", path: `${BATCHES}/30` });
  });

  it("keeps the mix when the server refuses, removes a source and sends nothing on cancel", async () => {
    const { page, onOpenChange } = renderCreate({
      api: (api) => api.post(BATCHES, respond(409, { message: "Not enough raw stock" })),
    });
    await addSupplier(page, /Local Sweep/, "10");
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText("Not enough raw stock")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(screen.getByTestId("button-remove-supplier-3"));
    expect(screen.getByTestId("button-submit")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-cancel"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(page.sent("POST", BATCHES)).toHaveLength(1);
  });

  it("tops up an open batch on the chosen date", async () => {
    let refuse = true;
    const { page, onOpenChange } = renderCreate({
      api: (api) =>
        api.post(`${BATCHES}/21/top-up`, () =>
          refuse ? respond(409, { message: "Batch is closed" }) : { ...MORNING }
        ),
    });
    await page.user.click(screen.getByTestId("button-mode-topup"));
    fireEvent.change(screen.getByLabelText("Operation Date"), { target: { value: "2026-06-13" } });
    await addSupplier(page, /Local Sweep/, "10");
    await addBatch(page, /MB-2026-021-CF/, "20");
    expect(screen.getByTestId("button-submit")).toBeDisabled();
    await page.user.click(screen.getByTestId("select-target-batch"));
    expect(screen.queryByRole("option", { name: /MB-DONE/ })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: /Morning blend/ }));
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText("Batch is closed")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByTestId("button-submit"));
    expect(await screen.findByText("30 kg added to MB-2026-021")).toBeInTheDocument();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    const body = {
      txDate: "2026-06-13",
      supplierSources: [{ supplierId: 3, weightKg: "10" }],
      batchSources: [{ sourceBatchId: 23, weightKg: "20" }],
    };
    expect(page.sent("POST", `${BATCHES}/21/top-up`)).toEqual([body, body]);
  });

  it("says when there is nothing to mix, and offers no top-up to a create-only user", async () => {
    const { page } = renderCreate({
      role: "Create Only",
      api: (api) => {
        api.get("/api/factory/raw-stock", []);
        api.get(BATCHES, []);
      },
    });
    expect(screen.queryByTestId("button-mode-topup")).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Supplier source" }));
    expect(await screen.findByText("No supplier stock available")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-source-type-batch"));
    await page.user.click(screen.getByTestId("select-batch-source"));
    expect(await screen.findByRole("option", { name: "No active batches available" })).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
  });
});

describe("Edit", () => {
  const batch: EditableMixBatch = {
    id: 40,
    companyId: 1,
    batchCode: "MB-40",
    name: "Old name",
    batchDate: "2026-06-01",
    status: "ACTIVE",
    usedKg: "80",
    totalWeightKg: "150",
    totalCost: "120",
    costPerKg: "0.8",
    notes: null,
  };
  const source = (id: number, over: object) => ({
    id,
    sourceBatchId: null,
    sourceBatchCode: null,
    supplierId: null,
    supplierName: null,
    containerNumber: null,
    weightKg: "50",
    costPerKg: "0.8",
    totalCost: "40",
    ...over,
  });
  const recorded = [
    source(1, { supplierId: 3, supplierName: "Local Sweep" }),
    source(2, { supplierId: 3, supplierName: "Local Sweep" }),
    source(3, { sourceBatchId: 21, sourceBatchCode: "MB-2026-021" }),
  ];
  const PATCHED = `${BATCHES}/40`;

  function renderEdit(over: Partial<EditMixBatchDialogProps> = {}, options: RenderPageOptions = {}) {
    const onOpenChange = vi.fn();
    const page = renderPage(<EditMixBatchDialog batch={batch} open onOpenChange={onOpenChange} {...over} />, {
      ...options,
      api: (api) => {
        stock(api);
        api.get(`${PATCHED}/sources`, recorded);
        options.api?.(api);
      },
    });
    return { page, onOpenChange };
  }
  const review = {
    changed: true,
    allowed: true,
    reviewHash: "hash-9",
    recordedWeightKg: "150",
    proposedWeightKg: "170",
    recordedTotalCost: "120",
    estimatedTotalCost: "124",
    estimatedCostPerKg: "0.73",
    estimatedDeltaUsd: "4",
    warnings: ["Later production uses this batch"],
    previewOnly: true,
  };

  it("saves the name, date and notes without touching the recorded materials", async () => {
    const { page, onOpenChange } = renderEdit({}, { api: (api) => api.patch(PATCHED, { ok: true }) });
    expect(await screen.findByTestId("input-weight-supplier-3")).toHaveValue("100");
    expect(screen.getByTestId("input-weight-batch-21")).toHaveValue("50");
    await retype(page, screen.getByTestId("input-edit-batch-name"), " New name ");
    await page.user.type(screen.getByTestId("input-edit-batch-notes"), "Checked");
    await page.user.click(screen.getByTestId("button-save-edit"));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(page.sent("PATCH", PATCHED)).toEqual([{ name: "New name", notes: "Checked", batchDate: "2026-06-01" }]);
  });

  it("applies a material change only after the server reviewed exactly that change", async () => {
    let answer: object = respond(409, { message: "Give a longer reason" });
    const { page, onOpenChange } = renderEdit({}, { api: (api) => api.patch(PATCHED, () => answer) });
    fireEvent.change(await screen.findByTestId("input-weight-supplier-3"), { target: { value: "120" } });
    expect(screen.getByTestId("button-save-edit")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-preview-source-edit"));
    expect(await screen.findByText("Give a longer reason")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Reason for changing recorded materials"), "Scale was wrong");
    answer = { ...review, allowed: false, reviewHash: null, estimatedTotalCost: null, estimatedDeltaUsd: null };
    await page.user.click(screen.getByTestId("button-preview-source-edit"));
    expect(await screen.findByText("Correction blocked")).toBeInTheDocument();
    expect(screen.getByText("Later production uses this batch")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-edit")).toBeDisabled();
    answer = review;
    await page.user.click(screen.getByTestId("button-preview-source-edit"));
    expect(await screen.findByText("Safe to apply")).toBeInTheDocument();
    // Any further change needs a new review.
    fireEvent.change(screen.getByLabelText("Batch Date"), { target: { value: "2026-06-02" } });
    expect(screen.queryByText("Safe to apply")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-preview-source-edit"));
    await screen.findByText("Safe to apply");
    await page.user.click(screen.getByRole("button", { name: "Apply Reviewed Changes" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const materials = {
      supplierSources: [{ supplierId: 3, weightKg: "120" }],
      batchSources: [{ sourceBatchId: 21, weightKg: "50" }],
      sourceEditReason: "Scale was wrong",
      batchDate: "2026-06-02",
    };
    expect(page.sent("PATCH", PATCHED).slice(-2)).toEqual([
      { ...materials, sourceEditPreview: true },
      { ...materials, name: "Old name", notes: "", sourceEditReviewHash: "hash-9", confirmSourceEdit: true },
    ]);
  });

  it("adds and removes sources within the available stock, and warns below the used weight", async () => {
    const { page } = renderEdit({}, { api: (api) => api.patch(PATCHED, respond(409, { message: "Bales exist" })) });
    await screen.findByTestId("input-weight-supplier-3");
    await addSupplier(page, new RegExp(ATLAS.supplierName), "99999999");
    expect(await screen.findByText("This edit would make raw-material inventory negative.")).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-source-weight"), "5");
    await page.user.click(screen.getByTestId("button-add-source"));
    expect(screen.getByTestId(`input-weight-supplier-${ATLAS.supplierId}`)).toHaveValue("5");
    await addBatch(page, /MB-2026-021-CF/, "501");
    expect(await screen.findByText("Only 500 kg available in this batch")).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-source-weight"), "0");
    await page.user.click(screen.getByTestId("button-add-source"));
    expect(await screen.findByText("Please enter a valid weight greater than 0")).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-source-weight"), "7");
    await page.user.click(screen.getByTestId("button-add-source"));
    expect(screen.getByTestId("input-weight-batch-23")).toHaveValue("7");
    await page.user.click(screen.getByTestId("button-remove-supplier-3"));
    expect(screen.getByText("Below already-used 80 kg")).toBeInTheDocument();
  });

  it("shows why a save was rejected and keeps the dialog", async () => {
    const { page, onOpenChange } = renderEdit(
      {},
      { api: (api) => api.patch(PATCHED, respond(409, { message: "Period is locked" })) }
    );
    await screen.findByTestId("input-weight-supplier-3");
    await page.user.click(screen.getByTestId("button-save-edit"));
    expect(await screen.findByText("Period is locked")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(screen.getByTestId("button-cancel-edit"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("locks the materials of a completed batch and flags a recorded difference", async () => {
    renderEdit({ batch: { ...batch, status: "COMPLETED", totalCost: "150" } });
    expect(await screen.findByTestId("input-weight-supplier-3")).toBeDisabled();
    expect(screen.getByTestId("mix-batch-completed-source-lock")).toBeInTheDocument();
    expect(screen.getByTestId("text-cost-per-kg-supplier-3")).toHaveTextContent("0.8");
    expect(screen.getByRole("alert")).toHaveTextContent(/Recorded source total differs from the saved batch header/);
  });

  it("says when a supplier has no current rate", async () => {
    renderEdit(
      {},
      { api: (api) => api.get("/api/factory/raw-stock", [{ ...LOCAL, costPerKg: "0", costPerKgUsd: "0" }]) }
    );
    expect(await screen.findByText(/One or more suppliers have no current USD rate/)).toBeInTheDocument();
    expect(screen.getByTestId("text-edit-current-estimate")).toHaveTextContent("Unavailable");
  });

  it("shows only the recorded details to a view-only user, with costs hidden when asked", async () => {
    const { page, onOpenChange } = renderEdit(
      { hideCosts: true, batch: { ...batch, notes: "From May" } },
      { role: "View Only" }
    );
    const row = within(await screen.findByTestId("mix-batch-source-3"));
    expect(row.getByText("MB-2026-021")).toBeInTheDocument();
    expect(screen.getByText("From May")).toBeInTheDocument();
    expect(screen.queryByText("Recorded Total Cost")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-save-edit")).not.toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows recorded costs read-only, an empty batch, and a load failure", async () => {
    const { page } = renderEdit({ readOnly: true });
    expect(await screen.findByTestId("text-recorded-blended-cost")).toHaveTextContent("$0.8");
    page.unmount();
    renderEdit({ readOnly: true }, { api: (api) => api.get(`${PATCHED}/sources`, []) });
    expect(await screen.findByText("No recorded source materials found for this batch.")).toBeInTheDocument();
  });

  it("says when the recorded sources cannot be loaded", async () => {
    renderEdit({ readOnly: true }, { api: (api) => api.get(`${PATCHED}/sources`, respond(500, { message: "x" })) });
    expect(await screen.findByText("Unable to load the recorded sources for this mix batch.")).toBeInTheDocument();
  });
});
