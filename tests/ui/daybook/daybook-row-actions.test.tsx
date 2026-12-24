/**
 * Daybook rows: expanding a voucher, where Edit leads for each type, offload rows, deleting a voucher
 * that also exists in another company, and filtering by a column's values.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, DAY, daybookApi, entry, page, voucher } from "./daybookFixtures";

const LINKS = "/api/intercompany-container-trading/daybook-linked-vouchers";

function open(items: unknown[], extra?: RenderPageOptions["api"]) {
  return renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    api: daybookApi(page([]), (api) => {
      api.get("/api/daybook", { ...page([]), limit: 100, total: items.length, totalPages: 1, items });
      api.get(LINKS, { linked: {} });
      extra?.(api);
    }),
  });
}
const row = (...args: Parameters<typeof voucher>) => ({ _type: "voucher", data: voucher(...args) });
const table = () => screen.getByRole("table");
const rowOf = (text: string) => defined(within(table()).getByText(text).closest("tr"), `row of ${text}`);

async function confirmDelete(view: ReturnType<typeof open>, text: string) {
  await screen.findAllByText(text);
  await view.user.click(within(rowOf(text)).getByTitle("Delete voucher"));
  await view.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
}

describe("Daybook rows", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("expands a voucher to its debits and credits, without the stock lines, and closes it again", async () => {
    const view = open([row(3, "Journal", "300.00")], (api) =>
      api.get("/api/vouchers/:id/view-entries", {
        entries: [
          entry(1, "Office Rent", "300.00", "0", { narration: "December" }),
          entry(2, "Cash Till", "0", "300.00"),
          entry(3, "Mixed bale", "300.00", "0", { isStockItem: true, stockItemId: 9 }),
        ],
      })
    );
    await screen.findAllByText("Journal desc 3");
    await view.user.click(rowOf("Journal desc 3"));
    expect(await within(table()).findByText("Office Rent")).toBeInTheDocument();
    expect(within(table()).getByText("December")).toBeInTheDocument();
    expect(within(table()).getByText(/^Dr/)).toHaveTextContent("Dr $ 300");
    expect(within(table()).getByText(/^Cr/)).toHaveTextContent("Cr $ 300");
    expect(within(table()).queryByText("Mixed bale")).toBeNull();
    await view.user.click(rowOf("Journal desc 3"));
    await waitFor(() => expect(within(table()).queryByText("Office Rent")).toBeNull());
  });

  it("opens the editor that belongs to the voucher's type", async () => {
    const view = open([row(4, "Receipt", "10.00")]);
    await screen.findAllByText("Receipt desc 4");
    await view.user.click(within(rowOf("Receipt desc 4")).getByTitle("Edit voucher"));
    await waitFor(() => expect(view.path()).toBe("/vouchers?edit=4&tab=receipt&from=daybook"));
  });

  it("opens a purchase in its container, or in the voucher editor when it has none", async () => {
    let containerId: number | null = 55;
    const view = open([row(5, "Purchase", "900.00")], (api) =>
      api.get("/api/vouchers/5/view-entries", () => ({ entries: [], purchaseOrder: { id: 2, containerId } }))
    );
    await screen.findAllByText("Purchase desc 5");
    await view.user.click(within(rowOf("Purchase desc 5")).getByTitle("Edit in Containers"));
    await waitFor(() => expect(view.path()).toBe("/containers/55"));
    containerId = null;
    await view.user.click(within(rowOf("Purchase desc 5")).getByTitle("Edit in Containers"));
    await waitFor(() => expect(view.path()).toBe("/vouchers?edit=5&tab=purchase&from=daybook"));
  });

  it("lists an offload with its container, location and value, and opens both", async () => {
    const view = open([
      {
        _type: "offload",
        data: {
          id: 8,
          containerId: 21,
          containerNumber: "MSKU-21",
          locationId: 1,
          locationName: "Lusaka Depot",
          duties: "0",
          officeCharges: "0",
          transferCharges: "0",
          transportFees: "0",
          totalCharges: "0",
          totalBales: "10",
          additionalCostPerBale: "0",
          offloadedAt: `${DAY}T10:00:00.000Z`,
          itemsTotal: "1250.00",
        },
      },
    ]);
    await screen.findAllByText(/MSKU-21/);
    const offload = rowOf("MSKU-21 — Lusaka Depot");
    expect(offload).toHaveTextContent("$ 1,250");
    await view.user.click(within(offload).getByRole("button", { name: "View" }));
    await waitFor(() => expect(view.path()).toBe("/offloads/8"));
    await view.user.click(within(offload).getByRole("button", { name: "Open" }));
    await waitFor(() => expect(view.path()).toBe("/containers/21"));
  });

  it("deletes a voucher linked to another company in both, against the version just read", async () => {
    const view = open([row(3, "Journal", "300.00")], (api) => {
      api.get(LINKS, { linked: { 3: { tradeId: 9, version: 4 } } });
      api.post("/api/intercompany-container-trading/daybook-voucher/:id/delete-linked", {});
    });
    await confirmDelete(view, "Journal desc 3");
    await waitFor(() =>
      expect(view.writes()).toEqual([
        {
          method: "POST",
          path: "/api/intercompany-container-trading/daybook-voucher/3/delete-linked",
          body: { expectedVersion: 4, confirmDeleteBothCompanies: true },
        },
      ])
    );
    expect(await screen.findAllByText(/Linked POs and original vouchers deleted in both companies/)).not.toHaveLength(
      0
    );
  });

  it("only takes a reversed intercompany payment off the Daybook", async () => {
    const payment = row(6, "Payment", "80.00", { optional: true, sourceModule: "INTERCOMPANY_CONTAINER" });
    const view = open([payment], (api) => api.delete("/api/vouchers/:id", { removedFromDaybook: true }));
    await confirmDelete(view, "Payment desc 6");
    expect(await screen.findAllByText("Removed from Daybook")).not.toHaveLength(0);
    const [request] = view.api.callsTo("DELETE", "/api/vouchers/6");
    expect(request.query.get("daybook")).toBe("1");
  });

  it("asks the server for the values ticked in a column's filter", async () => {
    const view = open([row(3, "Journal", "300.00")], (api) => {
      const rows = { ...page([]), limit: 100, total: 1, totalPages: 1, items: [row(3, "Journal", "300.00")] };
      api.get("/api/daybook", ({ query }) =>
        query.get("headerField") ? { values: ["Journal", "Payment"], nextOffset: null } : rows
      );
    });
    await screen.findAllByText("Journal desc 3");
    await view.user.click(within(table()).getByTestId("daybook-column-desktop-type"));
    const menu = await screen.findByRole("dialog", { name: "Type column filter" });
    await view.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
    await view.user.click(await within(menu).findByRole("checkbox", { name: /Journal/ }));
    await view.user.click(within(menu).getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      const last = defined(view.api.callsTo("GET", "/api/daybook").at(-1), "last Daybook request").query;
      expect(last.get("headerFilters")).toContain("Journal");
    });
  });
});
