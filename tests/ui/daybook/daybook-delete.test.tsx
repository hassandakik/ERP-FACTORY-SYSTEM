/**
 * Daybook row actions: deleting a voucher (after confirmation, refusing when
 * ownership cannot be verified), deleting a retail transfer against the
 * revision shown, and hiding rows from the list.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, daybookApi, page, voucher } from "./daybookFixtures";

const LINKS = "/api/intercompany-container-trading/daybook-linked-vouchers";
const ROWS = [voucher(1, "Payment", "120.50"), voucher(3, "Journal", "300.00")];

function open(rows: unknown[], extra?: RenderPageOptions["api"]) {
  return renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    api: daybookApi(page(rows), (api) => {
      api.get("/api/daybook", {
        items: rows.map((data) => ({ _type: "voucher", data })),
        page: 1,
        limit: 100,
        total: rows.length,
        totalPages: rows.length ? 1 : 0,
        hasNextPage: false,
        summary: {
          total: rows.length,
          active: rows.length,
          optional: 0,
          totalAmount: rows.reduce(
            (sum: number, row) => sum + Number((row as { totalAmount?: string }).totalAmount ?? 0),
            0
          ),
        },
      });
      api.get(LINKS, { linked: {} });
      extra?.(api);
    }),
  });
}
const rowOf = (text: string) =>
  defined(within(screen.getByRole("table")).getByText(text).closest("tr"), "...able')).getByText(text).closest('tr')");
const confirm = () => screen.findByRole("alertdialog");

describe("Daybook row actions", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("deletes a voucher only after confirmation", async () => {
    const view = open(ROWS, (api) => api.delete("/api/vouchers/:id", {}));
    await screen.findAllByText("Journal desc 3");
    await view.user.click(within(rowOf("Journal desc 3")).getByTitle("Delete voucher"));
    const dialog = await confirm();
    expect(within(dialog).getByText("Delete voucher?")).toBeInTheDocument();
    expect(within(dialog).getByText("This action cannot be undone.")).toBeInTheDocument();
    await view.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(view.writes()).toEqual([]);

    await view.user.click(within(rowOf("Journal desc 3")).getByTitle("Delete voucher"));
    await view.user.click(within(await confirm()).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(view.writes().map((w) => `${w.method} ${w.path}`)).toEqual(["DELETE /api/vouchers/3"]));
    // Ownership is re-checked for just this voucher at the moment of deletion.
    expect(view.api.callsTo("GET", LINKS).map((c) => c.query.get("ids"))).toContain("3");
    expect(await screen.findAllByText("Voucher deleted")).not.toHaveLength(0);
  });

  it("refuses to delete when it cannot verify the voucher belongs to this company alone", async () => {
    let lookups = 0;
    const view = open(ROWS, (api) =>
      api.get(LINKS, () =>
        lookups++ === 0 ? { linked: {} } : respond(503, { message: "Intercompany register unavailable" })
      )
    );
    await screen.findAllByText("Journal desc 3");
    await view.user.click(within(rowOf("Payment desc 1")).getByTitle("Delete voucher"));
    await view.user.click(within(await confirm()).getByRole("button", { name: "Delete" }));
    expect(await screen.findAllByText("Deletion refused")).not.toHaveLength(0);
    expect(screen.getAllByText("Intercompany register unavailable").length).toBeGreaterThan(0);
    expect(view.writes()).toEqual([]);
  });

  it("deletes a received retail transfer against the revision on screen", async () => {
    const transfer = voucher(14, "Stock Transfer", "0", {
      voucherNumber: "RT-0014",
      description: "Weekend restock",
      retailTransferId: 14,
      retailTransferRevision: 3,
      retailTransferStatus: "received",
    });
    const view = open([transfer], (api) => api.delete("/api/daybook/retail-transfers/:id", {}));
    await screen.findAllByText("Weekend restock");
    expect(rowOf("Weekend restock")).toHaveTextContent("—"); // transfers carry no ledger value
    await view.user.click(within(rowOf("Weekend restock")).getByTitle("Delete voucher"));
    const dialog = await confirm();
    expect(within(dialog).getByText("Delete stock transfer?")).toBeInTheDocument();
    await view.user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(view.sent("DELETE", "/api/daybook/retail-transfers/14")).toEqual([{ expectedRevision: 3 }])
    );
    expect(await screen.findAllByText("Stock transfer deleted and original inventory restored")).not.toHaveLength(0);
  });

  it("hides a row and brings it back with Show hidden", async () => {
    const view = open(ROWS);
    await screen.findAllByText("Journal desc 3");
    await view.user.click(within(rowOf("Journal desc 3")).getByTitle("Hide row"));
    expect(within(screen.getByRole("table")).queryByText("Journal desc 3")).toBeNull();
    await view.user.click(screen.getByRole("button", { name: /Show hidden/ }));
    await view.user.click(within(rowOf("Journal desc 3")).getByTitle("Unhide row"));
    expect(view.writes()).toEqual([]);
  });
});
