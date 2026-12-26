import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useKnownStockGroups } from "@/pages/item-market-analysis/useKnownStockGroups";

type Props = { loaded: string[] | undefined; companyId: number };

describe("stock groups while the report reloads", () => {
  it("stay listed for the same company, and never carry over to another", () => {
    const { result, rerender } = renderHook(({ loaded, companyId }: Props) => useKnownStockGroups(loaded, companyId), {
      initialProps: { loaded: undefined, companyId: 1 } as Props,
    });
    expect(result.current).toEqual([]);
    rerender({ loaded: ["Tops", "Shoes"], companyId: 1 });
    rerender({ loaded: undefined, companyId: 1 });
    expect(result.current).toEqual(["Tops", "Shoes"]);
    rerender({ loaded: undefined, companyId: 2 });
    expect(result.current).toEqual([]);
    rerender({ loaded: ["Bags"], companyId: 2 });
    expect(result.current).toEqual(["Bags"]);
  });
});
