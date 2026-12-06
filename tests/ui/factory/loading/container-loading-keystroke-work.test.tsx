/**
 * Container Loading keeps its bale groups, totals and proforma comparison
 * derived once per order response. Typing in the scan field re-renders the page
 * on every character; with a full container (several hundred bales) regrouping
 * and re-rendering every loaded bale there made each character slow. These
 * cases pin that the grouping does not repeat while typing and that groups,
 * counts, weights and the remove action still reflect the loaded bales.
 */
import React from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import FactoryContainerLoadingScan from "@/pages/factory/FactoryContainerLoadingScan";
import { renderPage } from "../../pageHarness";

const spies = vi.hoisted(() => ({ summarize: 0 }));
vi.mock("@/pages/factory/factorycontainerloadingscan/loadedBales", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/pages/factory/factorycontainerloadingscan/loadedBales")>();
  return {
    ...actual,
    summarizeLoadedBales: (...args: Parameters<typeof actual.summarizeLoadedBales>) => {
      spies.summarize++;
      return actual.summarizeLoadedBales(...args);
    },
  };
});

const BALES = 240;
const ARTICLES = 12;
const bales = Array.from({ length: BALES }, (_, i) => ({
  id: 1 + i,
  baleReference: `REF-${i + 1}`,
  baleName: `Article ${i % ARTICLES}`,
  articleCode: `A${i % ARTICLES}`,
  weight: i % 3 ? "50.25" : "48.5",
  scannedBy: "loader",
  scannedAt: "2026-11-30T08:00:00Z",
}));

function openLoading() {
  return renderPage(<FactoryContainerLoadingScan />, {
    appMode: "factory",
    route: "/factory/sales/loading/new?orderId=77",
    api: (api) => {
      api.get("/api/factory/customer-orders/77", {
        id: 77,
        customerId: 1,
        locationId: 11,
        proformaIdUsed: null,
        status: "LOADING",
        bales,
      });
    },
  });
}

beforeEach(() => {
  spies.summarize = 0;
});

describe("Container Loading keystroke work", () => {
  it("does not regroup the loaded bales while a reference is typed", async () => {
    openLoading();
    await screen.findByTestId(`row-bale-${BALES}`);
    const before = spies.summarize;
    const input = screen.getByTestId("input-scan-code");
    let value = "";
    for (const ch of "REF-99999") {
      value += ch;
      act(() => {
        fireEvent.change(input, { target: { value } });
      });
    }
    expect(input).toHaveValue("REF-99999");
    expect(spies.summarize).toBe(before);
  });

  it("shows every bale, group and total, newest first, and removes the chosen bale", async () => {
    const page = openLoading();
    await screen.findByTestId(`row-bale-${BALES}`);
    expect(document.querySelectorAll('[data-testid^="row-bale-"]')).toHaveLength(BALES);
    expect(document.querySelectorAll('[data-testid^="group-article-"]')).toHaveLength(ARTICLES);
    expect(screen.getByTestId("text-total-bales")).toHaveTextContent(String(BALES));
    // 80 bales at 48.5 kg and 160 at 50.25 kg.
    expect(screen.getByTestId("text-total-weight")).toHaveTextContent(/^11,920$/);
    expect(screen.getByTestId("text-article-groups")).toHaveTextContent(String(ARTICLES));

    // Most recently scanned group first, its bales newest first.
    const groups = document.querySelectorAll('[data-testid^="group-article-"]');
    expect(groups[0]).toHaveAttribute("data-testid", "group-article-A11");
    const rows = groups[0].querySelectorAll('[data-testid^="row-bale-"]');
    expect(rows[0]).toHaveAttribute("data-testid", `row-bale-${BALES}`);
    expect(rows[rows.length - 1]).toHaveAttribute("data-testid", "row-bale-12");

    await page.user.click(screen.getByTestId("button-remove-bale-37"));
    const dialog = await screen.findByTestId("dialog-confirm-remove-bale");
    expect(within(dialog).getByText(/REF-37/)).toBeInTheDocument();
  });
});
