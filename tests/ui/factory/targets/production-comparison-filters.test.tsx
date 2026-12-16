/**
 * Production Comparison filters and supplier mix: category, grade and product
 * search narrow the matrix and every total, the worker filter re-asks the
 * server with `workerIds`, and the raw-material-by-supplier table shows kg,
 * cost, rate and change per supplier and exports exactly those rows as CSV.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { A_FROM, A_TO, periodA, periodB } from "./productionComparisonFixtures";
import {
  cellsOf,
  chooseNovemberVsOctober,
  mountComparison,
  reportQueries,
  statSub,
  statValue,
} from "./productionComparisonPage";

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn<(file: Blob, name: string) => void>() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

async function pick(page: ReturnType<typeof mountComparison>, trigger: string, option: string) {
  await page.user.click(screen.getByRole("button", { name: trigger }));
  await page.user.click(await screen.findByRole("option", { name: option }));
  await page.user.keyboard("{Escape}");
}

function supplierTable(): HTMLElement {
  const section = screen
    .getByRole("heading", { name: "Raw Material by Supplier" })
    .closest(".overflow-hidden") as HTMLElement;
  return within(section).getAllByRole("table")[0];
}

async function csvText(): Promise<string> {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const [file] = downloadBlob.mock.calls[0];
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await file.arrayBuffer());
}

describe("Production Comparison filters", () => {
  it("narrows the products and totals to the chosen category", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    await pick(page, "All Categories", "Shirts");

    await waitFor(() => expect(statValue("Bale Difference")).toBe("+2"));
    expect(statSub("Bale Difference")).toBe("Period A vs Period B · 25.0%");
    expect(statValue("Kilogram Difference")).toBe("+50.5 kg");
    expect(statSub("Kilogram Difference")).toBe("Period A vs Period B · 12.6%");
    expect(screen.getByText(/2 batches \/ 450 kg/)).toBeInTheDocument();
    expect(screen.getAllByText("1 of 3 products").length).toBeGreaterThan(0);
    expect(screen.queryByText("Loose Socks")).not.toBeInTheDocument();
  });

  it("filters by grade and by product search, and clears every filter", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    await pick(page, "All Grades", "#2");
    await waitFor(() => expect(screen.queryByText("Cream Shirts")).not.toBeInTheDocument());
    expect(screen.getByText("Grade2 Jeans")).toBeInTheDocument();

    await page.user.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    expect(await screen.findByText("Cream Shirts")).toBeInTheDocument();

    // The Arabic product name is searchable too.
    await page.user.type(screen.getByPlaceholderText("Search product…"), "قمصان");
    await waitFor(() => expect(screen.queryByText("Grade2 Jeans")).not.toBeInTheDocument());
    expect(screen.getByText("Cream Shirts")).toBeInTheDocument();

    await page.user.clear(screen.getByPlaceholderText("Search product…"));
    await page.user.type(screen.getByPlaceholderText("Search product…"), "nothing like this");
    expect(await screen.findByText("No products match the active filters.")).toBeInTheDocument();
  });

  it("offers only active pressing-team workers and re-asks both periods for the chosen ones", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    await page.user.click(screen.getByRole("button", { name: "All Workers" }));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Ali", "Bea"]);
    await page.user.click(options[1]);
    await page.user.click(screen.getByRole("option", { name: "Ali" }));
    await page.user.keyboard("{Escape}");

    await waitFor(() =>
      expect(reportQueries(page)).toContain(
        `from=${A_FROM}&to=${A_TO}&view=production-comparison&valuationMode=selling&workerIds=1%2C2`
      )
    );
    expect(screen.getByRole("button", { name: /2 selected/ })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("Production Comparison supplier mix", () => {
  it("shows each supplier's kg, cost, rate and change between the periods, with totals", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    const table = supplierTable();
    const rows = within(table).getAllByRole("row");
    expect(cellsOf(rows[1])).toEqual([
      "1",
      "Acme",
      "500 kg",
      "$950.00",
      "$1.9000",
      "250 kg",
      "$500.00",
      "$2.0000",
      "+250 kg",
      "+$450.00",
      "+100.0%",
      expect.any(String),
    ]);
    // Bolt only supplied Period A: no Period B rate, a "New" change.
    expect(cellsOf(rows[2]).slice(0, 11)).toEqual([
      "2",
      "Bolt",
      "60 kg",
      "$90.00",
      "$1.5000",
      "0 kg",
      "$0.00",
      "—",
      "+60 kg",
      "+$90.00",
      "New",
    ]);
    expect(cellsOf(rows[3]).slice(0, 11)).toEqual([
      "∑",
      "Total (2 suppliers)",
      "560 kg",
      "$1,040.00",
      "$1.8571",
      "250 kg",
      "$500.00",
      "$2.0000",
      "+310 kg",
      "+$540.00",
      "124.0%",
    ]);
    expect(
      within(table).getByRole("img", {
        name: "Acme: observed daily weight 400 kg on 2026-11-02 to 100 kg on 2026-11-03",
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/Period A: 560 kg/).textContent).toBe(
      "Mix batch usage · Period A: 560 kg / $1,040.00 · Period B: 250 kg / $500.00"
    );
    expect(screen.getByText("Per-day breakdown (4 rows)")).toBeInTheDocument();
  });

  it("exports the supplier comparison as CSV, following the supplier filter", async () => {
    const page = mountComparison();
    await chooseNovemberVsOctober(page);
    await pick(page, "All Suppliers", "Acme");
    await waitFor(() => expect(screen.queryByText("Bolt")).not.toBeInTheDocument());
    await page.user.click(screen.getByTestId("button-export-supplier-comparison"));

    expect(await csvText()).toBe(
      "﻿" +
        [
          '"Supplier","Period A KG","Period B KG","KG Difference","KG Change %","Period A Cost USD","Period A Rate/KG","Period B Cost USD","Period B Rate/KG","Cost Difference USD"',
          '"Acme","500","250","250","100","950","1.9","500","2","450"',
        ].join("\r\n")
    );
    expect(downloadBlob.mock.calls[0][1]).toMatch(/\.csv$/);
  });

  it("shows only Period B suppliers as a fall when Period A used none", async () => {
    const page = mountComparison({ a: { ...periodA, supplierMixBreakdown: [] }, b: periodB });
    await chooseNovemberVsOctober(page);
    const rows = within(supplierTable()).getAllByRole("row");
    expect(cellsOf(rows[1]).slice(0, 11)).toEqual([
      "1",
      "Acme",
      "0 kg",
      "$0.00",
      "—",
      "250 kg",
      "$500.00",
      "$2.0000",
      "-250 kg",
      "$500.00",
      "-100.0%",
    ]);
  });
});
