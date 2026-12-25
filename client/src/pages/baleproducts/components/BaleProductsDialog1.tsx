import { useCompany } from "@/contexts/CompanyContext";
import { germanGoodsBaleBannerForCompany } from "@/lib/germanGoodsBaleLabels";
import { AutomaticBaleLabelDesign } from "./AutomaticBaleLabelDesign";
import { Trash2, AlertTriangle, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useBaleProductsModel } from "../useBaleProductsModel";
import { changedProductFields } from "./changedProductFields";

type Model = ReturnType<typeof useBaleProductsModel>;

import { inferBaleGrade } from "@shared/baleArticleCodes";
import { BaleGradeOptions } from "@/components/BaleGradeOptions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog } from "@/i18n/catalog/baleproducts";

export function BaleProductsDialog1({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(baleproductsCatalog);
  const {
    designColors,
    editingProduct,
    setEditingProduct,
    editForm,
    setEditForm,
    setPendingDelete,
    hideAvgRate,
    hideSellingPriceBP,
    categories,
    sources,
    editProductMutation,
    deleteProductMutation,
  } = model;

  const { selectedCompany } = useCompany();
  const automaticColor = germanGoodsBaleBannerForCompany(editForm.articleCode, selectedCompany?.name);
  const selectedGrade = editForm.grade || inferBaleGrade(editForm.articleCode) || "";

  const handleSave = () => {
    if (!editingProduct || !editForm.name.trim()) return;

    // Price-only edits must not resend nullable catalog fields. In particular,
    // converting the stored decimal weight ("45.00") to a JS number (45)
    // previously made the cascade endpoint think the bale weight had changed.
    const payload = changedProductFields(editForm, editingProduct, Boolean(automaticColor));
    if (Object.keys(payload).length === 0) {
      setEditingProduct(null);
      return;
    }
    editProductMutation.mutate(payload);
  };

  return (
    <Dialog
      open={!!editingProduct}
      onOpenChange={(open) => {
        if (!open) setEditingProduct(null);
      }}
    >
      <DialogContent>
        <EditProductDialogHeader />
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-name">{t("baleproducts.nameLabel")}</Label>
            <Input
              id="edit-name"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              required
              data-testid="input-edit-product-name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-articleCode">{t("baleproducts.articleCode")}</Label>
            <Input
              id="edit-articleCode"
              value={editForm.articleCode}
              onChange={(e) => setEditForm({ ...editForm, articleCode: e.target.value })}
              className="font-mono"
              data-testid="input-edit-product-articleCode"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-weight">{t("baleproducts.weightPerBaleKg")}</Label>
            <NumericInput
              id="edit-weight"
              value={editForm.weightPerBaleKg}
              onChange={(e) => setEditForm({ ...editForm, weightPerBaleKg: e.target.value })}
              data-testid="input-edit-product-weight"
            />
          </div>
          {(!hideAvgRate || !hideSellingPriceBP) && (
            <div className="grid grid-cols-2 gap-3">
              {!hideAvgRate && (
                <div className="space-y-2">
                  <Label htmlFor="edit-productionPrice">{t("baleproducts.costPrice")}</Label>
                  <NumericInput
                    id="edit-productionPrice"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={editForm.productionPrice}
                    onChange={(e) => setEditForm({ ...editForm, productionPrice: e.target.value })}
                    data-testid="input-edit-product-production-price"
                  />
                </div>
              )}
              {!hideSellingPriceBP && (
                <div className="space-y-2">
                  <Label htmlFor="edit-sellingPrice">{t("baleproducts.sellPrice")}</Label>
                  <NumericInput
                    id="edit-sellingPrice"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={editForm.sellingPrice}
                    onChange={(e) => setEditForm({ ...editForm, sellingPrice: e.target.value })}
                    data-testid="input-edit-product-selling-price"
                  />
                </div>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label>{t("baleproducts.category")}</Label>
            <Select value={editForm.categoryId} onValueChange={(val) => setEditForm({ ...editForm, categoryId: val })}>
              <SelectTrigger aria-label={t("baleproducts.category")} data-testid="select-edit-product-category">
                <SelectValue placeholder={t("baleproducts.selectCategory")} />
              </SelectTrigger>
              <SelectContent>
                {categories?.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-product-source">{t("baleproducts.source")}</Label>
            <Input
              id="edit-product-source"
              value={editForm.source}
              onChange={(event) => setEditForm({ ...editForm, source: event.target.value })}
              placeholder={t("baleproducts.chooseTypeSource")}
              list="edit-product-sources"
              data-testid="input-edit-product-source"
            />
            <datalist id="edit-product-sources">
              {sources.map((source) => (
                <option key={source} value={source} />
              ))}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label>{t("baleproducts.grade")}</Label>
            <Select value={selectedGrade} onValueChange={(val) => setEditForm({ ...editForm, grade: val })}>
              <SelectTrigger aria-label={t("baleproducts.grade")} data-testid="select-edit-product-grade">
                <SelectValue placeholder={t("baleproducts.selectGrade")} />
              </SelectTrigger>
              <SelectContent>
                <BaleGradeOptions />
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-description">{t("baleproducts.description")}</Label>
            <Textarea
              id="edit-description"
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              data-testid="input-edit-product-description"
            />
          </div>
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5" />
              {t("baleproducts.labelDesignColor")}
            </Label>
            {automaticColor ? (
              <AutomaticBaleLabelDesign
                slug={automaticColor}
                colors={designColors}
                testId="automatic-edit-label-color"
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="button-label-color-none"
                    onClick={() => setEditForm({ ...editForm, labelDesignColor: "" })}
                    className={`px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${!editForm.labelDesignColor ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover-elevate"}`}
                  >
                    {t("baleproducts.noDesign")}
                  </button>
                  {designColors.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`button-label-color-${opt.value}`}
                      onClick={() => setEditForm({ ...editForm, labelDesignColor: opt.value })}
                      className={`px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${editForm.labelDesignColor === opt.value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover-elevate"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {editForm.labelDesignColor && (
                  <p className="text-xs text-muted-foreground">
                    {tNode("baleproducts.labelsProductPrint", {
                      label: (
                        <span className="font-medium">
                          {designColors.find((o) => o.value === editForm.labelDesignColor)?.label}
                        </span>
                      ),
                    })}
                  </p>
                )}
                {!editForm.labelDesignColor && (
                  <p className="text-xs text-muted-foreground">{t("baleproducts.labelsPrintNoDesign")}</p>
                )}
              </>
            )}
          </div>
          <div className="flex items-start gap-2 p-3 rounded-md bg-muted text-sm text-muted-foreground">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{t("baleproducts.changesNameWeight")}</span>
          </div>
          <div className="flex justify-between gap-2">
            <Button
              variant="destructive"
              onClick={() => {
                if (!editingProduct) return;
                const productId = editingProduct.id;
                setPendingDelete(() => () => deleteProductMutation.mutate(productId));
              }}
              disabled={deleteProductMutation.isPending}
              data-testid="button-delete-edit-product"
            >
              <Trash2 className="h-4 w-4 me-1" />
              {deleteProductMutation.isPending ? t("baleproducts.deleting") : t("baleproducts.delete")}
            </Button>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setEditingProduct(null)}
                data-testid="button-cancel-edit-product"
              >
                {t("baleproducts.cancel")}
              </Button>
              <Button
                onClick={handleSave}
                disabled={!editForm.name.trim() || editProductMutation.isPending}
                data-testid="button-save-edit-product"
              >
                {editProductMutation.isPending ? t("baleproducts.saving") : t("baleproducts.save")}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditProductDialogHeader() {
  const { t } = useModuleTranslation(baleproductsCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("baleproducts.editProduct")}</DialogTitle>
      <DialogDescription>{t("baleproducts.updateProductDetails")}</DialogDescription>
    </DialogHeader>
  );
}
