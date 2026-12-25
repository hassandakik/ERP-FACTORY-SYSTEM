// Extracted from ./BaleProducts.tsx
import { Plus, ChevronDown, ChevronRight, Tags, Pencil, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { Input } from "@/components/ui/input";
import { ViewUsd } from "@/components/ViewUsd";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useBaleProductsModel } from "./useBaleProductsModel";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

/** A stored price as a number; shown only when it is above zero. */
function priceValue(price: string | null | undefined): number {
  return parseFloat(price || "0");
}

export function BaleProductsCategoryManager({
  canCreateCategory,
  newCategoryName,
  setNewCategoryName,
  createCategoryMutation,
  categories,
  mhd,
  products,
  expandedCategories,
  editingCategory,
  setEditingCategory,
  updateCategoryMutation,
  setExpandedCategories,
  canChangeExistingRecords,
  setPendingDelete,
  deleteCategoryMutation,
  hideAvgRate,
  hideSellingPriceBP,
}: {
  canCreateCategory: boolean;
  newCategoryName: string;
  setNewCategoryName: Dispatch<SetStateAction<string>>;
  createCategoryMutation: ReturnType<typeof useBaleProductsModel>["createCategoryMutation"];
  categories:
    | {
        id: number;
        companyId: number;
        name: string;
        nameAr: string | null;
        deletedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
        isActive: boolean;
      }[]
    | undefined;
  mhd: ReturnType<typeof useFactoryMhdView>;
  products: ReturnType<typeof useBaleProductsModel>["products"];
  expandedCategories: Set<number>;
  editingCategory: { id: number; name: string } | null;
  setEditingCategory: Dispatch<SetStateAction<{ id: number; name: string } | null>>;
  updateCategoryMutation: ReturnType<typeof useBaleProductsModel>["updateCategoryMutation"];
  setExpandedCategories: Dispatch<SetStateAction<Set<number>>>;
  canChangeExistingRecords: boolean;
  setPendingDelete: Dispatch<SetStateAction<(() => void) | null>>;
  deleteCategoryMutation: ReturnType<typeof useBaleProductsModel>["deleteCategoryMutation"];
  hideAvgRate: boolean;
  hideSellingPriceBP: boolean;
}) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const stopEditing = () => setEditingCategory(null);
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <Tags className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{t("baleproducts.productCategories")}</span>
      </div>
      <div className="px-4 py-4 space-y-4">
        {canCreateCategory && (
          <div className="flex gap-2">
            <Input
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder={t("baleproducts.newCategoryName")}
              data-testid="input-new-category"
              onKeyDown={(e) => {
                if (e.key === "Enter" && newCategoryName.trim()) {
                  createCategoryMutation.mutate(newCategoryName.trim());
                }
              }}
            />
            <Button
              onClick={() => {
                if (newCategoryName.trim()) createCategoryMutation.mutate(newCategoryName.trim());
              }}
              disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
              data-testid="button-add-category"
            >
              <Plus className="h-4 w-4 me-2" />
              {t("baleproducts.add")}
            </Button>
          </div>
        )}
        {categories && categories.length > 0 ? (
          <div className="space-y-1">
            {categories.map((cat) => {
              const catProducts = mhd.sortRows(
                (products ?? []).filter((p) => p.categoryId === cat.id),
                (p) => p.articleCode
              );
              const isExpanded = expandedCategories.has(cat.id);
              return (
                <div key={cat.id} className="rounded-md border overflow-hidden">
                  {/* Category header row */}
                  <div className="flex items-center justify-between gap-2 p-2 bg-muted/30">
                    {editingCategory?.id === cat.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <Input
                          value={editingCategory.name}
                          onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                          aria-label={t("baleproducts.category")}
                          data-testid={`input-edit-category-${cat.id}`}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && editingCategory.name.trim()) {
                              updateCategoryMutation.mutate({ id: cat.id, name: editingCategory.name.trim() });
                            }
                            if (e.key === "Escape") stopEditing();
                          }}
                        />
                        <Button
                          size="sm"
                          onClick={() =>
                            updateCategoryMutation.mutate({ id: cat.id, name: editingCategory.name.trim() })
                          }
                          disabled={!editingCategory.name.trim()}
                          data-testid={`button-save-category-${cat.id}`}
                        >
                          {t("baleproducts.save")}
                        </Button>
                        <Button aria-label={t("baleproducts.cancel")} size="icon" variant="ghost" onClick={stopEditing}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <button
                          className="flex items-center gap-2 flex-1 text-start min-w-0"
                          onClick={() =>
                            setExpandedCategories((prev) => {
                              const next = new Set(prev);
                              if (next.has(cat.id)) next.delete(cat.id);
                              else next.add(cat.id);
                              return next;
                            })
                          }
                          data-testid={`button-expand-category-${cat.id}`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" />
                          )}
                          <span className="font-medium" data-testid={`text-category-${cat.id}`}>
                            {cat.name}
                          </span>
                          {!cat.isActive && <Badge variant="outline">{t("baleproducts.inactive")}</Badge>}
                          <span className="text-xs text-muted-foreground ms-1">({catProducts.length})</span>
                        </button>
                        {canChangeExistingRecords && (
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              aria-label={t("baleproducts.edit")}
                              size="icon"
                              variant="ghost"
                              onClick={() => setEditingCategory({ id: cat.id, name: cat.name })}
                              data-testid={`button-edit-category-${cat.id}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              aria-label={t("baleproducts.delete")}
                              size="icon"
                              variant="ghost"
                              onClick={() => setPendingDelete(() => () => deleteCategoryMutation.mutate(cat.id))}
                              disabled={deleteCategoryMutation.isPending}
                              data-testid={`button-delete-category-${cat.id}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Expanded products list */}
                  {isExpanded && (
                    <div className="border-t">
                      {catProducts.length === 0 ? (
                        <p className="text-xs text-muted-foreground px-4 py-2">
                          {t("baleproducts.noProductsCategory")}
                        </p>
                      ) : (
                        <MobileCardsTable className="w-full text-sm">
                          <CodeSection hideAvgRate={hideAvgRate} hideSellingPriceBP={hideSellingPriceBP} />
                          <tbody>
                            {catProducts.map((p) => (
                              <tr
                                key={p.id}
                                className="border-b last:border-0 hover-elevate"
                                data-testid={`row-cat-product-${p.id}`}
                              >
                                <td className="px-4 py-1.5 font-mono text-xs text-muted-foreground">{p.articleCode}</td>
                                <td className="px-4 py-1.5 font-medium">
                                  {mhd.nameFor(p.articleCode, p.name)}
                                  {p.active === false && (
                                    <Badge variant="outline" className="ms-2 text-xs">
                                      {t("baleproducts.hidden")}
                                    </Badge>
                                  )}
                                </td>
                                {!hideAvgRate && (
                                  <td className="px-4 py-1.5 text-end tabular-nums text-xs">
                                    {parseFloat(p.productionPrice || "0") > 0 ? (
                                      <ViewUsd value={priceValue(p.productionPrice)} precision={2} />
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                )}
                                {!hideSellingPriceBP && (
                                  <td className="px-4 py-1.5 text-end tabular-nums text-xs">
                                    {parseFloat(p.sellingPrice || "0") > 0 ? (
                                      <ViewUsd value={priceValue(p.sellingPrice)} precision={2} />
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </td>
                                )}
                                <td className="px-4 py-1.5 text-end tabular-nums text-xs text-muted-foreground">
                                  {p.weightPerBaleKg
                                    ? t("baleproducts.kg", { weightPerBaleKg: String(p.weightPerBaleKg) })
                                    : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </MobileCardsTable>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title={t("baleproducts.noCategoriesYet")} />
        )}
      </div>
    </div>
  );
}

function CodeSection({ hideAvgRate, hideSellingPriceBP }: { hideAvgRate: boolean; hideSellingPriceBP: boolean }) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted">
      <tr className="border-b bg-muted/10">
        <th className="text-start px-4 py-1.5 text-xs font-medium text-muted-foreground">{t("baleproducts.code")}</th>
        <th className="text-start px-4 py-1.5 text-xs font-medium text-muted-foreground">{t("baleproducts.name")}</th>
        {!hideAvgRate && (
          <th className="text-end px-4 py-1.5 text-xs font-medium text-muted-foreground">
            {t("baleproducts.prodPrice")}
          </th>
        )}
        {!hideSellingPriceBP && (
          <th className="text-end px-4 py-1.5 text-xs font-medium text-muted-foreground">
            {t("baleproducts.sellPrice")}
          </th>
        )}
        <th className="text-end px-4 py-1.5 text-xs font-medium text-muted-foreground">Wt/Bale</th>
      </tr>
    </thead>
  );
}
