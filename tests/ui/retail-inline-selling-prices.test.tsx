import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RetailInlineSellingPrices } from "@/pages/retail/RetailInlineSellingPrices";
import type { RetailProduct, RetailVariant } from "@/pages/retail/retailInventoryTypes";

const mocks = vi.hoisted(() => ({
  request: vi.fn(async () => new Response("{}")),
  invalidate: vi.fn(async () => undefined),
  toast: vi.fn(),
}));
vi.mock("@/lib/queryClient", () => ({ apiRequest: mocks.request, queryClient: { invalidateQueries: mocks.invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const variant = (id: number): RetailVariant => ({
  id, color: "Black", size: "M", barcode: "B" + id, sku: null, imageUrls: [],
  cost: 5, sellingPrice: 0, active: true, lowStockThreshold: 0, quantity: 1, stocks: [],
});
const product = (id: number): RetailProduct => ({
  id, code: "P" + id, name: "Jacket", category: "Jackets", imageUrls: [], active: true,
  brand: { id: 1, name: "Brand" }, variants: [variant(id)], availableColors: ["Black"], availableSizes: ["M"],
  totalQuantity: 1, minSellingPrice: 0, maxSellingPrice: 0,
});

describe("inline selling prices", () => {
  it("navigates with arrows, saves only on Enter, and advances to the next price", async () => {
    const a = product(1), b = product(2);
    render(<div data-retail-price-editor-scope>
      <RetailInlineSellingPrices companyKey={1} product={a} variants={a.variants} />
      <RetailInlineSellingPrices companyKey={1} product={b} variants={b.variants} />
    </div>);
    const [first, second] = screen.getAllByRole("textbox") as HTMLInputElement[];
    first.focus();
    fireEvent.change(first, { target: { value: "12.50" } });
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(second);
    expect(mocks.request).not.toHaveBeenCalled();
    fireEvent.keyDown(second, { key: "ArrowUp" });
    expect(document.activeElement).toBe(first);
    expect(first.value).toBe("12.50");
    fireEvent.keyDown(first, { key: "Enter" });
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("PATCH", "/api/retail/products/1", {
      updateSellingPrice: { variantId: 1, sellingPrice: 12.5, expectedSellingPrice: 0 },
    }));
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(mocks.invalidate).toHaveBeenCalledWith({ queryKey: ["retail-pos-items"] });
    fireEvent.change(second, { target: { value: "-1" } });
    fireEvent.keyDown(second, { key: "Enter" });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(second, { key: "Escape" });
    expect(second.value).toBe("0");
  });
});
