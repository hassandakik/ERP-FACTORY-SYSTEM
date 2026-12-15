/**
 * Stock OTW → Combined view across a company switch: the inventory pages and
 * every per-container OTW detail read are keyed by company, so company A's
 * in-transit and in-hand rows are never combined with, or shown as, company B's,
 * even for a container both companies can read.
 * Column rules reset with the company.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CombinedInventory from "@/pages/stockotw/CombinedInventory";
import {
  COMPANY_A,
  COMPANY_B,
  perCompany,
  renderWithCompanySwitch,
  type FakeServer,
} from "../factory/company-switch/companySwitchHarness";
import type { FakeApi } from "../fakeApi";

function inventoryRow(id: number, name: string, qty: string) {
  return {
    inventoryId: id,
    stockItemId: id + 10,
    stockItemName: name,
    stockItemCode: name.slice(0, 1),
    quantity: qty,
    averageRate: "5",
    totalValue: String(Number(qty) * 5),
    stockGroupId: 3,
    stockGroupName: "Bales",
  };
}

function inventoryPage(rows: ReturnType<typeof inventoryRow>[]) {
  return ({ query }: { query: URLSearchParams }) => {
    const page = Number(query.get("page"));
    const pageSize = Number(query.get("pageSize"));
    return {
      data: rows.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total: rows.length,
      totalPages: Math.ceil(rows.length / pageSize),
    };
  };
}

function otwDetail(itemId: number, name: string, quantity: string) {
  return {
    pos: [
      {
        items: [
          { stockItemId: itemId, stockItemName: name, quantity, rate: "4", stockGroupId: 3, stockGroupName: "Bales" },
        ],
      },
    ],
  };
}

function registerApi(api: FakeApi, server: FakeServer) {
  api
    .get("/api/my-erp-pages", { fullAccess: false, pageKeys: ["stock_otw"], hiddenErpCostFields: [] })
    .get(
      "/api/containers",
      perCompany(server, {
        [COMPANY_A]: [{ id: 501, status: "OTW" }],
        [COMPANY_B]: [
          { id: 501, status: "OTW" },
          { id: 601, status: "OTW" },
        ],
      })
    )
    // Container 501 is visible to both companies (a linked destination) with company-specific lines.
    .get(
      "/api/containers/501",
      perCompany(server, {
        [COMPANY_A]: otwDetail(91, "Alpha transit", "4"),
        [COMPANY_B]: otwDetail(93, "Bravo linked", "2"),
      })
    )
    .get("/api/containers/601", perCompany(server, { [COMPANY_B]: otwDetail(92, "Bravo transit", "6") }))
    .get(
      "/api/inventory",
      perCompany(server, {
        [COMPANY_A]: inventoryPage([inventoryRow(1, "Alpha cotton", "7"), inventoryRow(2, "Alpha denim", "3")]),
        [COMPANY_B]: inventoryPage([inventoryRow(3, "Bravo wool", "9")]),
      })
    );
}

type User = ReturnType<typeof userEvent.setup>;

async function selectOnly(user: User, id: string, label: string, option: string) {
  await user.click(await screen.findByTestId(id));
  const dialog = await screen.findByRole("dialog", { name: label + " column filter" });
  await user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
  await user.click(await within(dialog).findByRole("checkbox", { name: option }));
  await user.click(within(dialog).getByRole("button", { name: "Apply" }));
}

it("drops company A's inventory, OTW detail rows and column rules when company B is selected", async () => {
  const user = userEvent.setup({ delay: null });
  const page = renderWithCompanySwitch(<CombinedInventory />, { route: "/stock-otw", api: registerApi });

  await user.click(await screen.findByTestId("button-view-all"));
  // OTW detail rows join the in-hand rows only after every container settles.
  await screen.findAllByTestId("row-combined-91");
  await selectOnly(user, "combined-items-desktop-name", "Item Name", "Alpha denim");
  expect(screen.getAllByTestId("row-combined-12")).toHaveLength(2);
  expect(screen.queryAllByTestId("row-combined-11")).toHaveLength(0);
  expect(screen.getByText("1 of 3 rows")).toBeInTheDocument();

  await page.switchCompany();

  await screen.findAllByTestId("row-combined-92");
  await screen.findAllByTestId("row-combined-93");
  await waitFor(() => expect(screen.getAllByTestId("row-combined-13")).toHaveLength(2));
  for (const stale of ["row-combined-11", "row-combined-12", "row-combined-91"]) {
    expect(screen.queryAllByTestId(stale)).toHaveLength(0);
  }
  expect(screen.queryByText("Alpha transit")).toBeNull();
  // The rule chosen for company A does not carry over.
  expect(screen.getByText("3 of 3 rows")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Clear all column filters" })).toBeDisabled();
  // Each container detail and inventory page was read with its own company key.
  expect(page.api.callsTo("GET", "/api/containers/601")).toHaveLength(1);
  expect(page.api.callsTo("GET", "/api/containers/501")).toHaveLength(2);
  expect(screen.getByTestId("stat-total")).toHaveTextContent("17");
}, 30000);
