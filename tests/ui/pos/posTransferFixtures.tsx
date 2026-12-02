/**
 * Fake API data and mount helper for the POS transfer orders screens
 * (client/src/pages/pos/PosTransferOrders.tsx and postransferorders/*).
 */
import React from "react";
import { format } from "date-fns";
import PosTransferOrders from "@/pages/pos/PosTransferOrders";
import type { TransferDetail, TransferSummary } from "@/pages/pos/postransferorders/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

/** The list filters to today's date by default, so fixtures are dated today. */
export const TODAY = format(new Date(), "yyyy-MM-dd");
export const DEPOT = { id: 3, name: "Central Depot" };
export const KIOSK = { id: 4, name: "Beach Kiosk" };
export const MARKET = { id: 9, name: "Market Stall" };

export function transferSummary(overrides: Partial<TransferSummary> = {}): TransferSummary {
  return {
    transferId: 51,
    voucherId: 501,
    voucherNumber: "ST-501",
    voucherDate: TODAY,
    sourceLocationId: DEPOT.id,
    sourceLocationName: DEPOT.name,
    destinationLocationId: KIOSK.id,
    destinationLocationName: KIOSK.name,
    itemCount: 2,
    totalAmount: 0,
    stockItemNames: ["Rice 25kg", "Sugar 50kg"],
    inventoryApplied: false,
    ...overrides,
  };
}

export const PENDING = transferSummary();
export const APPLIED = transferSummary({
  transferId: 52,
  voucherId: 502,
  voucherNumber: "ST-502",
  stockItemNames: ["Cooking Oil"],
  itemCount: 1,
  inventoryApplied: true,
});

export function transferDetail(overrides: Partial<TransferDetail> = {}): TransferDetail {
  return {
    transferId: 51,
    voucherId: 501,
    voucherNumber: "ST-501",
    voucherDate: TODAY,
    optional: true,
    inventoryApplied: false,
    sourceLocationId: DEPOT.id,
    sourceLocationName: DEPOT.name,
    destinationLocationId: KIOSK.id,
    destinationLocationName: KIOSK.name,
    items: [
      { id: 1, transferId: 51, stockItemId: 11, stockItemName: "Rice 25kg", quantity: "10" },
      { id: 2, transferId: 51, stockItemId: 12, stockItemName: "Sugar 50kg", quantity: "4.5" },
    ],
    revisions: [],
    ...overrides,
  };
}

export const DEPOT_STOCK = [
  { stockItemId: 11, stockItemName: "Rice 25kg", quantity: "40" },
  { stockItemId: 12, stockItemName: "Sugar 50kg", quantity: "12" },
  { stockItemId: 13, stockItemName: "Cooking Oil", quantity: "7" },
  { stockItemId: 14, stockItemName: "Salt 1kg", quantity: "0" },
];

export const POS_USER = { id: "cashier-1", assignedLocationId: DEPOT.id };

export function openTransferOrders(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<PosTransferOrders posUser={POS_USER} />, {
    role: "POS",
    ...options,
    api: (api) => {
      api.get("/api/my-locations", [DEPOT, KIOSK]);
      api.get("/api/stock-transfers/list", [PENDING, APPLIED]);
      api.get("/api/pos-transfer-approval/queue", { enabled: false, destinations: [] });
      api.get("/api/pos-transfer-detail", transferDetail());
      api.get("/api/locations", [DEPOT, KIOSK, MARKET]);
      api.get("/api/locations/:id/inventory/light", DEPOT_STOCK);
      api.get("/api/locations/:id/inventory", DEPOT_STOCK);
      options.api?.(api);
    },
  });
}
