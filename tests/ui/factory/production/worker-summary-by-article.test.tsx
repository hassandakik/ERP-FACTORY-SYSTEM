// Production comparison: bales per worker and article over two periods.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  WorkerSummaryHover,
  buildWorkerSummaryByArticle,
} from "@/pages/factory/productioncomparison/components/WorkerSummaryHover";
import type { ProductRow } from "@/pages/factory/productioncomparison/types";

const product = (articleCode: string, workers?: unknown) =>
  ({ articleCode, productName: articleCode, categoryName: "A", qty: 0, totalWeightKg: 0, workers }) as ProductRow;

describe("Production comparison worker summary", () => {
  it("adds each worker's bales over both periods, most first, then by name", () => {
    const summary = buildWorkerSummaryByArticle(
      [
        product("JKT", [
          { id: 1, name: "Karim", qty: 3 },
          { id: null, name: "Zed", qty: 1 },
          { id: null, name: "  ", qty: 9 },
        ]),
      ],
      [
        product("JKT", [
          { id: 1, name: "Karim", qty: 2 },
          { id: null, name: "zed" },
          { id: 2, name: "Amal", qty: 1 },
        ]),
        product("SHT"),
      ]
    );
    expect(summary.get("JKT")).toEqual([
      { name: "Karim", aQty: 3, bQty: 2, total: 5 },
      { name: "Amal", aQty: 0, bQty: 1, total: 1 },
      { name: "Zed", aQty: 1, bQty: 0, total: 1 },
    ]);
    expect(summary.get("SHT")).toEqual([]);
  });

  it("shows a dash without workers and counts several", () => {
    const { rerender } = render(<WorkerSummaryHover workers={[]} labelA="A" labelB="B" />);
    expect(screen.getByText("—")).toBeInTheDocument();
    const workers = [
      { name: "Karim", aQty: 3, bQty: 2, total: 5 },
      { name: "Amal", aQty: 0, bQty: 1, total: 1 },
    ];
    rerender(<WorkerSummaryHover workers={workers} labelA="A" labelB="B" />);
    fireEvent.click(screen.getByRole("button", { name: /2 workers/ }));
    expect(screen.getByText("5 bales")).toBeInTheDocument();
    expect(screen.getByText("1 bale")).toBeInTheDocument();
  });
});
