import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { StockTransferChargeCostPreview } from "@/pages/stock-transfer-order/StockTransferChargeCostPreview";

const { get, costFields } = vi.hoisted(() => ({ get: vi.fn(), costFields: vi.fn() }));
vi.mock("@/lib/api/request", () => ({ apiGet: get }));
vi.mock("@/hooks/useErpCostFields", () => ({ useErpCostFields: costFields }));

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

function view(overrides: Partial<typeof model> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StockTransferChargeCostPreview model={{ ...model, ...overrides }} totalUsd={500} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  costFields.mockReset().mockReturnValue([]);
  get.mockReset().mockResolvedValue({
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
  });
});

it("reads scoped locations and displays separate original, receipt and weighted destination values", async () => {
  view();
  const section = await screen.findByRole("region", { name: "Destination cost preview" });
  expect(within(section).getByText("$30.00")).toBeInTheDocument();
  expect(within(section).getByText("$32.50")).toBeInTheDocument();
  expect(within(section).getByText("$25.00")).toBeInTheDocument();
  expect(get).toHaveBeenCalledWith(
    "/api/location-summary",
    expect.objectContaining({
      query: { locationIds: "10,20" },
      cache: "no-store",
    })
  );
});

it("neither reads nor presents costs when stock rates are hidden", () => {
  costFields.mockReturnValue(["stock_rates"]);
  view();
  expect(get).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Destination cost preview" })).toBeNull();
});

it("does not recalculate saved transfers as though they had not already moved", () => {
  view({ editVoucherId: 25 });
  expect(get).not.toHaveBeenCalled();
});

it("does not treat kilograms as bales", () => {
  view({ orderItems: model.orderItems.map((row) => ({ ...row, uom: "KG" })) });
  expect(screen.getByText("Per-bale charges cannot be allocated to non-bale items.")).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});
