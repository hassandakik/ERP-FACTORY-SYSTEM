import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useMemo } from "react";
import type { FactoryBaleProduct } from "./types";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export const factoryOwnedInventoryFields = ["product", "category", "bales", "total_kg"] as const;
export type FactoryOwnedInventoryField = (typeof factoryOwnedInventoryFields)[number];
export type FactoryOwnedName = (article: string, original: string) => string;

export function factoryOwnedInventoryColumns(nameFor: FactoryOwnedName) {
  const number = (value: number) => (Number.isFinite(value) ? String(value) : null);
  return defineLoadedTableColumns<FactoryBaleProduct, FactoryOwnedInventoryField>(
    factoryOwnedInventoryFields,
    {
      product: factoryStockText("factory-stock.product"),
      category: factoryStockText("factory-stock.category"),
      bales: factoryStockText("factory-stock.bales2"),
      total_kg: factoryStockText("factory-stock.totalKg"),
    },
    { product: "text", category: "text", bales: "number", total_kg: "number" },
    {
      product: (row) =>
        [row.articleCode, nameFor(row.articleCode, row.productName)].filter(Boolean).join(" · ") || null,
      category: (row) => row.category || null,
      bales: (row) => number(row.baleCount - (row.loadingCount ?? 0)),
      total_kg: (row) => number(row.totalWeight),
    }
  );
}

export function useFactoryOwnedInventoryHeaders({
  enabled,
  regular,
  special,
  nameFor,
  scope,
}: {
  enabled: boolean;
  regular: FactoryBaleProduct[];
  special: FactoryBaleProduct[];
  nameFor: FactoryOwnedName;
  scope: string;
}) {
  const columns = useMemo(() => factoryOwnedInventoryColumns(nameFor), [nameFor]);
  const regularHeaders = useLoadedTableColumnMenus(enabled ? regular : [], columns, scope, "factory-owned-regular");
  const specialHeaders = useLoadedTableColumnMenus(enabled ? special : [], columns, scope, "factory-owned-special");
  return {
    regularHeaders: enabled ? regularHeaders : undefined,
    specialHeaders: enabled ? specialHeaders : undefined,
    regular: enabled ? regularHeaders.filteredRows : regular,
    special: enabled ? specialHeaders.filteredRows : special,
  };
}
