import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRetailCompanyReset } from "./useRetailCompanyReset";
import { useRetailInventoryFilterState, useRetailInventorySelectionState } from "./useRetailInventoryFilterState";

afterEach(() => window.history.replaceState(null, "", "/"));

/** The inventory filters, opened from a Low stock link while `company` is selected. */
function openFromLowStockLink(company: number) {
  window.history.replaceState(null, "", "/retail/inventory?stock=low&location=4");
  const setDebouncedSearch = vi.fn();
  return renderHook(
    ({ company: companyKey }) => {
      const { filters } = useRetailInventoryFilterState();
      const selection = useRetailInventorySelectionState();
      useRetailCompanyReset(companyKey, filters, selection, setDebouncedSearch);
      return { filters, selection };
    },
    { initialProps: { company } }
  );
}

describe("useRetailCompanyReset", () => {
  it("keeps the link's filters when the company finishes loading after the page opens", () => {
    const { result, rerender } = openFromLowStockLink(0);
    rerender({ company: 1 });
    expect(result.current.filters).toMatchObject({ stockStatus: "low", locationId: "4" });
  });

  it("clears the filters and the label selection on a switch to another company", () => {
    const { result, rerender } = openFromLowStockLink(1);
    act(() => result.current.selection.setSelected(new Set([7])));
    rerender({ company: 2 });
    expect(result.current.filters).toMatchObject({ stockStatus: "in", locationId: "" });
    expect(result.current.selection.selected.size).toBe(0);
  });

  it("still clears them when the new company arrives after a loading gap, but not on the way back", () => {
    const { result, rerender } = openFromLowStockLink(1);
    rerender({ company: 0 });
    rerender({ company: 1 });
    expect(result.current.filters.stockStatus).toBe("low");
    rerender({ company: 0 });
    rerender({ company: 2 });
    expect(result.current.filters.stockStatus).toBe("in");
  });
});
