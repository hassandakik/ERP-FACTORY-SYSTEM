/** Fake POS daybook data and a mount helper for client/src/pages/pos/POSDaybook.tsx. */
import React from "react";
import POSDaybook from "@/pages/pos/POSDaybook";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export function daybookVoucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    voucherNumber: "SV-101",
    voucherType: "Sales",
    voucherDate: "2026-11-20",
    description: "Morning sale",
    totalAmount: "100.00",
    locationId: 7,
    locationName: "Market Shop",
    createdAt: "2026-11-20T09:00:00.000Z",
    userId: "test-user",
    ...overrides,
  };
}

export const DAYBOOK = [
  daybookVoucher(),
  daybookVoucher({ id: 102, voucherNumber: "SV-102", totalAmount: "50.50", description: "Walk-in", userId: "other" }),
  daybookVoucher({
    id: 103,
    voucherNumber: "ST-103",
    voucherType: "Stock Transfer",
    totalAmount: "0",
    description: "To harbour",
  }),
  daybookVoucher({ id: 104, voucherNumber: "SV-104", totalAmount: "999", optional: true }),
  daybookVoucher({ id: 105, voucherNumber: "JV-105", voucherType: "Journal", totalAmount: "500" }),
  daybookVoucher({ id: 106, voucherNumber: "SV-106", totalAmount: "70", locationId: 8, locationName: "Harbour Shop" }),
];

export function saleDetails(overrides: Record<string, unknown> = {}) {
  return {
    ...daybookVoucher(),
    isCreditSale: false,
    customerName: null,
    salesItems: [
      {
        id: 1,
        stockItemId: 1,
        stockItemName: "Rice 25kg",
        quantity: "2",
        sellingPrice: "30",
        costPrice: "22",
        totalSales: "60",
        totalCost: "44",
        profit: "16",
      },
      {
        id: 2,
        stockItemId: 2,
        stockItemName: "Sugar 50kg",
        quantity: "1",
        sellingPrice: "40",
        costPrice: "35",
        totalSales: "40",
        totalCost: "35",
        profit: "5",
      },
    ],
    entries: [],
    ...overrides,
  };
}

export function openDaybook(options: RenderPageOptions = {}) {
  return renderPage(<POSDaybook />, {
    ...options,
    api: (api) => {
      api.get("/api/vouchers", DAYBOOK);
      api.get("/api/vouchers/:id", ({ params }) => saleDetails({ id: Number(params.id) }));
      api.get("/api/my-locations", [{ id: 7, name: "Market Shop" }]);
      api.get("/api/pos/daybook-edit-status", {
        role: "Admin",
        daybookEditDays: 0,
        posViewOnly: false,
        businessDate: "2026-11-21",
      });
      options.api?.(api);
    },
  });
}
