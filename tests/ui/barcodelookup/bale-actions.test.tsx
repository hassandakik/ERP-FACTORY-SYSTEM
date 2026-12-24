/** Admin corrections of one bale: move, recover, restore, delete, relabel, weight and scan mark. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fill } from "../pageControls";
import { respond } from "../pageHarness";
import { LOOKUP, REF, bale, label, lookup, openBale } from "./baleLookupPage";

const ACTIONS = "/api/factory/bales/lookup/stock-actions";
const RESTORE = "/api/factory/bales/71/restore-to-stock";
const stores = [
  { id: 3, name: "Main store" },
  { id: 4, name: "Annex" },
];

describe("moving and recovering", () => {
  it("moves a bale to another location, retrying a refusal as the same request", async () => {
    let calls = 0;
    const page = await openBale(lookup(), {
      api: (api) => {
        api.get(`${ACTIONS}/options`, stores);
        api.post(ACTIONS, () =>
          calls++ === 0 ? respond(409, { message: "Bale is being counted" }) : { reference: REF }
        );
      },
    });
    await page.user.click(screen.getByTestId("button-move-stock-bale"));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("option", { name: "Annex" });
    expect(dialog.queryByRole("option", { name: "Main store" })).toBeNull();
    expect(dialog.getByRole("button", { name: "Confirm Move" })).toBeDisabled();
    await page.user.selectOptions(dialog.getByLabelText("Destination location"), "Annex");
    fireEvent.change(dialog.getByLabelText("Notes (optional)"), { target: { value: " full " } });
    await page.user.click(dialog.getByRole("button", { name: "Confirm Move" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Bale is being counted");
    await page.user.click(dialog.getByRole("button", { name: "Confirm Move" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [first, second] = page.sent("POST", ACTIONS);
    expect(first).toMatchObject({
      expectedCompanyId: 1,
      baleId: 71,
      expectedStatus: "IN_STOCK",
      sourceLocationId: 3,
      destinationLocationId: 4,
      notes: "full",
    });
    expect(second).toEqual(first);
    await waitFor(() => expect(page.api.callsTo("GET", LOOKUP)).toHaveLength(2));
  });

  it("recovers a lost bale at its last location", async () => {
    let fail = true;
    const page = await openBale(lookup({ baleInfo: bale({ status: "LOST" }) }), {
      api: (api) => {
        api.get(`${ACTIONS}/options`, () => (fail ? respond(400, { message: "No" }) : stores));
        api.post(ACTIONS, { reference: REF });
      },
    });
    expect(screen.getByText(/still included in Net Position/)).toBeInTheDocument();
    expect(screen.getByTestId("button-delete-bale-everywhere")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-recover-lost-bale"));
    fail = false;
    await page.user.click(await screen.findByRole("button", { name: "Retry loading locations" }));
    await screen.findByRole("option", { name: "Main store (same location)" });
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Return to Stock" }));
    await waitFor(() =>
      expect(page.sent("POST", ACTIONS)[0]).toMatchObject({ expectedStatus: "LOST", destinationLocationId: 3 })
    );
  });
});

describe("deleted bales", () => {
  it("restores a deleted bale to stock", async () => {
    const page = await openBale(
      lookup({
        baleInfo: bale({ status: "DELETED", deletedAt: "2026-08-12T10:00:00.000Z" }),
        auditHistory: [
          { id: 1, action: "delete", username: "omar", changes: null, createdAt: "2026-08-12T10:00:00.000Z" },
          {
            id: 2,
            action: "update",
            username: "lina",
            changes: { grade: { old: "B", new: "A" } },
            createdAt: "2026-08-11T10:00:00.000Z",
          },
        ],
      }),
      { api: (api) => api.post(RESTORE, { outcome: "restored" }) }
    );
    expect(screen.getByText("by omar")).toBeInTheDocument();
    expect(screen.getByText("Changed: grade")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-restore-deleted"));
    await page.user.click(await screen.findByTestId("button-confirm-restore-deleted-bale"));
    expect(await screen.findByText(/original ERP stock quantity restored/)).toBeInTheDocument();
    expect(page.sent("POST", RESTORE)).toEqual([
      expect.objectContaining({ reason: "Deleted bale restoration to stock confirmed by the operator" }),
    ]);
  });

  it("recovers only the record of an archived bale, with a reason", async () => {
    const page = await openBale(lookup({ baleInfo: bale({ status: "DELETED", archivedRecord: true }) }), {
      api: (api) => api.post(RESTORE, { outcome: "recovered" }),
    });
    await page.user.click(screen.getByTestId("button-restore-deleted"));
    const confirm = await screen.findByTestId("button-confirm-restore-deleted-bale");
    expect(confirm).toBeDisabled();
    fill("input-restore-bale-reason", " found in archive ");
    await page.user.click(confirm);
    expect(await screen.findByText("Deleted Record Recovered")).toBeInTheDocument();
    expect(page.sent("POST", RESTORE)).toEqual([
      expect.objectContaining({ recoverRecordOnly: true, reason: "found in archive" }),
    ]);
  });

  it("rebuilds a missing record from verified evidence only", async () => {
    const page = await openBale(lookup({ baleInfo: null, locationInfo: null, legacyMissingRecord: true }), {
      api: (api) => {
        api.get("/api/locations", [...stores, { id: 5, name: "Closed", active: false }]);
        api.post(RESTORE, respond(409, { message: "Evidence does not match" }));
      },
    });
    await page.user.click(screen.getByTestId("button-restore-deleted"));
    const dialog = within(await screen.findByTestId("dialog-restore-deleted-bale"));
    await dialog.findByRole("option", { name: "Annex" });
    expect(dialog.queryByRole("option", { name: "Closed" })).toBeNull();
    expect(dialog.getByLabelText("Verified weight (kg)")).toHaveValue("45.000");
    await page.user.selectOptions(dialog.getByLabelText("Original stock location"), "Annex");
    fireEvent.change(dialog.getByLabelText(/Original total bale cost/), { target: { value: "61.25" } });
    fireEvent.change(dialog.getByLabelText("Original stock entry date"), { target: { value: "2026-01-02" } });
    fill("input-restore-bale-reason", "label found");
    expect(dialog.getByTestId("button-confirm-restore-deleted-bale")).toBeDisabled();
    await page.user.click(dialog.getByRole("checkbox"));
    await page.user.click(dialog.getByTestId("button-confirm-restore-deleted-bale"));
    expect(await screen.findByText("Evidence does not match")).toBeInTheDocument();
    expect(page.sent("POST", RESTORE)).toEqual([
      expect.objectContaining({
        reason: "label found",
        recoverRecordOnly: true,
        legacyReconstruction: {
          locationId: 4,
          weightKg: "45.000",
          totalCost: "61.25",
          stockEntryDate: "2026-01-02",
          confirmedExistingStock: true,
        },
      }),
    ]);
  });
});

describe("correcting a bale", () => {
  it("deletes a bale that never had a label", async () => {
    const page = await openBale(lookup({ labelPrint: null }), {
      api: (api) => api.delete(`${LOOKUP}/delete-everywhere`, { success: true }),
    });
    await page.user.click(screen.getByTestId("button-delete-bale-everywhere"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-bale"));
    expect(await screen.findByText("Bale has been deleted from all linked records.")).toBeInTheDocument();
    expect(page.sent("DELETE", `${LOOKUP}/delete-everywhere`)).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Bale Reference Details" })).toBeNull();
  });

  it("keeps the bale when deletion is refused", async () => {
    const page = await openBale(lookup(), {
      api: (api) => api.delete(`${LOOKUP}/delete-everywhere`, respond(409, { message: "Bale is on an invoice" })),
    });
    await page.user.click(screen.getByTestId("button-delete-bale-everywhere"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-bale"));
    expect(await screen.findByText("Bale is on an invoice")).toBeInTheDocument();
  });

  it("links the bale to another product", async () => {
    const page = await openBale(lookup(), {
      api: (api) => {
        api.get("/api/factory/bale-products", [
          { id: 7, name: "Shirts", code: "SH", articleCode: "SH-1" },
          { id: 8, name: "Trousers", code: "TR", articleCode: "TR-1" },
        ]);
        api.patch(`${LOOKUP}/change-product`, respond(400, { message: "Product is inactive" }));
      },
    });
    await page.user.click(screen.getByTestId("button-change-product"));
    await screen.findByTestId("item-product-7");
    fill("input-change-product-search", "nope");
    expect(screen.getByText("No products found")).toBeInTheDocument();
    fill("input-change-product-search", "trou");
    await page.user.click(screen.getByTestId("item-product-8"));
    await page.user.click(screen.getByTestId("button-confirm-change-product"));
    expect(await screen.findByText("Product is inactive")).toBeInTheDocument();
    page.api.patch(`${LOOKUP}/change-product`, {});
    await page.user.click(screen.getByTestId("button-confirm-change-product"));
    expect(await screen.findByText("Bale product changed successfully.")).toBeInTheDocument();
    expect(page.sent("PATCH", `${LOOKUP}/change-product`).at(-1)).toEqual(expect.objectContaining({ newProductId: 8 }));
  });

  it("corrects the weight and marks the label scanned", async () => {
    const page = await openBale(lookup(), {
      api: (api) => {
        api.patch("/api/factory/bales/71/weight", {});
        api.post(`${LOOKUP}/scan`, { scannedAt: "2026-08-13T10:00:00.000Z", scannedByUserId: 9 });
      },
    });
    await page.user.click(screen.getByTestId("button-mark-scanned"));
    expect(await screen.findByText("Label marked as scanned")).toBeInTheDocument();
    expect(screen.queryByTestId("button-mark-scanned")).toBeNull();
    await page.user.click(screen.getByTitle("Correct weight"));
    const dialog = within(await screen.findByRole("dialog"));
    fill("input-new-weight", "46.2");
    await waitFor(() => expect(dialog.getByTestId("button-confirm-weight")).toBeEnabled());
    await page.user.click(dialog.getByTestId("button-confirm-weight"));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/bales/71/weight")).toEqual([
        expect.objectContaining({ weightKg: "46.200" }),
      ])
    );
    await waitFor(() => expect(page.api.callsTo("GET", LOOKUP)).toHaveLength(2));
    await page.user.click(await screen.findByTitle("Correct weight"));
    expect(await screen.findByTestId("input-new-weight")).toHaveValue("");
  });

  it("offers no corrections to a viewer", async () => {
    await openBale(lookup(), { role: "View Only" });
    expect(screen.queryByTestId("button-delete-bale-everywhere")).toBeNull();
    expect(screen.queryByTestId("button-mark-scanned")).toBeNull();
    expect(screen.queryByTitle("Correct weight")).toBeNull();
  });
});

describe("where a bale came from", () => {
  it("shows its container, mix batch, pressing batch and outbound loading", async () => {
    await openBale(
      lookup({
        labelPrint: label,
        containers_used: [
          {
            id: 2,
            containerNumber: "MSKU1",
            origin: "UK",
            arrivalDate: "2026-07-01",
            status: "OFFLOADED",
            supplierName: "Atlas",
            weightKgUsed: "45",
            currencyCode: "EUR",
            ratePerKg: "1.5",
          },
        ],
        mixBatch: {
          id: 6,
          batchCode: "MB-6",
          batchNumber: "6",
          name: "Summer",
          batchDate: "2026-08-01",
          totalWeightKg: "900",
          costPerKg: "1.25",
          status: "CLOSED",
          operatorUser: "omar",
        },
        pressingBatch: {
          id: 8,
          status: "FINALIZED",
          expectedCount: 20,
          finalizedAt: "2026-08-02T10:00:00.000Z",
          notes: "night shift",
        },
        loadedOnOrder: {
          orderId: 5,
          status: "FINALIZED",
          orderDate: "2026-08-12",
          containerNumber: "TGHU9",
          customerName: "Blue Market",
          invoiceNumber: "INV-5",
          shippingCompany: "MSC",
          containerNotes: "sealed",
          destination: "Lusaka",
          bookingInfo: "BK-1",
          canViewBookingInfo: true,
          loadingStartedAt: "2026-08-12T10:00:00.000Z",
          loadingFinalizedAt: "2026-08-13T10:00:00.000Z",
          totalQtyBales: 400,
          baleWeight: "45.5",
          scannedBy: "lina",
        },
      })
    );
    expect(screen.getByTestId("text-container-number-2")).toHaveTextContent("MSKU1");
    expect(screen.getByText("EUR 1.5")).toBeInTheDocument();
    expect(screen.getByText("MB-6")).toBeInTheDocument();
    expect(screen.getByText("night shift")).toBeInTheDocument();
    expect(screen.getByTestId("text-loaded-container")).toHaveTextContent("TGHU9");
    expect(screen.getByText("BK-1")).toBeInTheDocument();
  });
});
