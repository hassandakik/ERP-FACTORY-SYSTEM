/**
 * Shipping board output: the Excel export of the filtered list, the order period,
 * opening, downloading and removing stored documents, and the completed list.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { captureDownloads, workbookRows } from "../downloads";
import { ACTIVE_ROWS, DONE_ROW, LIST, openShipping, shippingRow } from "./shippingFixtures";

const DOC = {
  id: 5,
  scrId: 2,
  displayName: "Bill of lading",
  fileName: "bl-1.pdf",
  originalName: "bl.pdf",
  fileUrl: "/files/bl.pdf",
  fileType: "application/pdf",
  fileSize: 2048,
  uploadedBy: "tester",
  uploadedAt: "2026-11-30T10:00:00.000Z",
};
const GHOST = { ...DOC, id: 8, displayName: "Lost", fileName: "", originalName: "", fileUrl: "", isGhost: true };
const pdf = () => new Response("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
const complete = (count: number) => ({ "X-Total-Count": String(count), "X-Page-Size": "500", "X-Page": "1" });

afterEach(() => {
  vi.restoreAllMocks();
});

async function openDocs(setup: (api: FakeApi) => void) {
  const page = openShipping({
    confirmHost: true,
    api: (api) => {
      api.get(`${LIST}/2/documents`, [DOC, GHOST]);
      setup(api);
    },
  });
  const row = await screen.findByTestId("row-record-2");
  await page.user.click(within(row).getByRole("button", { name: "2 files" }));
  const dialog = await screen.findByRole("dialog", { name: /Documents/ });
  await within(dialog).findByTestId("row-doc-5");
  return { page, dialog };
}

describe("Shipping list export", () => {
  it("exports the filtered orders with the visible columns and tracked ETA", async () => {
    const saved = captureDownloads();
    const page = openShipping({
      api: (api) => {
        api.get(LIST, ({ query }) =>
          query.get("isDone") === "true" ? [] : respond(200, ACTIVE_ROWS, complete(ACTIVE_ROWS.length))
        );
        api.get("/api/excel-export/appearance", {
          appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
          companyName: "Test Company",
        });
      },
    });
    await screen.findByTestId("row-record-1");
    await page.user.type(screen.getByTestId("input-search"), "kasama");
    await page.user.click(await screen.findByTestId("button-export-shipping"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 60_000 });
    const rows = await workbookRows(saved[0]);
    const line = (invoice: string) => rows.find((row) => row.includes(invoice)) ?? [];
    expect(line("INV-101")).toEqual(
      expect.arrayContaining(["Kasama Traders", "Loading", "MSKU-101", "Lusaka", "10/01/20", "Not finalized", 12500.25])
    );
    expect(line("INV-103")).toEqual(expect.arrayContaining(["TGHU-103", "01/02/99", "30/11/26", 1]));
    expect(line("INV-102")).toEqual([]);
  }, 90_000);

  it("limits the orders to a period and clears it", async () => {
    const page = openShipping();
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId("shipping-orders-period"));
    await page.user.click(await screen.findByTestId("period-preset-today"));
    await waitFor(() => expect(screen.queryAllByTestId(/^row-record-/)).toEqual([]));
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.getAllByTestId(/^row-record-/)).toHaveLength(3));
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });
});

describe("Stored shipping documents", () => {
  it("opens a document in a new tab and downloads it under its original name", async () => {
    const saved = captureDownloads();
    const { page, dialog } = await openDocs((api) => api.get("/files/bl.pdf", pdf));
    const row = within(dialog).getByTestId("row-doc-5");
    await page.user.click(within(row).getByLabelText("View document"));
    await waitFor(() => expect(window.open).toHaveBeenCalledWith("blob:test-download", "_blank"));
    await page.user.click(within(row).getByRole("button", { name: /Download/ }));
    await waitFor(() => expect(saved.map(({ name }) => name)).toEqual(["bl.pdf"]));
    page.api.get("/files/bl.pdf", respond(500, { message: "Storage offline" }));
    await page.user.click(within(row).getByRole("button", { name: /Download/ }));
    expect(await screen.findByText("Could not download file")).toBeInTheDocument();
  });

  it("says when a document cannot be reached at all", async () => {
    const { page, dialog } = await openDocs((api) =>
      api.get("/files/bl.pdf", () => {
        throw new TypeError("Failed to fetch");
      })
    );
    await page.user.click(within(within(dialog).getByTestId("row-doc-5")).getByLabelText("View document"));
    expect(await screen.findByText("Could not open file")).toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();
  });

  it("takes a document off the list when it was already deleted elsewhere", async () => {
    const { page, dialog } = await openDocs((api) =>
      api.delete(`${LIST}/2/documents/:docId`, respond(404, { message: "Document not found" }))
    );
    await page.user.click(within(within(dialog).getByTestId("row-doc-8")).getByRole("button", { name: "Remove" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Document removed")).toBeInTheDocument();
    expect(within(dialog).queryByTestId("row-doc-8")).toBeNull();
  });

  it("keeps a document whose deletion is refused", async () => {
    const { page, dialog } = await openDocs((api) =>
      api.delete(`${LIST}/2/documents/:docId`, respond(400, { message: "Document is locked" }))
    );
    await page.user.click(within(within(dialog).getByTestId("row-doc-5")).getByRole("button", { name: "Remove" }));
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Document is locked")).toBeInTheDocument();
    expect(within(dialog).getByTestId("row-doc-5")).toBeInTheDocument();
  });
});

describe("Completed shipping containers", () => {
  const openDone = async (setup: (api: FakeApi) => void) => {
    const page = openShipping({ confirmHost: true, api: setup });
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId("button-toggle-done"));
    return page;
  };

  it("pages and filters the whole confirmed history in the browser", async () => {
    const rows = Array.from({ length: 101 }, (_, i) =>
      shippingRow({ ...DONE_ROW, id: 1000 + i, invoiceNumber: `INV-${1000 + i}`, whatsappSentAt: null, doneBy: null })
    );
    const page = await openDone((api) =>
      api.get(LIST, ({ query }) => (query.get("isDone") === "true" ? respond(200, rows, complete(101)) : ACTIVE_ROWS))
    );
    expect(await screen.findByText("Page 1 of 2 · 101 completed containers")).toBeInTheDocument();
    expect(screen.queryByTestId("row-done-1100")).toBeNull();
    await page.user.click(screen.getByTestId("button-done-next-page"));
    expect(await screen.findByTestId("row-done-1100")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-done-prev-page"));
    expect(await screen.findByTestId("row-done-1000")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-done-next-page"));

    await page.user.click(screen.getByTestId("shipping-done-desktop-invoice"));
    const filter = await screen.findByRole("dialog", { name: "Invoice # column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(filter).findByRole("checkbox", { name: "INV-1003" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.getAllByTestId(/^row-done-/)).toHaveLength(1));
    expect(screen.getByTestId("row-done-1003")).toBeInTheDocument();
  }, 60_000);

  it("deletes a completed record after confirming", async () => {
    const page = await openDone((api) => api.delete(`${LIST}/:id`, { success: true }));
    await page.user.click(await screen.findByTestId("button-delete-done-9"));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this record?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Yes, Delete" }));
    expect(await screen.findByText("Container record deleted")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${LIST}/9`)).toHaveLength(1);
  });

  it("says when the completed list cannot be loaded", async () => {
    await openDone((api) =>
      api.get(LIST, ({ query }) => (query.get("isDone") === "true" ? respond(500, { message: "down" }) : ACTIVE_ROWS))
    );
    expect(await screen.findByText("Completed containers could not be loaded.")).toBeInTheDocument();
  });
});
