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
  const openMovement = vi.fn();
  const navigate = vi.fn();
  const setSelectedRowIndex = vi.fn();
  render(
    <InventoryTable
      openMovement={stockQueryEnabled ? openMovement : undefined}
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
  return { openMovement, navigate, setSelectedRowIndex, link: screen.getByTestId("link-item-desktop-42") };
}

describe("location inventory item navigation", () => {
  it("opens movement for the selected item without navigating", () => {
    const { link, navigate, setSelectedRowIndex, openMovement } = renderTable(true);
    fireEvent.click(link);
    expect(openMovement).toHaveBeenCalledWith(item);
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
