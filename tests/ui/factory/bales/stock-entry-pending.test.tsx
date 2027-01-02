import { screen, waitFor, within } from "@testing-library/react";
import { choose } from "../invoices/factoryTestKit";
import {
  openStockEntry,
  scanProduct,
  STOCK_ENTRY,
  LABEL_PRINTS,
  stubPrintWindows,
  cartRows,
} from "./stockEntryFixtures";

const PENDING_ENTRY = STOCK_ENTRY + "/pending";
const fin = {
  referenceNumber: "FIN000001",
  details: { weightKg: "45", workerName: "Ali Presser", productName: "MEN JEANS" },
};
const ref = {
  id: 701,
  productId: 2,
  referenceNumber: "REF000701",
  articleCode: "HMD-202",
  productName: "MEN SHIRT",
  weightKg: "25",
};

describe("Stock Entry row-level pending status", () => {
  it("saves only FIN for a pending row through the existing Confirm button", async () => {
    const { windows } = stubPrintWindows();
    const page = openStockEntry({ api: (api) => api.post(PENDING_ENTRY, { pending: true, bales: [fin] }) });
    await scanProduct(page, "HMD-101");
    expect(screen.getByTestId("select-pending-1")).toHaveTextContent("Not Pending");
    await choose(page, screen.getByTestId("select-worker-1"), "Ali Presser");
    await choose(page, screen.getByTestId("select-pending-1"), "Pending");
    expect(screen.getByTestId("select-worker-1")).toHaveTextContent("Ali Presser");
    await choose(page, screen.getByTestId("select-pending-1"), "Not Pending");
    expect(screen.getByTestId("select-worker-1")).toHaveTextContent("Ali Presser");
    await choose(page, screen.getByTestId("select-pending-1"), "Pending");
    await page.user.click(screen.getByTestId("button-confirm-stock-entry"));
    const dialog = await screen.findByRole("dialog", { name: "Confirm Stock Entry" });
    expect(within(dialog).getByText(/1 pending bale\(s\) will print FIN only/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    await waitFor(() =>
      expect(page.sent("POST", PENDING_ENTRY)).toEqual([
        expect.objectContaining({
          pending: true,
          pendingRequestId: expect.any(String),
          items: [
            expect.objectContaining({ productId: 1, qty: 1, pending: true, finalizedBy: 21, productionPositionId: 31 }),
          ],
        }),
      ])
    );
    expect(page.sent("POST", STOCK_ENTRY)).toEqual([]);
    expect(page.sent("POST", LABEL_PRINTS)).toEqual([]);
    await waitFor(() => expect(windows[0]?.document.write).toHaveBeenCalled());
    expect(windows).toHaveLength(1);
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("FIN000001");
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("Ali Presser");
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("MEN JEANS");
    await waitFor(() => expect(cartRows()).toEqual([]));
  });

  it("submits mixed rows once and prints FIN and REF separately", async () => {
    const { windows } = stubPrintWindows();
    const page = openStockEntry({
      api: (api) =>
        api
          .post(PENDING_ENTRY, {
            pendingBales: [fin],
            bales: [ref],
            automaticPriorityModeEnabled: false,
          })
          .post(LABEL_PRINTS, {}),
    });
    await scanProduct(page, "HMD-101");
    await scanProduct(page, "HMD-202");
    await choose(page, screen.getByTestId("select-pending-1"), "Pending");
    await choose(page, screen.getByTestId("select-worker-1"), "Ali Presser");
    expect(screen.getByTestId("select-pending-1")).toHaveTextContent("Pending");
    expect(screen.getByTestId("select-pending-2")).toHaveTextContent("Not Pending");
    expect(screen.getByTestId("select-worker-2")).toHaveTextContent("Unassigned");
    await page.user.click(screen.getByTestId("button-confirm-stock-entry"));
    const dialog = await screen.findByRole("dialog", { name: "Confirm Stock Entry" });
    await page.user.click(within(dialog).getByTestId("button-dialog-confirm-entry"));
    await waitFor(() =>
      expect(page.sent("POST", PENDING_ENTRY)).toEqual([
        expect.objectContaining({
          items: [
            expect.objectContaining({ productId: 1, pending: true, finalizedBy: 21 }),
            expect.objectContaining({ productId: 2, pending: false }),
          ],
        }),
      ])
    );
    expect(page.sent("POST", STOCK_ENTRY)).toEqual([]);
    await waitFor(() => expect(page.sent("POST", LABEL_PRINTS)).toHaveLength(1));
    await waitFor(() => expect(windows[2]?.document.write).toHaveBeenCalled());
    expect(String(windows[2].document.write.mock.calls[0][0])).toContain("FIN000001");
    await waitFor(() => expect(windows[0]?.document.write).toHaveBeenCalled());
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("REF000701");
  });
});
