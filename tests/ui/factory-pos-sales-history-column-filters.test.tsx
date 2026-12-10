/**
 * Factory POS Sales History: the history reads structured pages until the
 * server says there are no more, and only a complete history gets Sale #,
 * Date, Customer and Status rules. Total (per-sale currency) has no picker.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { renderPage } from "./pageHarness";
import { FactoryPosHistory } from "@/pages/factory/factorypos/FactoryPosHistoryAndDialogs";
import type { FactoryPosModel } from "@/pages/factory/factorypos/useFactoryPosModel";
import type { PosSale } from "@/pages/factory/factorypos/types";

const readApiJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/queryClientGetQueryFn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClientGetQueryFn")>()),
  readApiJson,
}));

const sale = (id: number, customerName: string | null, status = "POSTED", currencyCode = "USD"): PosSale => ({
  id,
  saleNumber: `FPS-${id}`,
  txDate: `2026-12-0${id}`,
  customerName,
  totalAmount: "100",
  status,
  currencyCode,
});

const modelWith = (sales: PosSale[], salesComplete: boolean) =>
  ({ showHistory: true, sales, salesComplete, salesLoading: false, setVoidId: vi.fn() }) as unknown as FactoryPosModel;

describe("loadFactoryPosSalesHistory", () => {
  beforeEach(() => readApiJson.mockReset());

  it("reads pages until hasMore is false and drops rows repeated across pages", async () => {
    const { loadFactoryPosSalesHistory } = await import("@/pages/factory/factorypos/factoryPosSalesHistory");
    readApiJson
      .mockResolvedValueOnce({ items: [sale(3, "A"), sale(2, "B")], hasMore: true })
      .mockResolvedValueOnce({ items: [sale(2, "B"), sale(1, "C")], hasMore: false });
    const result = await loadFactoryPosSalesHistory();
    expect(readApiJson.mock.calls.map((call) => call[0])).toEqual([
      "/api/factory/pos/sales?page=1&limit=250",
      "/api/factory/pos/sales?page=2&limit=250",
    ]);
    expect(result.complete).toBe(true);
    expect(result.sales.map((row) => row.id)).toEqual([3, 2, 1]);
  });

  it("marks a history cut at the page cap as incomplete", async () => {
    const { loadFactoryPosSalesHistory } = await import("@/pages/factory/factorypos/factoryPosSalesHistory");
    readApiJson.mockImplementation(async (url: string) => {
      const page = Number(new URL(url, "http://x").searchParams.get("page"));
      return { items: [sale(page, "A")], hasMore: true };
    });
    const result = await loadFactoryPosSalesHistory();
    expect(result.complete).toBe(false);
    expect(readApiJson).toHaveBeenCalledTimes(40);
  });
});

describe("FactoryPosHistory column rules", () => {
  it("filters a complete history by customer and keeps the Void action", async () => {
    const page = renderPage(
      <FactoryPosHistory model={modelWith([sale(1, "Acme"), sale(2, "Beta", "VOIDED", "ZMW")], true)} />,
      { route: "/factory/pos", role: "Admin" }
    );
    expect(screen.queryByTestId("factory-pos-sales-desktop-total")).toBeNull();

    await page.user.click(screen.getByTestId("factory-pos-sales-desktop-customer"));
    const filter = await screen.findByRole("dialog", { name: "Customer column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Acme" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

    expect(screen.getByTestId("row-sale-1")).toBeInTheDocument();
    expect(screen.queryByTestId("row-sale-2")).toBeNull();
    expect(screen.getByTestId("button-void-1")).toBeInTheDocument();
    expect(screen.getByTestId("factory-pos-sales-filtered")).toHaveTextContent(/1.*2/);
  });

  it("lists an incomplete history without column rules", () => {
    renderPage(<FactoryPosHistory model={modelWith([sale(1, "Acme"), sale(2, "Beta")], false)} />, {
      route: "/factory/pos",
      role: "Admin",
    });
    expect(screen.queryByTestId("factory-pos-sales-filters")).toBeNull();
    expect(screen.getByTestId("row-sale-1")).toBeInTheDocument();
    expect(screen.getByTestId("row-sale-2")).toBeInTheDocument();
  });
});
