/**
 * The Daily Stock Summary splits the day's rows into produced bales, garbage
 * and wipers, and shows each count and weight in its own card.
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DailyStockSummaryView, summarizeDailyStockRows } from "@/pages/factory/bale-stock-entry/DailyStockSummaryView";
import { formatDailyNum } from "@/pages/factory/bale-stock-entry/DailyStockSummary";

afterEach(cleanup);

describe("Daily Stock Summary", () => {
  it("totals produced bales apart from garbage and wipers", () => {
    const totals = summarizeDailyStockRows([
      { category: "Cream", count: "3", totalKg: "120.5" },
      { category: "Number 1", count: 2, totalKg: 80 },
      { category: " Garbage ", count: 1, totalKg: "15.25" },
      { category: "wipers", count: "4", totalKg: "40" },
      { category: null, count: null, totalKg: null },
    ]);
    expect(totals).toEqual({
      totalQty: 5,
      totalKg: 200.5,
      garbageQty: 1,
      garbageKg: 15.25,
      wipersQty: 4,
      wipersKg: 40,
    });
  });

  it("renders each card's count and weight", () => {
    render(
      <DailyStockSummaryView
        isToday
        totals={{ totalQty: 5, totalKg: 200.5, garbageQty: 1, garbageKg: 15.25, wipersQty: 4, wipersKg: 40 }}
        t={(key) => `t:${key}`}
      />
    );
    expect(screen.getByRole("region", { name: "Today's factory production" })).toBeInTheDocument();
    expect(screen.getByTestId("text-entry-today-qty")).toHaveTextContent("5");
    expect(screen.getByTestId("text-entry-today-kg")).toHaveTextContent("200.5 KG");
    expect(screen.getByTestId("text-entry-today-garbage-qty")).toHaveTextContent("1");
    expect(screen.getByTestId("text-entry-today-garbage-kg")).toHaveTextContent("15.25 KG");
    expect(screen.getByTestId("text-entry-today-wipers-qty")).toHaveTextContent("4");
    expect(screen.getByTestId("text-entry-today-wipers-kg")).toHaveTextContent("40 KG");
    expect(screen.getAllByText("t:totalWeight")).toHaveLength(3);
    expect(screen.getByText("t:producedBales")).toBeInTheDocument();
  });

  it("formats whole and fractional weights without trailing zeros", () => {
    expect(formatDailyNum(0)).toBe("0");
    expect(formatDailyNum(12)).toBe("12");
    expect(formatDailyNum(12.3456)).toBe("12.346");
  });
});
