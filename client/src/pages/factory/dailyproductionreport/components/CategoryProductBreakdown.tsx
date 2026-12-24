import { formatKg } from "@/lib/format";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
/**
 * CategoryProductBreakdown — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronDown, ChevronRight, Tag } from "lucide-react";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

type CategoryRow = { categoryName: string; qty: number; totalWeightKg: number; totalValue: number };
type ProductRow = {
  articleCode: string;
  productName: string;
  categoryName: string;
  qty: number;
  totalWeightKg: number;
  costPricePerBale: number;
  pricePerBale: number;
  totalValue: number;
};
const categoryColumns = (hideCosts: boolean) =>
  defineLoadedTableColumns(
    ["category", "quantity", "weight", "value"] as const,
    { category: "Category", quantity: "Qty", weight: "Weight", value: "Value" },
    { category: "text", quantity: "number", weight: "number", value: "number" },
    {
      value: (r: CategoryRow) => (hideCosts ? null : String(r.totalValue)),
      category: (r: CategoryRow) => r.categoryName,
      quantity: (r: CategoryRow) => String(r.qty),
      weight: (r: CategoryRow) => String(r.totalWeightKg),
    }
  );
const productColumns = (hideCosts: boolean, valuationMode: "cost" | "selling") =>
  defineLoadedTableColumns(
    ["article", "product", "quantity", "weight", "rate", "value"] as const,
    {
      article: "Article Code",
      product: "Product",
      quantity: "Qty",
      weight: "Weight",
      rate: valuationMode === "selling" ? "Selling / Bale" : "Cost / Bale",
      value: "Value",
    },
    { article: "text", product: "text", quantity: "number", weight: "number", rate: "number", value: "number" },
    {
      rate: (r: ProductRow) => (hideCosts ? null : String(r.pricePerBale)),
      value: (r: ProductRow) => (hideCosts ? null : String(r.totalValue)),
      article: (r: ProductRow) => r.articleCode,
      product: (r: ProductRow) => r.productName,

      quantity: (r: ProductRow) => String(r.qty),
      weight: (r: ProductRow) => String(r.totalWeightKg),
    }
  );

function groupProductsByCategory(rows: ProductRow[]) {
  const map = new Map<string, ProductRow[]>();
  for (const p of rows) {
    const key = p.categoryName;
    let bucket = map.get(key);
    if (!bucket) {
      bucket = [];
      map.set(key, bucket);
    }
    bucket.push(p);
  }
  return map;
}

export function CategoryProductBreakdown({
  categories,
  products,
  totalBales,
  totalWeightKg,
  totalValue,
  periodScope = "",
  hideCosts = false,
  valuationMode = "selling",
}: {
  categories: { categoryName: string; qty: number; totalWeightKg: number; totalValue: number }[];
  products: {
    articleCode: string;
    productName: string;
    categoryName: string;
    qty: number;
    totalWeightKg: number;
    costPricePerBale: number;
    pricePerBale: number;
    totalValue: number;
  }[];
  totalBales: number;
  totalWeightKg: number;
  totalValue: number;
  periodScope?: string;
  hideCosts?: boolean;
  valuationMode?: "cost" | "selling";
}) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const { selectedCompany } = useCompany();
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, periodScope, valuationMode, hideCosts]);
  const columns = useMemo(() => categoryColumns(hideCosts), [hideCosts]);
  const categoryRules = useLoadedTableColumnMenus(categories, columns, scope, "production-categories");

  const allOpen =
    categoryRules.filteredRows.length > 0 && categoryRules.filteredRows.every((cat) => openCats.has(cat.categoryName));

  function toggle(cat: string) {
    setOpenCats((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  }

  function toggleAll() {
    if (allOpen) {
      setOpenCats(new Set());
    } else {
      setOpenCats(new Set(categoryRules.filteredRows.map((c) => c.categoryName)));
    }
  }

  const productsByCategory = useMemo(() => groupProductsByCategory(products), [products]);

  return (
    <div className="overflow-x-auto">
      {categoryRules.active && (
        <FilteredNote
          shown={categoryRules.filteredRows.length}
          total={categories.length}
          clear={categoryRules.clear}
          testId="production-categories-filtered"
        />
      )}

      {categoryRules.active && !categoryRules.filteredRows.length && (
        <p className="text-sm text-muted-foreground">No categories match the column filters.</p>
      )}

      <div className="space-y-1 min-w-[420px]">
        {/* Header row */}
        <div
          className={
            hideCosts
              ? "grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-2 pb-1 border-b items-center"
              : "grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-4 px-2 pb-1 border-b items-center"
          }
        >
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {categoryRules.render("category", "desktop")}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleAll}
            data-testid="button-toggle-all-categories"
            className="h-6 text-xs px-2"
          >
            {allOpen ? "Collapse All" : "Show All"}
          </Button>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide text-end w-16">
            {categoryRules.render("quantity", "desktop")}
          </span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide text-end w-24">
            {categoryRules.render("weight", "desktop")}
          </span>
          {!hideCosts && (
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide text-end w-24">
              {categoryRules.render("value", "desktop")}
            </span>
          )}
        </div>

        {categoryRules.filteredRows.map((cat) => {
          const isOpen = openCats.has(cat.categoryName);
          const catProducts = productsByCategory.get(cat.categoryName) ?? [];
          return (
            <div
              key={cat.categoryName}
              data-testid={`section-category-${cat.categoryName.replace(/\s+/g, "-").toLowerCase()}`}
            >
              {/* Category row — clickable */}
              <button
                className={
                  hideCosts
                    ? "w-full grid grid-cols-[1fr_auto_auto] gap-x-4 px-2 py-2 rounded-md hover-elevate text-start items-center"
                    : "w-full grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-2 py-2 rounded-md hover-elevate text-start items-center"
                }
                onClick={() => toggle(cat.categoryName)}
              >
                <span className="flex items-center gap-1.5 font-medium text-sm">
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                  )}
                  <Tag className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  {cat.categoryName}
                  <Badge variant="secondary" className="text-xs ms-1 no-default-active-elevate">
                    {catProducts.length} products
                  </Badge>
                </span>
                <span className="text-sm font-mono text-end w-16">{cat.qty.toLocaleString()}</span>
                <span className="text-sm font-mono text-end w-24">{formatKg(cat.totalWeightKg)}</span>
                {!hideCosts && (
                  <span className="text-sm font-mono font-semibold text-end w-24">{fmtMoney(cat.totalValue)}</span>
                )}
              </button>

              {/* Products sub-table */}
              {isOpen && catProducts.length > 0 && (
                <CategoryProductsTable {...{ scope, catProducts, hideCosts, valuationMode }} />
              )}
            </div>
          );
        })}

        {/* Totals footer */}
        <div
          className={
            hideCosts
              ? "grid grid-cols-[1fr_auto_auto] gap-x-4 px-2 pt-2 border-t"
              : "grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-2 pt-2 border-t"
          }
        >
          <span className="text-sm font-semibold text-muted-foreground">Totals</span>
          <span className="text-sm font-mono font-bold text-end w-16">
            {(categoryRules.active
              ? categoryRules.filteredRows.reduce((sum, row) => sum + Number(row.qty), 0)
              : totalBales
            ).toLocaleString()}
          </span>
          <span className="text-sm font-mono font-bold text-end w-24">
            {formatKg(
              categoryRules.active
                ? categoryRules.filteredRows.reduce((sum, row) => sum + Number(row.totalWeightKg), 0)
                : totalWeightKg
            )}
          </span>
          {!hideCosts && (
            <span className="text-sm font-mono font-bold text-end w-24">
              {fmtMoney(
                categoryRules.active
                  ? categoryRules.filteredRows.reduce((sum, row) => sum + Number(row.totalValue), 0)
                  : totalValue
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function CategoryProductsTable({
  scope,
  catProducts,
  hideCosts,
  valuationMode,
}: {
  scope: string;
  catProducts: ProductRow[];
  hideCosts: boolean;
  valuationMode: "cost" | "selling";
}) {
  const fmtMoney = useCompactDisplayUsdFormatter();
  const columns = useMemo(() => productColumns(hideCosts, valuationMode), [hideCosts, valuationMode]);
  const rules = useLoadedTableColumnMenus(catProducts, columns, scope, "production-category-products");
  return (
    <div className="ms-6 mb-2 overflow-x-auto border rounded-md">
      {rules.active && (
        <FilteredNote
          shown={rules.filteredRows.length}
          total={catProducts.length}
          clear={rules.clear}
          testId="production-category-products-filtered"
        />
      )}
      <Table mobileLayout="scroll">
        <TableHeader>
          <TableRow>
            <TableHead className="text-xs">{rules.render("article", "desktop")}</TableHead>
            <TableHead className="text-xs">{rules.render("product", "desktop")}</TableHead>
            <TableHead className="text-xs text-end">{rules.render("quantity", "desktop")}</TableHead>
            <TableHead className="text-xs text-end">{rules.render("weight", "desktop")}</TableHead>
            {!hideCosts && <TableHead className="text-xs text-end">{rules.render("rate", "desktop")}</TableHead>}
            {!hideCosts && <TableHead className="text-xs text-end">{rules.render("value", "desktop")}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rules.filteredRows.map((p) => (
            <TableRow key={p.articleCode} data-testid={`row-product-${p.articleCode}`}>
              <TableCell className="text-xs font-mono py-1.5">{p.articleCode}</TableCell>
              <TableCell className="text-xs py-1.5">{p.productName}</TableCell>
              <TableCell className="text-xs text-end font-mono py-1.5">{p.qty.toLocaleString()}</TableCell>
              <TableCell className="text-xs text-end font-mono py-1.5">{formatKg(p.totalWeightKg)}</TableCell>
              {!hideCosts && (
                <TableCell className="text-xs text-end font-mono py-1.5">{fmtMoney(p.pricePerBale)}</TableCell>
              )}
              {!hideCosts && (
                <TableCell className="text-xs text-end font-mono font-semibold py-1.5">
                  {fmtMoney(p.totalValue)}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
