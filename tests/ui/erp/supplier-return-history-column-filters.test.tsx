/**
 * The supplier-return history sends column rules to the server, which applies
 * them before its 200-batch cap. The table shows the matching batches and the
 * status line the server's counts; credit and inventory amounts are never
 * rule fields, and clearing the rules restores the newest batches.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import FactorySupplierReturns from "@/pages/factory/supplier-returns/FactorySupplierReturns";
import { renderPage, type RenderedPage } from "../pageHarness";

const HISTORY = "/api/erp/supplier-returns/history";
const batch = (id: number, fileName: string | null, createdBy: string) => ({
  id,
  returnDate: "2026-12-01",
  fileName,
  reason: "Damaged",
  createdBy,
  totalQty: "3.000",
  supplierCreditUsd: "100.00",
  inventoryReductionUsd: "90.00",
  lineCount: 1,
});

async function pickOnly(view: RenderedPage, trigger: string, dialog: string, value: string) {
  await view.user.click(await screen.findByTestId(trigger));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await view.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await view.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("Supplier return history column filters", () => {
  it("lists the server's matching batches before the 200-batch cap", async () => {
    const view = renderPage(<FactorySupplierReturns />, {
      appMode: "erp",
      route: "/supplier-returns",
      api: (api) => {
        api.get("/api/erp/supplier-returns/suppliers", { rows: [] });
        api.get(HISTORY, ({ query }) => {
          if (query.get("headerField") === "by") return { values: ["Omar", "Rana"], nextOffset: null };
          if (query.get("headerFilters")) return { rows: [batch(1, null, "Rana")], total: 1, unfilteredTotal: 201 };
          return { rows: [batch(3, "returns-3.xlsx", "Omar"), batch(2, "returns-2.xlsx", "Omar")] };
        });
      },
    });
    expect(await screen.findByTestId("supplier-return-batch-3")).toBeInTheDocument();
    for (const field of ["batch", "date", "file", "reason", "by", "lines", "bales"]) {
      expect(screen.getByTestId(`supplier-return-history-filter-${field}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId("supplier-return-history-filter-supplierCredit")).toBeNull();

    await pickOnly(view, "supplier-return-history-filter-by", "By column filter", "Rana");
    expect(await screen.findByTestId("supplier-return-batch-1")).toBeInTheDocument();
    expect(screen.queryByTestId("supplier-return-batch-3")).toBeNull();
    expect(screen.getByTestId("supplier-return-history-filtered")).toHaveTextContent("1 of 201 batches match.");
    const sent = view.api
      .callsTo("GET", HISTORY)
      .map((call) => call.query)
      .find((query) => query.get("headerFilters") && !query.get("headerField"));
    expect(
      JSON.parse(defined(defined(sent, "filtered history read").get("headerFilters"), "headerFilters"))
    ).toMatchObject({
      filters: { by: { mode: "include", values: ["Rana"] } },
    });

    await view.user.click(within(screen.getByTestId("supplier-return-history-filtered")).getByRole("button"));
    await waitFor(() => expect(screen.getByTestId("supplier-return-batch-3")).toBeInTheDocument());
    expect(view.writes()).toEqual([]);
  });
});
