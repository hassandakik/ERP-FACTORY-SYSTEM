import { fireEvent, screen } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { RetailInventoryOverview } from "@/pages/retail/RetailInventoryOverview";

describe("retail inventory overview", () => {
  it("shows only the stock and cost KPIs and preserves location selection", () => {
    const onLocation = vi.fn();
    render(
      <RetailInventoryOverview
        overview={{
          productCount: 30,
          variantCount: 27,
          stockUnits: 26,
          inventoryValue: 26,
          locations: [{ locationId: 2, stockUnits: 3, inventoryValue: 3 }],
        }}
        locations={[{ id: 2, code: "MHD", name: "MHD" }]}
        locationId=""
        onLocation={onLocation}
        loading={false}
        failed={false}
      />,
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
        ),
      }
    );
    expect(screen.queryByText("Active products")).toBeNull();
    expect(screen.queryByText("Active variants")).toBeNull();
    expect(screen.getByText("Stock units")).toBeTruthy();
    expect(screen.getByText("Inventory value (cost)")).toBeTruthy();
    expect(screen.getByText("26", { exact: true })).toBeTruthy();
    expect(screen.getAllByText("$26.00").length).toBe(2);
    const location = screen.getByRole("button", { name: /MHD.*3 units/ });
    fireEvent.click(location);
    expect(onLocation).toHaveBeenCalledWith("2");
  });
});
