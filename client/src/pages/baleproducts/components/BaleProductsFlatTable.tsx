// Extracted from ./BaleProductsView1.tsx
import { activeBaleProductColumns } from "../baleProductColumnHeaders";
import { productHeading, productSelectColumn } from "./baleProductTableColumns";
import { Pencil } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useBaleProductPriceGrid } from "./useBaleProductPriceGrid";
import { Button } from "@/components/ui/button";
import { ProductColorPills } from "./useBaleProductsView1State";
import type { useBaleProductsView1State } from "./useBaleProductsView1State";
import type { DesignColorOption } from "@/hooks/useLabelDesignColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";
import { DataTable } from "@/components/ui/data-table";

const AMOUNT = { numeric: true, className: "font-mono font-semibold text-foreground" } as const;

interface CompanyPriceTableProps {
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
}

export function BaleProductsFlatTable(props: CompanyPriceTableProps) {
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
}: CompanyPriceTableProps) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const { selectedCompany } = useCompany();
  const { renderPrice, gridRef } = useBaleProductPriceGrid(
    activeProducts,
    canEditProducts,
    hideAvgRate,
    hideSellingPriceBP
  );
  const heading = (field: keyof typeof activeBaleProductColumns.labels) =>
    productHeading(field, activeBaleProductColumns.labels[field], headers.render(field, "desktop"));

  return (
    <div ref={gridRef}>
      <DataTable
        rows={activeProducts}
        rowKey={(product) => product.id}
        wrapperClassName="rounded-none border-x-0 border-b-0 border-t-0 shadow-inner shadow-ink/20"
        cardsClassName="p-3"
        className="[&_tbody_tr:hover]:bg-brand-soft/70 [&_td]:border-border/70 [&_th]:border-border/80"
        rowProps={(product) => ({
          "data-testid": `row-product-${product.id}`,
          className: selectedIds.has(product.id) ? "bg-brand-soft/80" : "",
        })}
        columns={[
          productSelectColumn({
            products: activeProducts,
            selectedIds,
            toggleSelectAll,
            toggleSelectId,
            allTestId: "checkbox-select-all",
            rowTestId: "checkbox-product",
          }),
          {
            ...heading("articleCode"),
            className: "font-mono font-semibold text-foreground",
            cell: (product) => product.articleCode || "-",
          },
          {
            ...heading("name"),
            className: "font-medium",
            phone: "title",
            cell: (product) => (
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
            ),
          },
          {
            ...heading("nameAr"),
            className: "text-end font-medium text-foreground",
            cellProps: () => ({ dir: "rtl", lang: "ar" }),
            cell: (product) => product.nameAr || "—",
          },
          {
            ...heading("category"),
            cell: (product) => <CategoryBadge categoryMap={categoryMap} product={product} />,
          },
          {
            ...heading("source"),
            className: "text-sm text-foreground",
            cell: (product) => product.source || "—",
          },
          { ...heading("weight"), ...AMOUNT, cell: (product) => product.weightPerBaleKg || "-" },
          !hideAvgRate && {
            ...heading("productionPrice"),
            ...AMOUNT,
            cell: (product) => renderPrice(product, "productionPrice"),
          },
          !hideSellingPriceBP && {
            ...heading("sellingPrice"),
            ...AMOUNT,
            cell: (product) => renderPrice(product, "sellingPrice"),
          },
          {
            id: "actions",
            header: "",
            label: t("baleproducts.actions"),
            width: "60px",
            phone: "actions",
            cell: (product) =>
              canEditProducts && <EditProductButton product={product} setEditingProduct={setEditingProduct} />,
          },
        ]}
      />
    </div>
  );
}

function CategoryBadge({
  categoryMap,
  product,
}: {
  categoryMap: Map<number, string>;
  product: CompanyPriceTableProps["activeProducts"][number];
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <span className="inline-flex max-w-48 items-center rounded-full border border-brand-soft-border bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand-soft-foreground">
      {(product.categoryId && categoryMap.get(product.categoryId)) || t("baleproducts.uncategorized")}
    </span>
  );
}

function EditProductButton({
  product,
  setEditingProduct,
}: {
  product: CompanyPriceTableProps["activeProducts"][number];
  setEditingProduct: CompanyPriceTableProps["setEditingProduct"];
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <Button
      aria-label={t("baleproducts.edit")}
      size="icon"
      variant="ghost"
      onClick={() => setEditingProduct(product)}
      data-testid={`button-edit-product-${product.id}`}
    >
      <Pencil className="h-4 w-4" />
    </Button>
  );
}
