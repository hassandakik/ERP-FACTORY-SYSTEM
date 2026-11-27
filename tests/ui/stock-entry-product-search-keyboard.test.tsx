import { createRef } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FactoryBaleProduct } from "@shared/schema";
import { StockEntryScanner } from "@/pages/factory/bale-stock-entry/StockEntryScanner";
import { stockEntryProductMatchesSearch } from "@/pages/factory/bale-stock-entry/stockEntryProductSearch";

vi.mock("@/components/MobileBarcodeScanner", () => ({
  MobileBarcodeScanner: () => null,
}));

afterEach(cleanup);

describe("stock entry product search", () => {
  it("preserves typed slash abbreviations without matching ordinary double letters", () => {
    const products = [
      { name: "BRASSIERS 40KG" },
      { name: "LADY DRESS CREME 25KG" },
      { name: "LADY S/S SHIRT 25KG" },
      { name: "MEN S / S POLO 45KG" },
      { name: "MAN L/S SHIRT 45KG" },
    ];
    expect(products.filter((p) => stockEntryProductMatchesSearch(p, "s/s"))).toEqual(products.slice(2, 4));
    expect(products.filter((p) => stockEntryProductMatchesSearch(p, "L/S"))).toEqual([products[4]]);
    expect(stockEntryProductMatchesSearch({ name: "T-SHIRT 25KG" }, "tshirt")).toBe(true);
    expect(stockEntryProductMatchesSearch({ articleCode: "HMD-11014" }, "hmd11014")).toBe(true);
    expect(stockEntryProductMatchesSearch({ nameAr: "كِيس كريمى" }, "كيس كريمي")).toBe(true);
  });

  it("does not return every product for a slash with no letters", () => {
    expect(stockEntryProductMatchesSearch({ name: "DRESS" }, "/")).toBe(false);
    expect(stockEntryProductMatchesSearch({ name: "S/S SHIRT" }, "/")).toBe(true);
  });
});

function scannerProps(products: FactoryBaleProduct[]) {
  return {
    scanRef: createRef<HTMLInputElement>(),
    scanInput: "s/s",
    onScanInputChange: vi.fn(),
    onScanKeyDown: vi.fn(),
    onCameraScan: vi.fn(),
    scanError: "",
    showDropdown: true,
    filteredProducts: products,
    onSelectProduct: vi.fn(),
  };
}

describe("stock entry keyboard navigation", () => {
  const products = Array.from({ length: 5 }, (_, index) => ({
    id: index + 1,
    name: `S/S SHIRT ${index + 1}`,
    code: `A${index + 1}`,
  })) as FactoryBaleProduct[];

  it("retains the highlighted product across refreshed results and scrolls to the last row", () => {
    const props = scannerProps(products);
    const { rerender } = render(<StockEntryScanner {...props} />);
    const input = screen.getByRole("combobox");
    const list = screen.getByRole("listbox");
    Object.defineProperty(list, "clientHeight", { value: 60 });
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 300, 60));
    const options = within(list).getAllByRole("option");
    options.forEach((option, index) => {
      vi.spyOn(option, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, index * 30 - list.scrollTop, 300, 30)
      );
    });

    for (let i = 0; i < 3; i++) fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", options[2].id);
    expect(list.scrollTop).toBe(30);

    rerender(<StockEntryScanner {...props} filteredProducts={[...products]} />);
    expect(input).toHaveAttribute("aria-activedescendant", options[2].id);
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: "ArrowDown", repeat: true });
    expect(input).toHaveAttribute("aria-activedescendant", options[4].id);
    expect(list.scrollTop).toBe(90);

    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: "ArrowUp", repeat: true });
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    expect(list.scrollTop).toBe(0);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onSelectProduct).toHaveBeenCalledOnce();
    expect(props.onSelectProduct).toHaveBeenCalledWith(products[1]);
  });

  it("clears selection and returns to the first result when the query changes", () => {
    const props = scannerProps(products);
    const { rerender } = render(<StockEntryScanner {...props} />);
    const input = screen.getByRole("combobox");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    rerender(<StockEntryScanner {...props} scanInput="shirt" filteredProducts={products.slice(2)} />);
    expect(input).not.toHaveAttribute("aria-activedescendant");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", "factory-product-option-3");
  });

  it("selects an exact article code ahead of partial matches when no row is highlighted", () => {
    const matches = [
      { id: 1, name: "SHIRT", code: "A1234", articleCode: "A1234" },
      { id: 2, name: "DRESS", code: "A123", articleCode: "A123" },
    ] as FactoryBaleProduct[];
    const props = scannerProps(matches);
    render(<StockEntryScanner {...props} scanInput="A123" />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(props.onSelectProduct).toHaveBeenCalledWith(matches[1]);
  });
});
