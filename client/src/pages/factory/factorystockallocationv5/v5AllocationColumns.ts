import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { V5Row } from "./types";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

type NameFor = (articleCode: string, originalName: string) => string;
const qty = (value: number) => (Number.isFinite(value) ? String(value) : null);

/*
 * The overview reads every allocation row of the Factory company in one
 * request (`fullAction=1`). Rules run after the search, category, negative and
 * garbage/wipers toolbar and before the desktop table and phone list. Product
 * uses the displayed Standard/MHD name. The server totals row and the Excel
 * export (a fresh server read with the toolbar filters) keep their scope.
 * There are no money columns.
 */
export function v5AllocationColumns(nameFor: NameFor) {
  return defineLoadedTableColumns(
    ["product", "code", "stock", "expected", "loaded", "balance"] as const,
    {
      product: factorySalesText("factory-sales.product"),
      code: factorySalesText("factory-sales.code"),
      stock: factorySalesText("factory-sales.stockAvailable"),
      expected: factorySalesText("factory-sales.expectedToLoad"),
      loaded: factorySalesText("factory-sales.totalLoaded"),
      balance: factorySalesText("factory-sales.availableBalance"),
    },
    { product: "text", code: "text", stock: "number", expected: "number", loaded: "number", balance: "number" },
    {
      product: (row: V5Row) => nameFor(row.articleCode, row.productName)?.trim() || null,
      code: (row: V5Row) => row.articleCode?.trim() || null,
      stock: (row: V5Row) => qty(row.stockAvailable),
      expected: (row: V5Row) => qty(row.expectedToLoad),
      loaded: (row: V5Row) => qty(row.totalLoaded),
      balance: (row: V5Row) => qty(row.freeToPromise),
    }
  );
}
