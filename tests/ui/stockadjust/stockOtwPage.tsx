/** Mount the Stock On The Way page with containers in transit and their item lines. */
import React from "react";
import StockOTW from "@/pages/stockotw/StockOTW";
import type { StockOtwWirePayload } from "@/lib/stockOtwWirePayload";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const CONTAINERS_URL = "/api/containers";
export const OTW_ITEMS_URL = "/api/containers/otw-items";
export const SP_CONTAINERS_URL = "/api/sp/containers";

export const CONTAINERS = [
  { id: 1, containerNumber: "MSKU1", status: "OTW", grandTotal: "5000" },
  { id: 2, containerNumber: "MSKU2", status: "OTW", grandTotal: "2500" },
  { id: 3, containerNumber: "MSKU3", status: "Arrived", grandTotal: "999" },
];

export const OTW_ITEMS: StockOtwWirePayload = {
  c: [
    ["MSKU1", "Acme"],
    ["MSKU2", "Bolt"],
  ],
  i: [
    {
      n: "Cotton Bale",
      g: "A",
      c: "Fabric",
      r: [
        [0, 100, 1000],
        [1, 50, 600],
      ],
    },
    { n: "Denim Roll", g: "B", c: "Denim", r: [[1, 20, 400]] },
  ],
};

export const SP_CONTAINERS = [
  {
    id: 7,
    containerNumber: "SP-1",
    invoiceNumber: "INV-7",
    status: "open",
    discountPct: "10",
    supplierName: "Sun Mills",
    invoiceTotalUsd: "45",
    invoiceDate: "2026-11-01",
    lines: [{ articleCode: "W1", description: "Wool Pack", qty: "10", unitRateUsd: "5" }],
  },
  // Already represented by an ERP container in transit, so not counted twice.
  { id: 8, containerNumber: "msku1", status: "open", discountPct: "0", invoiceTotalUsd: "999", lines: [] },
  { id: 9, containerNumber: "SP-9", status: "closed", discountPct: "0", invoiceTotalUsd: "50", lines: [] },
];

export function openStockOtw(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<StockOTW />, {
    route: "/stock-otw",
    ...options,
    api: (api) => {
      api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: [] });
      api.get(CONTAINERS_URL, CONTAINERS);
      api.get(OTW_ITEMS_URL, OTW_ITEMS);
      api.get(SP_CONTAINERS_URL, SP_CONTAINERS);
      options.api?.(api);
    },
  });
}
