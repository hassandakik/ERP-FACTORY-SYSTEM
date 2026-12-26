// Extracted from ./StockItemDetailsDialogView.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TabsContent } from "@/components/ui/tabs";
import { Edit, Save, X } from "lucide-react";
import { useStockItemDetailsDialogViewState } from "./useStockItemDetailsDialogViewState";
import { LoadingState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { type StockCategory } from "@/components/stockitemdetailsdialog/types";

import { type Dispatch, type SetStateAction } from "react";

export function StockItemDetailsDialogDetailsTab({
  editedCategoryId,
  editedCode,
  editedName,
  editedStockGroupId,
  editedUom,
  handleEditDetails,
  handleSaveDetails,
  isEditingDetails,
  loadingItem,
  setEditedCategoryId,
  setEditedCode,
  setEditedName,
  setEditedStockGroupId,
  setEditedUom,
  setIsEditingDetails,
  stockCategories,
  stockGroups,
  stockItem,
  updateItemMutation,
}: Pick<
  ReturnType<typeof useStockItemDetailsDialogViewState>,
  | "editedCategoryId"
  | "editedCode"
  | "editedName"
  | "editedStockGroupId"
  | "editedUom"
  | "handleEditDetails"
  | "handleSaveDetails"
  | "isEditingDetails"
  | "loadingItem"
  | "setEditedCategoryId"
  | "setEditedCode"
  | "setEditedName"
  | "setEditedStockGroupId"
  | "setEditedUom"
  | "setIsEditingDetails"
  | "stockCategories"
  | "stockGroups"
  | "stockItem"
  | "updateItemMutation"
>) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const renderStockGroup = (item: NonNullable<typeof stockItem>) =>
    isEditingDetails ? (
      <Select
        value={editedStockGroupId?.toString() || ""}
        onValueChange={(value) => setEditedStockGroupId(value ? parseInt(value) : null)}
      >
        <SelectTrigger aria-label={t("stock-items.stockGroup2")} data-testid="select-stock-group">
          <SelectValue placeholder={t("stock-items.selectStockGroup2")} />
        </SelectTrigger>
        <SelectContent>
          {stockGroups.map((group) => (
            <SelectItem key={group.id} value={group.id.toString()}>
              {group.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : (
      <p className="text-sm p-2 bg-muted rounded-sm" data-testid="text-stock-group">
        {stockGroups.find((g) => g.id === item.stockGroupId)?.name || t("stock-items.uncategorized")}
      </p>
    );
  const renderArticleCode = (item: NonNullable<typeof stockItem>) =>
    isEditingDetails ? (
      <Input id="code" value={editedCode} onChange={(e) => setEditedCode(e.target.value)} data-testid="input-code" />
    ) : (
      <p className="text-sm font-mono p-2 bg-muted rounded-sm" data-testid="text-code">
        {item.code}
      </p>
    );
  const renderCategory = (item: NonNullable<typeof stockItem>) => (
    <p className="text-sm p-2 bg-muted rounded-sm" data-testid="text-category">
      {stockCategories.find((c) => c.id === item.categoryId)?.name || "—"}
    </p>
  );
  return (
    <TabsContent value="details" className="space-y-4 mt-4">
      <div className="border-b pb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">{t("stock-items.itemDetails")}</h3>
          {!isEditingDetails ? (
            <Button onClick={handleEditDetails} variant="outline" size="sm" data-testid="button-edit-details">
              <Edit className="h-4 w-4 me-2" />
              {t("stock-items.edit")}
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                onClick={handleSaveDetails}
                size="sm"
                disabled={updateItemMutation.isPending}
                data-testid="button-save-details"
              >
                <Save className="h-4 w-4 me-2" />
                {t("stock-items.save")}
              </Button>
              <Button
                onClick={() => setIsEditingDetails(false)}
                variant="outline"
                size="sm"
                disabled={updateItemMutation.isPending}
                data-testid="button-cancel-details"
              >
                <X className="h-4 w-4 me-2" />
                {t("stock-items.cancel")}
              </Button>
            </div>
          )}
        </div>
        {loadingItem ? (
          <LoadingState className="py-8" />
        ) : stockItem ? (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="code">{t("stock-items.code2")}</Label>
              {renderArticleCode(stockItem)}
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">{t("stock-items.name2")}</Label>
              {isEditingDetails ? (
                <Input
                  id="name"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  data-testid="input-name"
                />
              ) : (
                <p className="text-sm p-2 bg-muted rounded-sm" data-testid="text-name">
                  {stockItem.name}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="uom">{t("stock-items.unitOfMeasure2")}</Label>
              {isEditingDetails ? (
                <Input
                  id="uom"
                  value={editedUom}
                  onChange={(e) => setEditedUom(e.target.value)}
                  data-testid="input-uom"
                />
              ) : (
                <p className="text-sm p-2 bg-muted rounded-sm" data-testid="text-uom">
                  {stockItem.uom}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="stockGroup">{t("stock-items.stockGroup2")}</Label>
              {renderStockGroup(stockItem)}
            </div>
            {stockCategories.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="category">{t("stock-items.category")}</Label>
                {isEditingDetails ? (
                  <CategorySelect
                    editedCategoryId={editedCategoryId}
                    setEditedCategoryId={setEditedCategoryId}
                    stockCategories={stockCategories}
                  />
                ) : (
                  renderCategory(stockItem)
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </TabsContent>
  );
}

function CategorySelect({
  editedCategoryId,
  setEditedCategoryId,
  stockCategories,
}: {
  editedCategoryId: number | null;
  setEditedCategoryId: Dispatch<SetStateAction<number | null>>;
  stockCategories: StockCategory[];
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <Select
      value={editedCategoryId?.toString() || "none"}
      onValueChange={(value) => setEditedCategoryId(value === "none" ? null : parseInt(value))}
    >
      <SelectTrigger aria-label={t("stock-items.category")} data-testid="select-category">
        <SelectValue placeholder={t("stock-items.selectCategory")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{t("stock-items.noCategory")}</SelectItem>
        {stockCategories.map((cat) => (
          <SelectItem key={cat.id} value={cat.id.toString()}>
            {cat.name}
            {!cat.active ? ` ${t("stock-items.inactive")}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
