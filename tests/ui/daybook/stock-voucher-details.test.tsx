/**
 * Daybook voucher details for stock vouchers: a stock transfer's route, line
 * quantities and value, and its revision history; and a Mixed adjustment's
 * production-minus-consumption value.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, daybookApi, page, voucher } from "./daybookFixtures";

const line = (
  id: number,
  stockItemName: string,
  quantity: string,
  rate: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  accountName: "Stock",
  debitAmount: "0",
  creditAmount: "0",
  narration: null,
  isStockItem: true,
  stockItemName,
  quantity,
  rate,
  ...over,
});

async function openDetails(v: ReturnType<typeof voucher>, entries: unknown[], extra?: RenderPageOptions["api"]) {
  const view = renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    api: daybookApi(page([v]), (api) => {
      api.get("/api/daybook", {
        items: [{ _type: "voucher", data: v }],
        page: 1,
        limit: 100,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        summary: { total: 1, active: 1, optional: 0, totalAmount: Number(v.totalAmount) },
      });
      api.get("/api/vouchers/:id/view-entries", { entries });
      extra?.(api);
    }),
  });
  await view.user.click(await screen.findByTitle("View detail"));
  return { view, dialog: await screen.findByRole("dialog", { name: "Voucher Details" }) };
}
const rowOf = (el: HTMLElement, text: string) =>
  defined(within(el).getByText(text).closest("tr"), "within(el).getByText(text).closest('tr')");

const TRANSFER = voucher(5, "Stock Transfer", "0");
const TRANSFER_LINES = [
  line(51, "Cotton Bale A", "12", "45.50"),
  line(52, "Cotton Bale B", "-3", "40", { totalAmount: "-120.00", sourceLocationName: "Kitwe Yard" }),
];
const transferDetail = (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) =>
  api.get("/api/vouchers/:id", {
    transferData: {
      id: 1,
      voucherId: 5,
      sourceLocationId: 1,
      destinationLocationId: 2,
      sourceLocationName: "Main Warehouse",
      destinationLocationName: "Downtown Store",
    },
  });

describe("Daybook stock voucher details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("shows a transfer's route, line quantities and values, and the revisions that changed it", async () => {
    const { view, dialog } = await openDetails(TRANSFER, TRANSFER_LINES, (api) => {
      transferDetail(api);
      api.get("/api/stock-transfers/by-voucher/:id/revisions", {
        revisions: [
          {
            id: 2,
            revisionNumber: 2,
            optional: true,
            _mergedCount: 3,
            note: "Recount at the store",
            items: [
              { stockItemName: "Cotton Bale A", originalQuantity: "14", newQuantity: "12", delta: "-2" },
              { stockItemName: "Cotton Bale B", originalQuantity: "3", newQuantity: "3", delta: "0" },
            ],
          },
        ],
      });
    });
    expect(await within(dialog).findByText("Downtown Store")).toBeInTheDocument();
    expect(within(dialog).getByText("→").parentElement).toHaveTextContent("Main Warehouse→Downtown Store");

    const entries = within(dialog).getAllByRole("table")[0];
    const a = rowOf(entries, "Cotton Bale A");
    expect(a).toHaveTextContent("Main Warehouse"); // falls back to the transfer's source
    expect(a).toHaveTextContent("12");
    expect(a).toHaveTextContent("$ 45.50");
    expect(a).toHaveTextContent("$ 546"); // 12 × 45.50
    const b = rowOf(entries, "Cotton Bale B");
    expect(b).toHaveTextContent("Kitwe Yard");
    expect(b).toHaveTextContent("$ -120");
    // Totals add absolute quantities and values: 12 + 3 units, $546 + $120.
    const total = rowOf(entries, "Total");
    expect(total).toHaveTextContent("15");
    expect(total).toHaveTextContent("$ 666");

    const history = within(dialog).getByTestId("stock-transfer-revision-history");
    expect(await within(history).findByText("Rev #2")).toBeInTheDocument();
    expect(within(history).getByText("POS Adjustment (3 submissions)")).toBeInTheDocument();
    expect(within(history).getByText("Recount at the store")).toBeInTheDocument();
    const changed = rowOf(history, "Cotton Bale A");
    expect(
      within(changed)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["Cotton Bale A", "14", "12", "-2"]);
    expect(within(history).queryByText("Cotton Bale B")).toBeNull(); // unchanged lines are left out
    expect(view.writes()).toEqual([]);
  });

  it("shows what a transfer's charges added to its stock value", async () => {
    const transferCosts = {
      base: "546",
      extra: "30",
      perBale: "2.50",
      charges: [
        { description: "Loading", creditor: "Yard Crew", amountUsd: "18" },
        { description: "Transport", amountUsd: "12" },
      ],
    };
    const charged = [line(51, "Cotton Bale A", "12", "48", { extraCost: "30", transferCosts })];
    const { dialog } = await openDetails(TRANSFER, charged, transferDetail);
    const costs = defined((await within(dialog).findByText("Original stock value")).closest("section"), "costs");
    expect(costs).toHaveTextContent("Original stock value$ 546");
    expect(costs).toHaveTextContent("Loading · Yard Crew+$ 18");
    expect(costs).toHaveTextContent("Transport+$ 12");
    expect(costs).toHaveTextContent(/Added to Stock in Hand \(\$ 2\.50? per bale\)\+\$ 30/);
  });

  it("explains a revision-history failure and retries it", async () => {
    let calls = 0;
    const { view, dialog } = await openDetails(TRANSFER, TRANSFER_LINES, (api) => {
      transferDetail(api);
      api.get("/api/stock-transfers/by-voucher/:id/revisions", () =>
        calls++ < 2 ? respond(500, { message: "down" }) : []
      );
    });
    const history = within(dialog).getByTestId("stock-transfer-revision-history");
    expect(
      await within(history).findByText("Could not load revision history", {}, { timeout: 3000 })
    ).toBeInTheDocument();
    await view.user.click(within(history).getByRole("button", { name: "Try again" }));
    expect(await within(history).findByText("No revisions recorded for this transfer")).toBeInTheDocument();
  });

  it("values a Mixed adjustment as production minus consumption", async () => {
    const { dialog } = await openDetails(voucher(6, "Mixed", "0"), [
      line(61, "Yarn Spool", "40", "2.50", { totalAmount: "100.00", adjustmentType: "Production" }),
      line(62, "Raw Cotton", "-10", "4", { totalAmount: "-40.00" }),
      line(63, "Dye Pack", "-2", "5", { totalAmount: "-10.00", adjustmentType: "Consumption" }),
    ]);
    expect(within(rowOf(dialog, "Yarn Spool")).getByText("Production")).toBeInTheDocument();
    expect(within(rowOf(dialog, "Raw Cotton")).getByText("Consumption")).toBeInTheDocument();
    const footer = defined(
      defined(within(dialog).getByText("52 units").parentElement, "...).getByText('52 units').parentElement")
        .parentElement,
      "... units').parentElement!.parentElement"
    );
    expect(footer).toHaveTextContent("$ 50"); // 100 − (40 + 10)
    expect(within(dialog).queryByText("Revision History")).toBeNull();
  });
});
