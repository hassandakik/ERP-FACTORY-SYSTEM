import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { CompanyContext } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import type { ComponentProps } from "react";
import { StockTransferChargeCostPreview } from "@/pages/stock-transfer-order/StockTransferChargeCostPreview";

const fetchSummary = vi.fn();

const model: ComponentProps<typeof StockTransferChargeCostPreview>["model"] = {
  selectedCompany: { id: 1, code: "ERP", name: "ERP", active: true, role: "Owner", companyType: "erp" },
  locations: [
    { id: 10, code: "SRC", name: "Source" },
    { id: 20, code: "DST", name: "Destination" },
  ],
  destinationLocationId: 20,
  editVoucherId: null,
  hasDraft: false,
  orderItems: [
    {
      stockItemId: 1,
      stockItemCode: "EG001",
      stockItemName: "One",
      uom: "BL",
      sourceLocationId: 10,
      sourceLocationName: "Source",
      quantity: 200,
      availableQty: 200,
      rate: 30,
    },
  ],
};

function view(overrides: Partial<typeof model> = {}, hiddenErpCostFields: string[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const company = model.selectedCompany;
  client.setQueryData(erpPageAccessQueryOptions(company?.id, true).queryKey, { hiddenErpCostFields });
  return render(
    <CompanyContext.Provider
      value={{
        selectedCompany: company,
        companies: company ? [company] : [],
        isLoading: false,
        isCheckingCompanySession: false,
        error: null,
        selectCompany: async () => false,
      }}
    >
      <QueryClientProvider client={client}>
        <StockTransferChargeCostPreview model={{ ...model, ...overrides }} totalUsd={500} />
      </QueryClientProvider>
    </CompanyContext.Provider>
  );
}

beforeEach(() => {
  fetchSummary.mockReset().mockImplementation(async () =>
    Response.json({
      stockGroups: [
        {
          id: 1,
          items: [
            {
              id: 1,
              locationData: {
                10: { quantity: 200, rate: 30, value: 6000 },
                20: { quantity: 100, rate: 10, value: 1000 },
              },
            },
          ],
        },
      ],
    })
  );
  vi.stubGlobal("fetch", fetchSummary);
});

afterEach(() => vi.unstubAllGlobals());

it("reads scoped locations and displays separate original, receipt and weighted destination values", async () => {
  view();
  const section = await screen.findByRole("region", { name: "Destination cost preview" });
  expect(within(section).getByText("$30.00")).toBeInTheDocument();
  expect(within(section).getByText("$32.50")).toBeInTheDocument();
  expect(within(section).getByText("$25.00")).toBeInTheDocument();
  expect(fetchSummary).toHaveBeenCalledWith(
    "/api/location-summary?locationIds=10%2C20",
    expect.objectContaining({
      cache: "no-store",
    })
  );
});

it("neither reads nor presents costs when stock rates are hidden", () => {
  view({}, ["stock_rates"]);
  expect(fetchSummary).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Destination cost preview" })).toBeNull();
});

it("does not recalculate saved transfers as though they had not already moved", () => {
  view({ editVoucherId: 25 });
  expect(fetchSummary).not.toHaveBeenCalled();
});

it("does not treat kilograms as bales", () => {
  view({ orderItems: model.orderItems.map((row) => ({ ...row, uom: "KG" })) });
  expect(screen.getByText("Per-bale charges cannot be allocated to non-bale items.")).toBeInTheDocument();
  expect(fetchSummary).not.toHaveBeenCalled();
});
