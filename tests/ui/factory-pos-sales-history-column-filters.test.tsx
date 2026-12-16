/**
 * Factory POS Sales History: the history reads structured pages until the
 * server says there are no more, and only a complete history gets Sale #,
 * Date, Customer and Status rules. Total (per-sale currency) has no picker.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { renderPage } from "./pageHarness";
import { installFakeApi } from "./fakeApi";
import { loadFactoryPosSalesHistory } from "@/pages/factory/factorypos/factoryPosSalesHistory";
import { FactoryPosHistory } from "@/pages/factory/factorypos/FactoryPosHistoryAndDialogs";
import type { FactoryPosModel } from "@/pages/factory/factorypos/useFactoryPosModel";
import type { PosSale } from "@/pages/factory/factorypos/types";

const sale = (id: number, customerName: string | null, status = "POSTED", currencyCode = "USD"): PosSale => ({
  id,
  saleNumber: `FPS-${id}`,
  txDate: `2026-12-0${id}`,
  customerName,
  totalAmount: "100",
  status,
  currencyCode,
});

const modelWith = (sales: PosSale[], salesComplete: boolean) => {
  // Only what the history table reads.
  const model: Pick<FactoryPosModel, "showHistory" | "sales" | "salesComplete" | "salesLoading" | "setVoidId"> = {
    showHistory: true,
    sales,
    salesComplete,
    salesLoading: false,
    setVoidId: vi.fn(),
  };
  return model as FactoryPosModel;
};

describe("loadFactoryPosSalesHistory", () => {
  it("reads pages until hasMore is false and drops rows repeated across pages", async () => {
    const api = installFakeApi();
    api.get("/api/factory/pos/sales", (request) =>
      request.query.get("page") === "1"
        ? { items: [sale(3, "A"), sale(2, "B")], hasMore: true }
        : { items: [sale(2, "B"), sale(1, "C")], hasMore: false }
    );
    const result = await loadFactoryPosSalesHistory();
    expect(api.callsTo("GET", "/api/factory/pos/sales").map((call) => call.url)).toEqual([
      "/api/factory/pos/sales?page=1&limit=250",
      "/api/factory/pos/sales?page=2&limit=250",
    ]);
    expect(result.complete).toBe(true);
    expect(result.sales.map((row) => row.id)).toEqual([3, 2, 1]);
  });

  it("marks a history cut at the page cap as incomplete", async () => {
    const api = installFakeApi();
    api.get("/api/factory/pos/sales", (request) => ({
      items: [sale(Number(request.query.get("page")), "A")],
      hasMore: true,
    }));
    const result = await loadFactoryPosSalesHistory();
    expect(result.complete).toBe(false);
    expect(api.callsTo("GET", "/api/factory/pos/sales")).toHaveLength(40);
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
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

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
