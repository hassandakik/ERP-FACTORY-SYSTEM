/**
 * Bale Stock Entry → confirming an entry: the confirmation summary, the exact
 * stock-entry and label-print requests, the printed labels, production
 * position checks that block the save, failures, and quick product creation.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import * as zebra from "@/lib/zebraPrint";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import {
  cartRows,
  LABEL_PRINTS,
  openStockEntry,
  scanProduct,
  STOCK_ENTRY,
  stubPrintWindows,
  today,
} from "./stockEntryFixtures";

const created = {
  bales: [
    {
      id: 701,
      productId: 1,
      referenceNumber: "REF-701",
      articleCode: "HMD-101",
      productName: "LADY DRESS",
      weightKg: "45",
    },
    { id: 702, productId: 1, referenceNumber: "REF-702", articleCode: null, productName: null, weightKg: "" },
  ],
};

async function confirmDialog(page: ReturnType<typeof openStockEntry>) {
  await waitFor(() => expect(screen.getByTestId("button-confirm-stock-entry")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-confirm-stock-entry"));
  return screen.findByRole("dialog", { name: "Confirm Stock Entry" });
}

describe("Bale stock entry submit", () => {
  it("posts the entry, prints both label sheets and clears the cart", async () => {
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) => api.post(STOCK_ENTRY, created).post(LABEL_PRINTS, { priorityAllocations: [] }),
    });
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "HMD-101");
    await choose(page, screen.getByTestId("select-customer-logo"), "Acme Imports");
    const dialog = await confirmDialog(page);
    expect(within(dialog).getByText("2 bale(s) will be entered into stock.", { exact: false })).toBeInTheDocument();
    expect(within(dialog).getByText("Total: 2 bales")).toBeInTheDocument();
    expect(within(dialog).getAllByText("90 kg")).toHaveLength(2);
    expect(within(dialog).queryByText(/Backdated entry/)).not.toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));

    await waitFor(() =>
      expect(page.sent("POST", STOCK_ENTRY)).toEqual([
        {
          erpLocationId: 9,
          items: [{ productId: 1, qty: 2, weightPerBaleKg: 45, finalizedBy: null, productionPositionId: null }],
          entryDate: today(),
          customerId: 51,
          logoId: null,
        },
      ])
    );
    await waitFor(() =>
      expect(page.sent("POST", LABEL_PRINTS)).toEqual([
        {
          bales: [
            { productionBaleId: 701, productId: 1, articleCode: "HMD-101", pieces: 1, approxWeightKg: "45" },
            { productionBaleId: 702, productId: 1, articleCode: "HMD-101", pieces: 1, approxWeightKg: "0" },
          ],
        },
      ])
    );
    expect(
      await screen.findByText("2 bale(s) received into inventory; no automatic loading required.")
    ).toBeInTheDocument();
    await waitFor(() => expect(windows[0].document.write).toHaveBeenCalled());
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("REF-701");
    await waitFor(() => expect(windows[1].document.write).toHaveBeenCalled());
    expect(String(windows[1].document.write.mock.calls[0][0])).toContain("REF-702");
    await waitFor(() => expect(cartRows()).toEqual([]));
  });

  it("reports automatic priority loading in the receipt", async () => {
    stubPrintWindows();
    const page = openStockEntry({
      api: (api) =>
        api
          .post(STOCK_ENTRY, {
            ...created,
            automaticPriorityModeEnabled: true,
            autoPrioritySummary: { allocated: 1, leftInStock: 1 },
            autoPriorityAllocations: [{ baleId: 701, orderId: 88, color: "#ff0000", priority: 1 }],
          })
          .post(LABEL_PRINTS, { priorityAllocations: [] }),
    });
    await scanProduct(page, "HMD-101");
    const dialog = await confirmDialog(page);
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    expect(
      await screen.findByText("2 bale(s) received; 1 automatically loaded, 1 kept unallocated in stock.")
    ).toBeInTheDocument();
  });

  it("prints on the Zebra printer and closes the spare tabs", async () => {
    vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    const print = vi.spyOn(zebra, "printRawZpl").mockResolvedValue();
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) => api.post(STOCK_ENTRY, created).post(LABEL_PRINTS, { priorityAllocations: [] }),
    });
    await scanProduct(page, "HMD-101");
    await page.user.click(within(await confirmDialog(page)).getByTestId("button-dialog-confirm-entry"));
    expect(await screen.findByText("Labels sent to Zebra printer")).toBeInTheDocument();
    expect(print.mock.calls[0][0]).toContain("REF-701");
    expect(windows.map((win) => win.closed)).toEqual([true, true]);
    vi.restoreAllMocks();
  });

  it("prints priority labels in colour through the browser even with a Zebra printer", async () => {
    vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    const print = vi.spyOn(zebra, "printRawZpl").mockResolvedValue();
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) =>
        api.post(STOCK_ENTRY, { ...created, automaticPriorityModeEnabled: true }).post(LABEL_PRINTS, {
          priorityAllocations: [{ baleId: 701, orderId: 88, color: "#ff0000", priority: 1 }],
        }),
    });
    await scanProduct(page, "HMD-101");
    await page.user.click(within(await confirmDialog(page)).getByTestId("button-dialog-confirm-entry"));
    expect(await screen.findByText("Priority labels need a color printer")).toBeInTheDocument();
    await waitFor(() => expect(windows[0].document.write).toHaveBeenCalled());
    expect(print).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("falls back to the browser when the Zebra printer fails", async () => {
    vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    vi.spyOn(zebra, "printRawZpl").mockRejectedValue(new Error("offline"));
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) => api.post(STOCK_ENTRY, created).post(LABEL_PRINTS, respond(500, { message: "audit down" })),
    });
    await scanProduct(page, "HMD-101");
    await page.user.click(within(await confirmDialog(page)).getByTestId("button-dialog-confirm-entry"));
    await waitFor(() => expect(windows[0].document.write).toHaveBeenCalled());
    vi.restoreAllMocks();
  });

  it("prints nothing when priority colours cannot be confirmed", async () => {
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) =>
        api
          .post(STOCK_ENTRY, { ...created, automaticPriorityModeEnabled: true })
          .post(LABEL_PRINTS, respond(500, { message: "audit down" })),
    });
    await scanProduct(page, "HMD-101");
    await page.user.click(within(await confirmDialog(page)).getByTestId("button-dialog-confirm-entry"));
    expect(await screen.findByText("Print Error")).toBeInTheDocument();
    expect(windows.map((win) => win.closed)).toEqual([true, true]);
    expect(windows[0].document.write).not.toHaveBeenCalled();
  });

  it("records a backdated entry with the worker and their only production position", async () => {
    stubPrintWindows();
    const page = openStockEntry({ api: (api) => api.post(STOCK_ENTRY, created).post(LABEL_PRINTS, {}) });
    await scanProduct(page, "HMD-101");
    await choose(page, screen.getByTestId("select-worker-1"), "Ali Presser");
    const positions = await screen.findByTestId("stock-entry-production-positions");
    expect(within(positions).getByText("Auto")).toBeInTheDocument();
    expect(within(positions).getAllByText("Press Line A")).toHaveLength(2);
    const date = screen.getByLabelText("Stock entry date");
    await page.user.clear(date);
    await page.user.type(date, "2026-11-30");
    const dialog = await confirmDialog(page);
    expect(within(dialog).getByText(/Backdated entry/)).toHaveTextContent(
      "Backdated entry — will be recorded on 2026-11-30"
    );
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    await waitFor(() =>
      expect(page.sent("POST", STOCK_ENTRY)).toEqual([
        {
          erpLocationId: 9,
          items: [{ productId: 1, qty: 1, weightPerBaleKg: 45, finalizedBy: 21, productionPositionId: 31 }],
          entryDate: "2026-11-30",
          customerId: null,
          logoId: null,
        },
      ])
    );
  });

  it("requires a production position for a worker in several positions before saving", async () => {
    stubPrintWindows();
    const page = openStockEntry({ api: (api) => api.post(STOCK_ENTRY, created).post(LABEL_PRINTS, {}) });
    await scanProduct(page, "HMD-202");
    await choose(page, screen.getByTestId("select-worker-group"), "All Workers");
    await choose(page, screen.getByTestId("select-worker-2"), "Bea Baler");
    expect(await screen.findByText("2 positions available")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-stock-entry"));
    expect(await screen.findByText("Production Position required")).toBeInTheDocument();
    expect(
      screen.getByText(
        "MEN SHIRT is assigned to a worker who belongs to multiple production positions. Choose the correct position first."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Confirm Stock Entry" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await choose(page, screen.getByTestId("select-production-position-2"), "Press Line B");
    const dialog = await confirmDialog(page);
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    await waitFor(() =>
      expect(page.sent("POST", STOCK_ENTRY)).toEqual([
        expect.objectContaining({
          items: [{ productId: 2, qty: 1, weightPerBaleKg: 25, finalizedBy: 22, productionPositionId: 32 }],
        }),
      ])
    );
  });

  it("marks a worker with no position as bonus-ineligible", async () => {
    const page = openStockEntry({ api: (api) => api.get("/api/factory/production-positions", []) });
    await scanProduct(page, "HMD-101");
    await choose(page, screen.getByTestId("select-worker-1"), "Ali Presser");
    expect(await screen.findByText("No production position — bonus ineligible")).toBeInTheDocument();
    expect(screen.getByText("No bonus attribution")).toBeInTheDocument();
  });

  it("closes the print tabs and keeps the cart when the entry is refused", async () => {
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) => api.post(STOCK_ENTRY, respond(422, { message: "Location is closed" })),
    });
    await scanProduct(page, "HMD-101");
    const dialog = await confirmDialog(page);
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    expect(await screen.findByText("Stock Entry failed — labels not printed")).toBeInTheDocument();
    expect(screen.getAllByText("Location is closed").length).toBeGreaterThan(0);
    expect(windows).toHaveLength(2);
    expect(windows.every((win) => win.close.mock.calls.length === 1)).toBe(true);
    expect(cartRows()).toEqual(["row-cart-1"]);
    expect(page.sent("POST", LABEL_PRINTS)).toEqual([]);
  });

  it("cancels the confirmation without sending anything", async () => {
    const page = openStockEntry();
    await scanProduct(page, "HMD-101");
    const dialog = await confirmDialog(page);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });
});
