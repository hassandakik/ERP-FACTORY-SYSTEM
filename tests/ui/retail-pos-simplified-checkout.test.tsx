import { createRef } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailErpPosItemPicker, RetailErpPosSaleGrid } from "@/pages/pos/RetailErpPosWorkspace";
import { RetailLineAdjustDialog } from "@/pages/pos/RetailLineAdjustDialog";
import type { CartLine } from "@/pages/pos/retailPosTypes";
import { addRetailCartItem, retailCartWithinStock, useRetailCartState } from "@/pages/pos/useRetailCartState";

vi.mock("@/pages/pos/RetailCameraScanner", () => ({ RetailCameraScanner: () => null }));

const line: CartLine = {
  variantId: 1,
  productId: 1,
  code: "P1",
  name: "In stock shirt",
  brand: "Brand",
  category: "Tops",
  imageUrls: [],
  color: "Black",
  size: "M",
  sku: "P1-M",
  barcode: "100001",
  price: 15,
  quantity: 2,
  cartQuantity: 1,
};

describe("Simplified Retail POS", () => {
  it("caps rapid consecutive additions even before React rerenders", () => {
    const { result } = renderHook(() => useRetailCartState());
    const item = { ...line, quantity: 1 };
    act(() => {
      expect(result.current.addCartItem(item).status).toBe("added");
      expect(result.current.addCartItem(item).status).toBe("out");
      expect(result.current.addCartItem(item).status).toBe("out");
    });
    expect(result.current.cart[0].cartQuantity).toBe(1);
    act(() => {
      result.current.setCart([]);
      expect(result.current.addCartItem(item).status).toBe("added");
    });
    expect(result.current.cart[0].cartQuantity).toBe(1);
  });

  it("blocks stale picker stock and detects a fresh scan of reduced stock", () => {
    const initial = addRetailCartItem([], { ...line, quantity: 1 });
    expect(initial.outcome.status).toBe("added");
    expect(addRetailCartItem(initial.cart, { ...line, quantity: 4 }).outcome.status).toBe("out");
    const reduced = addRetailCartItem(initial.cart, { ...line, quantity: 0 }, 1, true);
    expect(reduced.outcome.status).toBe("out");
    expect(retailCartWithinStock(reduced.cart)).toBe(false);
    expect(addRetailCartItem(reduced.cart, line).outcome.status).toBe("out");
    const restocked = addRetailCartItem(reduced.cart, { ...line, quantity: 3 }, 1, true);
    expect(restocked.outcome.status).toBe("added");
    expect(restocked.cart[0].cartQuantity).toBe(2);
    expect(addRetailCartItem([], { ...line, quantity: 0 }).outcome.status).toBe("out");
  });

  it("disables the plus button at available stock and shows compact variant details", () => {
    const onIncrease = vi.fn();
    render(
      <RetailErpPosSaleGrid
        cart={[{ ...line, quantity: 1 }]}
        pricingLines={[]}
        units={1}
        total={15}
        onQuantityChange={vi.fn()}
        onDecrease={vi.fn()}
        onIncrease={onIncrease}
        onAdjust={vi.fn()}
        onRateAdjust={vi.fn()}
        onRemove={vi.fn()}
      />
    );
    expect(screen.queryByText(line.name)).toBeNull();
    expect(screen.getByText("Brand · Tops")).toBeTruthy();
    expect(screen.getByText("Black / M")).toBeTruthy();
    expect(screen.getByText("100001")).toBeTruthy();
    const plus = screen.getByRole("button", { name: "Increase In stock shirt quantity" }) as HTMLButtonElement;
    expect(plus.disabled).toBe(true);
    fireEvent.click(plus);
    expect(onIncrease).not.toHaveBeenCalled();
  });

  it("disables an exhausted sidebar variant and restores availability when removed", () => {
    const item = { ...line, quantity: 1 };
    const props = {
      items: [item],
      searchText: "",
      onSearchChange: vi.fn(),
      onBarcodeSubmit: vi.fn(),
      onPick: vi.fn(),
      scanInputRef: createRef<HTMLInputElement>(),
      loading: false,
      hasLocation: true,
      lastScan: null,
    };
    const { rerender } = render(<RetailErpPosItemPicker {...props} cart={[item]} />);
    const pick = screen.getByRole("button", { name: "Add In stock shirt, Black, size M to sale" }) as HTMLButtonElement;
    expect(pick.disabled).toBe(true);
    expect(screen.getByText("All in cart")).toBeTruthy();
    expect(screen.queryByText(line.name)).toBeNull();
    fireEvent.click(pick);
    expect(props.onPick).not.toHaveBeenCalled();
    rerender(<RetailErpPosItemPicker {...props} cart={[]} />);
    expect(pick.disabled).toBe(false);
    expect(screen.getByText("Available 1")).toBeTruthy();
    fireEvent.click(pick);
    expect(props.onPick).toHaveBeenCalledWith(item);
  });

  it("edits the rate inline and discards invalid or cancelled changes", () => {
    const onRateAdjust = vi.fn();
    render(
      <RetailErpPosSaleGrid
        cart={[line]}
        pricingLines={[]}
        units={1}
        total={15}
        onQuantityChange={vi.fn()}
        onDecrease={vi.fn()}
        onIncrease={vi.fn()}
        onAdjust={vi.fn()}
        onRateAdjust={onRateAdjust}
        onRemove={vi.fn()}
      />
    );
    const rate = screen.getByRole("textbox", { name: "Edit rate for In stock shirt" });
    fireEvent.change(rate, { target: { value: "0" } });
    fireEvent.blur(rate);
    fireEvent.change(rate, { target: { value: "12" } });
    fireEvent.keyDown(rate, { key: "Escape" });
    fireEvent.blur(rate);
    expect(onRateAdjust).not.toHaveBeenCalled();
    fireEvent.change(rate, { target: { value: "12,50" } });
    fireEvent.blur(rate);
    expect(onRateAdjust).toHaveBeenCalledWith(line, 12.5, false);
  });

  it("prefills the current unit price and applies an override without changing the catalog price", async () => {
    const onApply = vi.fn();
    render(<RetailLineAdjustDialog line={line} initialMode="override" onApply={onApply} onClose={vi.fn()} />);
    const value = screen.getByTestId("retail-line-adjust-value") as HTMLInputElement;
    const apply = screen.getByTestId("retail-line-adjust-apply") as HTMLButtonElement;
    expect(value.value).toBe("15");
    fireEvent.change(value, { target: { value: "12" } });
    await waitFor(() => expect(apply.disabled).toBe(false));
    expect(screen.queryByTestId("retail-line-adjust-reason")).toBeNull();
    fireEvent.click(apply);
    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith(line, {
        priceOverride: 12,
        discountType: "none",
        discountValue: 0,
        discountReason: null,
      })
    );
    expect(line.price).toBe(15);
  });

  it("does not show zero or negative stock in the sidebar, even if returned by a cached response", () => {
    const onPick = vi.fn();
    const empty = { ...line, variantId: 2, name: "Empty shirt", quantity: 0 };
    const negative = { ...line, variantId: 3, name: "Negative shirt", quantity: -1 };
    const { rerender } = render(
      <RetailErpPosItemPicker
        items={[line, empty, negative]}
        searchText=""
        onSearchChange={vi.fn()}
        onBarcodeSubmit={vi.fn()}
        onPick={onPick}
        scanInputRef={createRef<HTMLInputElement>()}
        loading={false}
        hasLocation
        lastScan={null}
      />
    );
    expect(screen.queryByText("Empty shirt")).toBeNull();
    expect(screen.queryByText("Negative shirt")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add In stock shirt, Black, size M to sale" }));
    expect(onPick).toHaveBeenCalledWith(line);
    rerender(
      <RetailErpPosItemPicker
        items={[empty]}
        searchText=""
        onSearchChange={vi.fn()}
        onBarcodeSubmit={vi.fn()}
        onPick={onPick}
        scanInputRef={createRef<HTMLInputElement>()}
        loading={false}
        hasLocation
        lastScan={null}
      />
    );
    expect(screen.getByText("No matching retail variants.")).toBeTruthy();
  });
});
