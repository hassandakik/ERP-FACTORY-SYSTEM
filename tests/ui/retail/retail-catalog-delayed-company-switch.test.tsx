/**
 * Retail catalog with a delayed filtered request. While a same-company column
 * rule is loading, the company's previous rows stay on screen read-only:
 * selection, bulk selection, label reprint and loading more are disabled until the
 * filtered page arrives. A company switch while that request is pending drops
 * the old company's rows, totals, facets and bulk selection at once, and the
 * old company's late answer is never shown.
 */
import React from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import RetailInventory from "@/pages/retail/RetailInventory";
import type { RetailCatalogOverview, RetailInventoryFilterFacets } from "@/pages/retail/retailInventoryTypes";
import {
  COMPANY_A,
  COMPANY_B,
  perCompany,
  renderWithCompanySwitch,
  type FakeServer,
} from "../factory/company-switch/companySwitchHarness";
import type { FakeApi } from "../fakeApi";
import {
  catalogPage,
  FACETS,
  findCard,
  JACKET,
  MAIN,
  MALL,
  NO_BRAND_ROW,
  OVERVIEW,
  product,
  stocked,
  TEE,
  ZARA,
} from "./retail-inventory-fixtures";

const OUTLET = { id: 5, code: "OUT", name: "Outlet" };
const SCARF = product({
  id: 31,
  name: "Wool Scarf",
  category: "Accessories",
  variants: [stocked(301, "Grey", "One", [[OUTLET, 5]], { sellingPrice: 15 })],
});
const OVERVIEW_B: RetailCatalogOverview = {
  productCount: 1,
  variantCount: 1,
  stockUnits: 5,
  inventoryValue: 50,
  locations: [{ locationId: OUTLET.id, stockUnits: 5, inventoryValue: 50 }],
};
const FACETS_B: RetailInventoryFilterFacets = {
  colors: ["Grey"],
  sizes: ["One"],
  categories: ["Accessories"],
  brandKeys: [String(ZARA.id)],
  hasUncategorized: false,
};

/** Answers held until the test opens the gate. */
function gate() {
  let open = false;
  const waiting: Array<() => void> = [];
  return {
    hold<T>(answer: () => T): T | Promise<T> {
      return open ? answer() : new Promise<T>((resolve) => waiting.push(() => resolve(answer())));
    },
    release() {
      open = true;
      waiting.splice(0).forEach((resume) => resume());
    },
  };
}
type Gate = ReturnType<typeof gate>;

function registerApi(api: FakeApi, server: FakeServer, gates: { filteredA: Gate; catalogB: Gate }) {
  const facets =
    (overview: RetailCatalogOverview, filters: RetailInventoryFilterFacets) =>
    ({ query }: { query: URLSearchParams }) =>
      query.get("overview") === "1" ? { colors: [], sizes: [], categories: [], overview } : filters;
  api
    .get("/api/retail/brands", [ZARA, NO_BRAND_ROW])
    .get("/api/locations", perCompany(server, { [COMPANY_A]: [MAIN, MALL], [COMPANY_B]: [OUTLET] }))
    .get(
      "/api/retail/catalog-facets",
      perCompany(server, { [COMPANY_A]: facets(OVERVIEW, FACETS), [COMPANY_B]: facets(OVERVIEW_B, FACETS_B) })
    )
    .get(
      "/api/retail/products-page",
      perCompany(server, {
        [COMPANY_A]: ({ query }) => {
          if (query.get("headerField")) return { values: ["Other / No Brand", "Zara"], nextOffset: null };
          if (!query.get("headerFilters")) return catalogPage([JACKET, TEE]);
          return gates.filteredA.hold(() => catalogPage([JACKET]));
        },
        [COMPANY_B]: () => gates.catalogB.hold(() => catalogPage([SCARF])),
      })
    );
}

type User = ReturnType<typeof userEvent.setup>;

function open() {
  const gates = { filteredA: gate(), catalogB: gate() };
  const user = userEvent.setup({ delay: null });
  const page = renderWithCompanySwitch(<RetailInventory />, {
    route: "/retail/inventory",
    companyType: "retail",
    api: (api, server) => registerApi(api, server, gates),
  });
  return { ...page, user, gates };
}

