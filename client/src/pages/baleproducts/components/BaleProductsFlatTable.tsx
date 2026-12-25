// Extracted from ./BaleProductsView1.tsx
import { ActionsHead } from "@/components/ui/actions-head";
import { Pencil } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useBaleProductPriceGrid } from "./useBaleProductPriceGrid";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProductColorPills } from "./useBaleProductsView1State";
import type { useBaleProductsView1State } from "./useBaleProductsView1State";
import type { DesignColorOption } from "@/hooks/useLabelDesignColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

export function BaleProductsFlatTable(props: Parameters<typeof CompanyPriceTable>[0]) {
  const { selectedCompany } = useCompany();
  return <CompanyPriceTable key={selectedCompany?.id} {...props} />;
}

function CompanyPriceTable({
  activeProducts,
  headers,
  selectedIds,
  toggleSelectAll,
  hideAvgRate,
  hideSellingPriceBP,
  mhd,
  toggleSelectId,
  showColors,
  designColors,
  colorUpdateMutation,
  canEditProducts,
  categoryMap,
  setEditingProduct,
}: {
  activeProducts: NonNullable<ReturnType<typeof useBaleProductsView1State>["activeProducts"]>;
  headers: ReturnType<typeof useBaleProductsView1State>["activeHeaders"];
  selectedIds: Set<number>;
  toggleSelectAll: ReturnType<typeof useBaleProductsView1State>["toggleSelectAll"];
  hideAvgRate: boolean;
  hideSellingPriceBP: boolean;
  mhd: ReturnType<typeof useBaleProductsView1State>["mhd"];
  toggleSelectId: (id: number) => void;
  showColors: boolean;
  designColors: DesignColorOption[];
  colorUpdateMutation: ReturnType<typeof useBaleProductsView1State>["colorUpdateMutation"];
  canEditProducts: boolean;
  categoryMap: Map<number, string>;
  setEditingProduct: ReturnType<typeof useBaleProductsView1State>["setEditingProduct"];
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const { selectedCompany } = useCompany();
  const rows = activeProducts;
  const { renderPrice, tableRef } = useBaleProductPriceGrid(rows, canEditProducts, hideAvgRate, hideSellingPriceBP);

  return (
    <Table
      ref={tableRef}
      mobileLayout="cards"
      wrapperClassName="rounded-none border-x-0 border-b-0 border-t-0 shadow-inner shadow-slate-200/20 dark:shadow-blue-400/5"
      className="[&_tbody_tr:hover]:bg-blue-50/70 dark:[&_tbody_tr:hover]:bg-blue-500/10 [&_td]:border-slate-200/70 dark:[&_td]:border-blue-200/10 [&_th]:border-slate-200/80 dark:[&_th]:border-blue-200/10"
    >
      <SelectAllTableHeader
        activeProducts={activeProducts}
        selectedIds={selectedIds}
        toggleSelectAll={toggleSelectAll}
        headers={headers}
        hideAvgRate={hideAvgRate}
        hideSellingPriceBP={hideSellingPriceBP}
      />
      <TableBody>
        {rows.map((product) => (
          <TableRow
            key={product.id}
            data-testid={`row-product-${product.id}`}
            className={selectedIds.has(product.id) ? "bg-blue-50/80 dark:bg-blue-500/15" : ""}
          >
            <SelectProductCell {...{ product, checked: selectedIds.has(product.id), toggleSelectId }} />
            <TableCell className="font-mono font-semibold text-foreground">{product.articleCode || "-"}</TableCell>
            <TableCell className="font-medium">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span>{mhd.nameFor(product.articleCode, product.name)}</span>
                {showColors && (
                  <ProductColorPills
                    product={product}
                    companyName={selectedCompany?.name}
                    designColors={designColors}
                    colorUpdateMutation={colorUpdateMutation}
                    canEdit={canEditProducts}
                  />
                )}
              </div>
            </TableCell>
            <TableCell className="text-end font-medium text-foreground" dir="rtl" lang="ar">
              {product.nameAr || "—"}
            </TableCell>
            <TableCell>
              <span className="inline-flex max-w-48 items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200">
                {product.categoryId
                  ? categoryMap.get(product.categoryId) || t("baleproducts.uncategorized")
                  : t("baleproducts.uncategorized")}
              </span>
            </TableCell>
            <TableCell className="text-sm text-foreground">{product.source || "—"}</TableCell>
            <TableCell className="text-end font-mono font-semibold text-foreground">
              {product.weightPerBaleKg || "-"}
            </TableCell>
            {!hideAvgRate && (
              <TableCell className="text-end font-mono font-semibold text-foreground">
                {renderPrice(product, "productionPrice")}
              </TableCell>
            )}
            {!hideSellingPriceBP && (
              <TableCell className="text-end font-mono font-semibold text-foreground">
                {renderPrice(product, "sellingPrice")}
              </TableCell>
            )}
            <TableCell>
              {canEditProducts && (
                <Button
                  aria-label={t("baleproducts.edit")}
                  size="icon"
                  variant="ghost"
                  onClick={() => setEditingProduct(product)}
                  data-testid={`button-edit-product-${product.id}`}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SelectAllTableHeader({
  activeProducts,
  selectedIds,
  toggleSelectAll,
  headers,
  hideAvgRate,
  hideSellingPriceBP,
}: {
  activeProducts: NonNullable<ReturnType<typeof useBaleProductsView1State>["activeProducts"]>;
  selectedIds: Set<number>;
  toggleSelectAll: ReturnType<typeof useBaleProductsView1State>["toggleSelectAll"];
  headers: ReturnType<typeof useBaleProductsView1State>["activeHeaders"];
  hideAvgRate: boolean;
  hideSellingPriceBP: boolean;
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-muted dark:bg-card">
      <TableRow className="border-b border-border bg-muted text-foreground hover:bg-muted dark:border-blue-300/20 dark:bg-card dark:text-blue-100 dark:hover:bg-card">
        <TableHead className="w-8">
          <Checkbox
            checked={activeProducts.length > 0 && activeProducts.every((p) => selectedIds.has(p.id))}
            onCheckedChange={() => toggleSelectAll(activeProducts)}
            aria-label={t("baleproducts.selectAll")}
            data-testid="checkbox-select-all"
          />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{headers.render("articleCode", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{headers.render("name", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{headers.render("nameAr", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{headers.render("category", "desktop")}</span>
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center gap-1">{headers.render("source", "desktop")}</span>
        </TableHead>
        <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <span className="flex items-center justify-end gap-1">{headers.render("weight", "desktop")}</span>
        </TableHead>
        {!hideAvgRate && (
          <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <span className="flex items-center justify-end gap-1">{headers.render("productionPrice", "desktop")}</span>
          </TableHead>
        )}
        {!hideSellingPriceBP && (
          <TableHead className="text-end text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <span className="flex items-center justify-end gap-1">{headers.render("sellingPrice", "desktop")}</span>
          </TableHead>
        )}
        <ActionsHead className="w-[60px]" />
      </TableRow>
    </TableHeader>
  );
}

function SelectProductCell({
  product,
  checked,
  toggleSelectId,
}: {
  product: { id: number; name: string };
  checked: boolean;
  toggleSelectId: (id: number) => void;
}) {
  return (
    <TableCell onClick={(e) => e.stopPropagation()}>
      <Checkbox
        checked={checked}
        onCheckedChange={() => toggleSelectId(product.id)}
        aria-label={product.name}
        data-testid={`checkbox-product-${product.id}`}
      />
    </TableCell>
  );
}
