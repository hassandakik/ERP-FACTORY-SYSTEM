/**
 * Bales History and Master Bales are server-paged, so their column rules are
 * evaluated by the server: picking a facet value sends `headerFilters` with
 * the page-1 list request, facet values come from the same endpoint, and the
 * matching/unfiltered counts are the server's. The Bales History overview
 * cards keep the list without column rules.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import FactoryMasterBales from "@/pages/factory/bales-hub/FactoryMasterBales";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import { renderPage, type RenderedPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { BALES, baleRow, openHistory, pageOf, rows } from "./balesHistoryFixtures";

async function pickOnly(view: RenderedPage, trigger: string, dialog: string, value: string) {
  await view.user.click(await screen.findByTestId(trigger));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await view.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await view.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("Bales History column filters", () => {
  it("sends the status rule to the server before paging and keeps the overview cards", async () => {
    const sold = baleRow(2, { weightKg: "44.5", status: "SOLD" });
    const view = openHistory({
      api: (api) =>
        api.get(BALES, ({ query }) => {
          if (query.get("headerField") === "status") return { values: ["IN STOCK", "SOLD"], nextOffset: null };
          if (query.get("headerFilters")) return pageOf([sold], { unfilteredTotal: 6 });
          return pageOf(rows);
        }),
    });
    expect(await screen.findByTestId("badge-total-bales")).toHaveTextContent("5 bales");
    for (const field of ["reference", "product", "article", "quantity", "weight", "status"]) {
      expect(screen.getByTestId(`bales-history-filter-${field}`)).toBeInTheDocument();
    }

    await pickOnly(view, "bales-history-filter-status", "Status column filter", "SOLD");
    await waitFor(() => {
      const query = defined(view.api.callsTo("GET", BALES).at(-1), "the last bale list read").query;
      expect(query.get("headerField")).toBeNull();
      expect(JSON.parse(defined(query.get("headerFilters"), "the headerFilters parameter"))).toMatchObject({
        filters: { status: { mode: "include", values: ["SOLD"] } },
      });
      expect(query.get("page")).toBe("1");
    });
    expect(await screen.findByTestId("bales-history-filtered")).toHaveTextContent("Showing 1 of 6 bales.");
    // The overview still reads the unfiltered first page of the same toolbar result.
    expect(screen.getByTestId("badge-total-bales")).toHaveTextContent("5 bales");
    const facet = defined(
      view.api.callsTo("GET", BALES).find((call) => call.query.get("headerField") === "status"),
      "the Status facet read"
    );
    expect(facet.query.get("date")).toBe(new Date().toLocaleDateString("en-CA"));

    await view.user.click(within(screen.getByTestId("bales-history-filtered")).getByRole("button"));
    await waitFor(() => expect(screen.queryByTestId("bales-history-filtered")).toBeNull());
    expect(view.writes()).toEqual([]);
  });
});

const MASTERS = "/api/factory/master-bales";
const master = (id: number, over: Partial<MasterBaleRow> = {}): MasterBaleRow => ({
  id,
  referenceNumber: `MB-${id}`,
  productId: 7,
  productName: "Shirts",
  productCode: "SH",
  locationId: 3,
  locationName: "Main Yard",
  originalWeightKg: "500",
  allocatedWeightKg: "0",
  remainingWeightKg: "500",
  sackCount: 0,
  businessDate: "2026-11-02",
  notes: null,
  ...over,
});

describe("Master Bales column filters", () => {
  it("sends the status rule with page 1 and shows the server's matching count", async () => {
    const partial = master(2, { allocatedWeightKg: "100", remainingWeightKg: "400", sackCount: 3 });
    const view = renderPage(<FactoryMasterBales companyId={1} />, {
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (api) => {
        api.get(`${MASTERS}/options`, { products: [], locations: [], canManage: false });
        api.get(MASTERS, ({ query }) => {
          if (query.get("headerField") === "status") return { values: ["Available", "In progress"], nextOffset: null };
          if (query.get("headerFilters"))
            return { rows: [partial], page: 1, hasMore: false, matchingRows: 1, totalRows: 2 };
          return { rows: [master(1), partial], page: 1, hasMore: false };
        });
      },
    });
    expect(await screen.findByText("MB-1")).toBeInTheDocument();
    await pickOnly(view, "master-bales-filter-status", "Status column filter", "In progress");
    await waitFor(() => {
      const query = defined(view.api.callsTo("GET", MASTERS).at(-1), "the last master bale read").query;
      expect(JSON.parse(defined(query.get("headerFilters"), "the headerFilters parameter"))).toMatchObject({
        filters: { status: { mode: "include", values: ["In progress"] } },
      });
      expect(query.get("page")).toBe("1");
      expect(query.get("expectedCompanyId")).toBe("1");
    });
    expect(await screen.findByTestId("master-bales-filtered")).toHaveTextContent("Showing 1 of 2 master bales.");
    expect(screen.queryByText("MB-1")).toBeNull();
    expect(screen.getByText("MB-2")).toBeInTheDocument();
    expect(view.writes()).toEqual([]);
  });
});
