/**
 * Pure helpers and lookup tables for the FactoryPOS page.
 *
 * Extracted from FactoryPOS.tsx during the Phase 4 god-file split.
 */

import type { CartRow } from "./types";
import { formatNumber } from "@/lib/format/numbers";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

export function emptyRow(id?: string): CartRow {
  return {
    id: id ?? String(Date.now()),
    productId: null,
    productName: "",
    articleCode: "",
    availableQty: 0,
    quantity: 1,
    unitPrice: 0,
    weightPerBale: 0,
  };
}

export function formatNum(v: string | number) {
  const n = parseFloat(String(v));
  if (isNaN(n)) return "0.00";
  return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const COLUMNS = [
  {
    key: "productName",
    get label() {
      return factorySalesText("factory-sales.description");
    },
    width: "flex-1",
  },
  {
    key: "quantity",
    get label() {
      return factorySalesText("factory-sales.qty");
    },
    width: "w-20",
  },
  {
    key: "unitPrice",
    get label() {
      return factorySalesText("factory-sales.price");
    },
    width: "w-28",
  },
  {
    key: "amount",
    get label() {
      return factorySalesText("factory-sales.amount");
    },
    width: "w-28",
  },
  { key: "delete", label: "", width: "w-10" },
];
