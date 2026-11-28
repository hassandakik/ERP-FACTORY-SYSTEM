import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailErpPosItemPicker, RetailErpPosSaleGrid } from "@/pages/pos/RetailErpPosWorkspace";
import { RetailLineAdjustDialog } from "@/pages/pos/RetailLineAdjustDialog";
import type { CartLine } from "@/pages/pos/retailPosTypes";

vi.mock("@/pages/pos/RetailCameraScanner", () => ({ RetailCameraScanner: () => null }));

const line: CartLine = {
  variantId: 1, productId: 1, code: "P1", name: "In stock shirt",
  brand: "Brand", imageUrls: [], color: "Black", size: "M", sku: "P1-M",
  barcode: "100001", price: 15, quantity: 2, cartQuantity: 1,
};

describe("Simplified Retail POS", () => {
  it("opens a sale-specific price override directly from the rate column", () => {
    const onRateAdjust = vi.fn();
    render(<RetailErpPosSaleGrid
      cart={[line]} pricingLines={[]} units={1} total={15}
      onDecrease={vi.fn()} onIncrease={vi.fn()} onAdjust={vi.fn()}
      onRateAdjust={onRateAdjust} onRemove={vi.fn()}
    />);
    fireEvent.click(screen.getByRole("button", { name: "Edit rate for In stock shirt" }));
    expect(onRateAdjust).toHaveBeenCalledWith(line);
  });

  it("prefills the current unit price and applies an override without changing the catalog price", () => {
    const onApply = vi.fn();
    render(<RetailLineAdjustDialog line={line} initialMode="override" onApply={onApply} onClose={vi.fn()} />);
    const value = screen.getByTestId("retail-line-adjust-value") as HTMLInputElement;
    const apply = screen.getByTestId("retail-line-adjust-apply") as HTMLButtonElement;
    expect(value.value).toBe("15");
    fireEvent.change(value, { target: { value: "12" } });
    expect(apply.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("retail-line-adjust-reason"), { target: { value: "Agreed rate" } });
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith(line, {
      priceOverride: 12, discountType: "none", discountValue: 0, discountReason: "Agreed rate",
    });
    expect(line.price).toBe(15);
  });

  it("does not show zero or negative stock in the sidebar, even if returned by a cached response", () => {
    const onPick = vi.fn();
    const empty = { ...line, variantId: 2, name: "Empty shirt", quantity: 0 };
    const negative = { ...line, variantId: 3, name: "Negative shirt", quantity: -1 };
    const { rerender } = render(<RetailErpPosItemPicker
      items={[line, empty, negative]} searchText="" onSearchChange={vi.fn()}
      onBarcodeSubmit={vi.fn()} onPick={onPick} scanInputRef={createRef<HTMLInputElement>()}
      loading={false} hasLocation lastScan={null}
    />);
    expect(screen.queryByText("Empty shirt")).toBeNull();
    expect(screen.queryByText("Negative shirt")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add In stock shirt, Black, size M to sale" }));
    expect(onPick).toHaveBeenCalledWith(line);
    rerender(<RetailErpPosItemPicker
      items={[empty]} searchText="" onSearchChange={vi.fn()}
      onBarcodeSubmit={vi.fn()} onPick={onPick} scanInputRef={createRef<HTMLInputElement>()}
      loading={false} hasLocation lastScan={null}
    />);
    expect(screen.getByText("No matching retail variants.")).toBeTruthy();
  });
});
