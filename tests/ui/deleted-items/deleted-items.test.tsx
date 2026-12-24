/** Deleted Items: looking at what was deleted, bringing it back, and removing it for good. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import DeletedItems from "@/pages/deleted-items/DeletedItems";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { answer, choose } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const deletedAt = "2026-03-02T09:30:00.000Z";
const none = {
  locations: [],
  stockItems: [],
  stockGroups: [],
  ledgerAccounts: [],
  employees: [],
  customers: [],
  suppliers: [],
  bankAccounts: [],
  vouchers: [],
  orphanedPosSales: [],
  totalCount: 0,
};
const deleted = {
  ...none,
  locations: [{ id: 1, type: "location", name: "Shop 1", code: "S1", deletedAt }],
  ledgerAccounts: [{ id: 2, type: "ledgerAccount", name: "Rent", code: "", accountType: "Expense", deletedAt }],
  vouchers: [
    {
      id: 3,
      type: "voucher",
      name: "PV-3",
      code: "PV-3",
      voucherType: "Payment",
      amount: 125.5,
      date: "2026-03-01",
      deletedAt,
    },
  ],
  orphanedPosSales: [
    {
      id: 4,
      type: "orphanedPosSale",
      name: "POS-4",
      code: "POS-4",
      locationName: "Old shop",
      amount: 40,
      deletedAt: "",
    },
  ],
  totalCount: 4,
};

async function openDeleted(options: RenderPageOptions = {}) {
  const page = renderPage(<DeletedItems />, {
    ...options,
    api: (api) => {
      api.get("/api/deleted-items", deleted);
      api.get("/api/vouchers/3/view-entries", [
        { id: 1, accountName: "Rent", description: "March", debitAmount: "125.50", creditAmount: "0" },
        { id: 2, accountName: "Cash", debitAmount: "0", creditAmount: "125.50" },
      ]);
      options.api?.(api);
    },
  });
  await screen.findByTestId("title-deleted-items");
  return page;
}
const row = (key: string) => within(screen.getByTestId(`row-deleted-${key}`));

describe("restoring and deleting", () => {
  it("restores an item after confirmation, or not at all", async () => {
    const page = await openDeleted();
    await page.user.click(row("location-1").getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Shop 1 (S1)")).toBeInTheDocument();
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(row("location-1").getByRole("button", { name: "Restore" }));
    await answer(page, "Restore");
    await waitFor(() => expect(page.sent("POST", "/api/deleted-items/location/1/restore")).toHaveLength(1));
    expect(await screen.findByText("Item Restored")).toBeInTheDocument();
    expect(page.writes()).toHaveLength(1);
  });

  it("deletes one for good after confirmation", async () => {
    const page = await openDeleted();
    await page.user.click(row("ledgerAccount-2").getByRole("button", { name: "Delete Forever" }));
    expect(await screen.findByText("Rent (no code)")).toBeInTheDocument();
    await answer(page, "Delete Forever");
    await waitFor(() =>
      expect(page.writes()).toEqual([
        expect.objectContaining({ method: "DELETE", path: "/api/deleted-items/ledgerAccount/2/permanent" }),
      ])
    );
    expect(await screen.findByText("The item has been permanently removed.")).toBeInTheDocument();
  });

  it("explains refusals", async () => {
    const page = await openDeleted({
      api: (api) => {
        api.post("/api/deleted-items/:type/:id/restore", respond(409, { message: "Its shop is still deleted" }));
        api.delete("/api/deleted-items/:type/:id/permanent", respond(409, { message: "Used by 3 vouchers" }));
      },
    });
    await page.user.click(row("voucher-3").getByRole("button", { name: "Restore" }));
    await answer(page, "Restore");
    expect(await screen.findByText("Its shop is still deleted")).toBeInTheDocument();
    await page.user.click(row("voucher-3").getByRole("button", { name: "Delete Forever" }));
    await answer(page, "Delete Forever");
    expect(await screen.findByText("Used by 3 vouchers")).toBeInTheDocument();
  });
});

describe("several at once", () => {
  const removed = (page: Awaited<ReturnType<typeof openDeleted>>) => page.writes().map(({ path }) => path);

  it("deletes exactly the selected items", async () => {
    const page = await openDeleted();
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("4 items selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.queryByText(/selected$/)).toBeNull();
    await page.user.click(row("location-1").getByRole("checkbox", { name: "Select Shop 1" }));
    await page.user.click(row("voucher-3").getByRole("checkbox"));
    await page.user.click(row("orphanedPosSale-4").getByRole("checkbox"));
    await page.user.click(row("voucher-3").getByRole("checkbox"));
    await page.user.click(screen.getByRole("button", { name: "Delete All Selected" }));
    expect(await screen.findByText("Permanently Delete 2 Items?")).toBeInTheDocument();
    await answer(page, "Delete Forever");
    await waitFor(() =>
      expect(removed(page)).toEqual([
        "/api/deleted-items/location/1/permanent",
        "/api/deleted-items/orphanedPosSale/4/permanent",
      ])
    );
    expect(await screen.findByText("All selected items have been permanently removed.")).toBeInTheDocument();
    expect(screen.queryByText(/items selected/)).toBeNull();
  });

  it("starts a new selection when another type is shown, so the count is what is deleted", async () => {
    const page = await openDeleted();
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await choose(page, screen.getByRole("combobox", { name: "Filter" }), "Vouchers (1)");
    expect(screen.queryByText(/selected$/)).toBeNull();
    expect(screen.queryByTestId("row-deleted-location-1")).toBeNull();
    await page.user.click(row("voucher-3").getByRole("checkbox"));
    expect(screen.getByText("1 item selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("1 item selected")).toBeNull();
  });

  it("reads the list again when only some could be deleted", async () => {
    const page = await openDeleted({
      api: (api) =>
        api.delete("/api/deleted-items/ledgerAccount/2/permanent", respond(409, { message: "Used by 3 vouchers" })),
    });
    await page.user.click(row("location-1").getByRole("checkbox"));
    await page.user.click(row("ledgerAccount-2").getByRole("checkbox"));
    page.api.get("/api/deleted-items", { ...deleted, locations: [], totalCount: 3 });
    await page.user.click(screen.getByRole("button", { name: "Delete All Selected" }));
    await answer(page, "Delete Forever");
    expect(await screen.findByText("Used by 3 vouchers")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("row-deleted-location-1")).toBeNull());
  });
});

describe("looking", () => {
  it("shows a voucher with its entries, and deletes or restores from there", async () => {
    const page = await openDeleted();
    await page.user.click(screen.getByTestId("row-deleted-voucher-3"));
    const sheet = within(await screen.findByRole("dialog", { name: "Voucher Details" }));
    expect(await sheet.findByText("March")).toBeInTheDocument();
    expect(sheet.getByRole("row", { name: /^Total/ })).toHaveTextContent("Total$125.50$125.50");
    await page.user.click(sheet.getByRole("button", { name: "Restore" }));
    expect(await screen.findByText("Restore Item?")).toBeInTheDocument();
    await answer(page, "Cancel");
    await page.user.click(row("orphanedPosSale-4").getByRole("button", { name: "View" }));
    const sale = within(await screen.findByRole("dialog", { name: "Orphaned POS Sale Details" }));
    expect(sale.getByText("Old shop")).toBeInTheDocument();
    expect(sale.queryByRole("button", { name: "Restore" })).toBeNull();
    await page.user.click(sale.getByRole("button", { name: "Delete Forever" }));
    expect(await screen.findByText("Permanently Delete Item?")).toBeInTheDocument();
  });

  it("exports what is shown", async () => {
    const downloads = captureDownloads();
    const page = await openDeleted({ api: (api) => api.get("/api/excel-export/appearance", EXCEL_APPEARANCE) });
    await page.user.click(screen.getByRole("button", { name: /Export/ }));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(downloads.names()).toEqual([expect.stringMatching(/^deleted-items.*\.xlsx$/i)]), {
      timeout: 15000,
    });
    downloads.restore();
  }, 20000);

  it("says there is nothing, per type, and when it could not be loaded", async () => {
    const page = await openDeleted({ api: (api) => api.get("/api/deleted-items", none) });
    expect(screen.getByText("Items you delete will appear here for recovery.")).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Filter" }), "Suppliers (0)");
    expect(screen.getByText("No deleted suppliers found.")).toBeInTheDocument();
    await choose(page, screen.getByRole("combobox", { name: "Filter" }), "Orphaned POS Sales (0)");
    expect(screen.getByText(/vouchers linked to deleted locations/)).toBeInTheDocument();
    page.unmount();
    renderPage(<DeletedItems />, { api: (api) => api.get("/api/deleted-items", respond(403)) });
    expect(await screen.findByText("Failed to load deleted items", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
