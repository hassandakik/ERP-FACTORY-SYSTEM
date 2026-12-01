import { fireEvent, render, screen } from "@testing-library/react";
import { InventoryTable } from "@/pages/location-inventory/InventoryTable";
import type { InventoryItem } from "@/pages/location-inventory/locationInventoryTypes";

vi.mock("@/components/ui/mobile-card-table", () => ({
  useMobileCardTable: () => ({ tableProps: {} }),
}));

const item: InventoryItem = {
  inventoryId: 1,
  locationId: 17,
  stockItemId: 42,
  quantity: "4",
  averageRate: "30",
  totalValue: "120",
  stockItemCode: "HMD-42",
  stockItemName: "HMD BABY BLANKET 40KG",
  stockItemUom: "BL",
  stockGroupId: 1,
  stockGroupName: "HMD",
  stockGroupCode: "HMD",
  stockItemActive: true,
};

function renderTable(stockQueryEnabled?: boolean) {
  const navigate = vi.fn();
  const setSelectedRowIndex = vi.fn();
  render(
    <InventoryTable
      stockQueryEnabled={stockQueryEnabled}
      filteredStockItems={[item]}
      showMovement={false}
      openingInventoryMap={new Map()}
      selectedRowIndex={0}
      setSelectedRowIndex={setSelectedRowIndex}
      navigate={navigate}
      formatAmount={(amount) => String(amount)}
      canViewCost
      itemSearchTerm=""
      inventory={[item]}
      selectedGroup={null}
    />
  );
  return { navigate, setSelectedRowIndex, link: screen.getByTestId("link-item-desktop-42") };
}

describe("location inventory item navigation", () => {
  it("links directly to the selected stock item in a separate safe tab", () => {
    const { link, navigate, setSelectedRowIndex } = renderTable(true);
    expect(link).toHaveAttribute("href", "/stock-query/42");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // Suppress jsdom's default browser navigation without affecting React's handler.
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(link);
    expect(navigate).not.toHaveBeenCalled();
    expect(setSelectedRowIndex).not.toHaveBeenCalled();
  });

  it.each([false, undefined])("preserves location history for restricted access (%s)", (enabled) => {
    const { link, navigate, setSelectedRowIndex } = renderTable(enabled);
    expect(link).toHaveAttribute("href", "/locations/17/stock-items/42/history");
    expect(link).not.toHaveAttribute("target");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith("/locations/17/stock-items/42/history");
    expect(setSelectedRowIndex).not.toHaveBeenCalled();
  });
});