/** Keep only Zara under the Product column; company A's answer is held. */
async function filterProductToZara(user: User) {
  await user.click(screen.getByRole("button", { name: /^Filters/ }));
  await user.click(screen.getByText("Product inventory column filters"));
  await user.click(screen.getByTestId("retail-catalog-mobile-product"));
  const picker = await screen.findByRole("dialog", { name: "Product column filter" });
  await user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await user.click(within(picker).getByRole("checkbox", { name: ZARA.name }));
  await user.click(within(picker).getByRole("button", { name: "Apply" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
}

const results = () => screen.getByRole("region", { name: "Inventory results" });
const overview = () => screen.getByRole("region", { name: "Company inventory overview" });
const colorOptions = () =>
  within(screen.getByRole("combobox", { name: "Color" }))
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("Retail catalog delayed filtered request", () => {
  it("keeps the company's previous rows read-only until the filtered page arrives", async () => {
    const page = open();
    await findCard("Linen Jacket");
    await findCard("Cotton Tee");
    await page.user.click(screen.getByLabelText("Select variants of Cotton Tee"));
    expect(screen.getByText("Bulk actions · 1 selected")).toBeInTheDocument();

    await filterProductToZara(page.user);
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/retail/products-page").at(-1)?.query.get("headerFilters")).toContain(
        '"product"'
      )
    );

    // Prior authorized rows of the same company stay visible, marked as updating.
    expect(screen.getAllByTestId("retail-catalog-item")).toHaveLength(2);
    expect(results()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Updating…")).toBeInTheDocument();
    // ...but nothing on them can be selected, bulk-selected, reprinted or extended.
    expect(screen.getByText("Bulk actions · 0 selected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select loaded products" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Select all matching" })).toBeDisabled();
    for (const name of ["Linen Jacket", "Cotton Tee"]) {
      expect(screen.getByLabelText(`Select variants of ${name}`)).toBeDisabled();
    }
    for (const reprint of screen.getAllByRole("button", { name: "Reprint label" })) expect(reprint).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();

    await act(async () => page.gates.filteredA.release());
    await waitFor(() => expect(screen.getAllByTestId("retail-catalog-item")).toHaveLength(1));
    await findCard("Linen Jacket");
    expect(screen.queryByTitle("Cotton Tee")).toBeNull();
    expect(results()).toHaveAttribute("aria-busy", "false");
    expect(screen.getByLabelText("Select variants of Linen Jacket")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Select loaded products" })).toBeEnabled();
  }, 30000);

  it("clears the old company's rows, totals, facets and bulk actions on a switch and ignores its late answer", async () => {
    const page = open();
    await findCard("Linen Jacket");
    expect(await within(overview()).findByText("18")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await waitFor(() => expect(colorOptions()).toEqual(["All colors", "Black", "Red", "White"]));
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("2 products found")).toBeInTheDocument();

    await filterProductToZara(page.user);
    await waitFor(() => expect(results()).toHaveAttribute("aria-busy", "true"));
    const companyARequests = page.api.callsTo("GET", "/api/retail/products-page").length;

    await page.switchCompany();

    // Immediately, before company B's catalog answers: nothing of company A's
    // catalog, totals, facets or bulk actions remains.
    expect(screen.queryAllByTestId("retail-catalog-item")).toHaveLength(0);
    for (const name of ["Linen Jacket", "Cotton Tee"]) expect(screen.queryByTitle(name)).toBeNull();
    expect(within(overview()).queryByText("18")).toBeNull();
    expect(within(overview()).queryByText("$1,234.50")).toBeNull();
    expect(screen.queryByText("2 products found")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    expect(colorOptions()).not.toContain("Black");
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("Bulk actions · 0 selected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select loaded products" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Select all matching" })).toBeDisabled();

    // Company B's own catalog, totals and facets load, with A's column rule dropped.
    await act(async () => page.gates.catalogB.release());
    await findCard("Wool Scarf");
    expect(await within(overview()).findByText("5")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    await waitFor(() => expect(colorOptions()).toEqual(["All colors", "Grey"]));
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.getByText("1 products found")).toBeInTheDocument());
    const companyBRequests = page.api.callsTo("GET", "/api/retail/products-page").slice(companyARequests);
    expect(companyBRequests.at(-1)?.query.get("headerFilters")).toBeNull();

    // Company A's filtered answer lands late and is ignored.
    await act(async () => page.gates.filteredA.release());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getAllByTestId("retail-catalog-item")).toHaveLength(1);
    expect(screen.queryByTitle("Linen Jacket")).toBeNull();
    expect(within(overview()).queryByText("18")).toBeNull();
    expect(screen.getByText("1 products found")).toBeInTheDocument();
    expect(screen.getByLabelText("Select variants of Wool Scarf")).toBeEnabled();
  }, 30000);
});
