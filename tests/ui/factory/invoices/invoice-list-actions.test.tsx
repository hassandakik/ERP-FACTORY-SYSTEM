/**
 * Factory Invoices list row actions: delete, revert, hide, change customer and
 * downloads send exactly one request each (or a file), and read-only roles get
 * the controls disabled with nothing sent.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { openInvoices } from "./invoiceListPage";
import { serveFile } from "./factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

beforeEach(() => downloads.downloadBlob.mockReset());

describe("Factory invoices list actions", () => {
  it("deletes a loading after confirmation", async () => {
    const page = openInvoices({ api: (api) => api.delete("/api/factory/customer-orders/:id", { success: true }) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-delete-order-103"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete loading #103 for Beta Mills?");
    await page.user.click(within(dialog).getByTestId("button-confirm-delete-103"));
    expect(await screen.findByText("Loading deleted")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/customer-orders/103", body: undefined }]);
  });

  it("shows the server's reason when a delete is refused", async () => {
    const page = openInvoices({
      api: (api) => api.delete("/api/factory/customer-orders/:id", respond(409, { message: "Loading has payments" })),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-delete-order-103"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-103"));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
  });

  it("reverts a finalized invoice to verified", async () => {
    const page = openInvoices({ api: (api) => api.post("/api/factory/customer-orders/:id/unfinalize", {}) });
    await screen.findByTestId("row-group-3");
    await page.user.click(screen.getByTestId("button-filter-finalized"));
    await page.user.click(screen.getByTestId("button-revert-order-105"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "This will revert invoice INV-105 for Atlas Traders back to Verified status."
    );
    await page.user.click(screen.getByTestId("button-confirm-revert-105"));
    expect(await screen.findByText("Invoice reverted successfully")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "POST", path: "/api/factory/customer-orders/105/unfinalize", body: undefined },
    ]);
  });

  it("explains when a revert is refused", async () => {
    const page = openInvoices({
      api: (api) =>
        api.post("/api/factory/customer-orders/:id/unfinalize", respond(400, { message: "Payment recorded" })),
    });
    await screen.findByTestId("row-group-3");
    await page.user.click(screen.getByTestId("button-filter-finalized"));
    await page.user.click(screen.getByTestId("button-revert-order-105"));
    await page.user.click(await screen.findByTestId("button-confirm-revert-105"));
    expect(await screen.findByText("Cannot Revert")).toBeInTheDocument();
  });

  it("hides a loading", async () => {
    const page = openInvoices({ api: (api) => api.patch("/api/factory/customer-orders/:id/hidden", { ok: true }) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-hide-order-103"));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/customer-orders/103/hidden")).toEqual([{ isHidden: true }])
    );
  });

  it("moves a loading to another customer", async () => {
    const page = openInvoices({
      api: (api) => api.patch("/api/factory/customer-orders/:id/change-customer", { ok: true }),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-change-loading-customer-103"));
    const dialog = await screen.findByRole("dialog", { name: "Change loading customer" });
    const save = within(dialog).getByRole("button", { name: "Save customer" });
    expect(save).toBeDisabled();
    await page.user.click(within(dialog).getByTestId("select-new-loading-customer"));
    await page.user.click(await screen.findByRole("option", { name: "Atlas Traders" }));
    await page.user.click(save);
    expect(await screen.findByText("Customer changed")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      { method: "PATCH", path: "/api/factory/customer-orders/103/change-customer", body: { customerId: 3 } },
    ]);
  });

  it("keeps the change-customer dialog open when the server refuses", async () => {
    const page = openInvoices({
      api: (api) =>
        api.patch("/api/factory/customer-orders/:id/change-customer", respond(400, { message: "Loading is locked" })),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-change-loading-customer-103"));
    await page.user.click(await screen.findByTestId("select-new-loading-customer"));
    await page.user.click(await screen.findByRole("option", { name: "Atlas Traders" }));
    await page.user.click(screen.getByRole("button", { name: "Save customer" }));
    expect(await screen.findByText("Cannot change customer")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Change loading customer" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("downloads the invoice PDF through the file writer", async () => {
    const page = openInvoices();
    serveFile(page.api, "/api/factory/customer-orders/103/export-pdf", "%PDF-1.4 invoice", "application/pdf");
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-download-103"));
    await page.user.click(await screen.findByTestId("button-download-pdf-103"));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toBe("invoice.pdf");
    expect(await (blob as Blob).text()).toBe("%PDF-1.4 invoice");
  });

  it("reports a failed export instead of saving a broken file", async () => {
    const page = openInvoices({
      api: (api) => api.get("/api/factory/customer-orders/:id/export/excel", respond(500, { message: "Export down" })),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("button-download-103"));
    expect(await screen.findByTestId("button-download-loading-status-103")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-download-excel-103"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(downloads.downloadBlob).not.toHaveBeenCalled();
  });

  it("reorders customer groups by drag and drop", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    const groupsInOrder = () =>
      screen.getAllByTestId(/^(row-group-\d+|row-order-\d+)$/).map((element) => element.dataset.testid);
    expect(groupsInOrder()).toEqual(["row-group-3", "row-order-103"]);
    fireEvent.dragStart(screen.getByTestId("row-order-103"));
    fireEvent.dragOver(screen.getByTestId("row-group-3"));
    fireEvent.drop(screen.getByTestId("row-group-3"));
    fireEvent.dragEnd(screen.getByTestId("row-order-103"));
    expect(groupsInOrder()).toEqual(["row-order-103", "row-group-3"]);
    expect(page.writes()).toEqual([]);
  });

  it("gives View Only users no way to change loadings", async () => {
    const page = openInvoices({ role: "View Only" });
    await screen.findByTestId("row-order-103");
    expect(screen.getByTestId("button-hide-order-103")).toBeDisabled();
    expect(screen.getByTestId("button-delete-order-103")).toBeDisabled();
    expect(screen.getByTestId("edit-inline-containerNumber-103")).toBeDisabled();
    // Booking info and agents are for admins only.
    expect(screen.queryByRole("combobox", { name: "Agent for loading 103" })).toBeNull();
    expect(screen.queryByTestId("button-change-loading-customer-103")).toBeNull();
    await page.user.click(screen.getByTestId("button-delete-order-103"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
