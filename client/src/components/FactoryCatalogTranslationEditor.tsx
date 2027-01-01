import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog, productNamesText } from "@/i18n/catalog/product-names";
import { useSaveAction } from "@/hooks/use-save-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";

interface ProductOption {
  id: number;
  articleCode: string;
  nameEn?: string | null;
  name?: string | null;
  nameAr?: string | null;
  descriptionAr?: string | null;
}

interface CategoryOption {
  id: number;
  nameEn?: string | null;
  name?: string | null;
  nameAr?: string | null;
}

async function patchJson(path: string, body: unknown): Promise<void> {
  const response = await fetch(path, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || productNamesText("product-names.unableToUpdateTranslation"));
}

const catalogEditorSchema = z.object({
  tab: z.enum(["product", "category"]),
  productId: z.string(),
  categoryId: z.string(),
  productNameAr: z.string(),
  descriptionAr: z.string(),
  categoryNameAr: z.string(),
});

export function FactoryCatalogTranslationEditor() {
  const { t } = useModuleTranslation(productNamesCatalog);
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(catalogEditorSchema, {
    tab: "product",
    productId: "",
    categoryId: "",
    productNameAr: "",
    descriptionAr: "",
    categoryNameAr: "",
  });
  const [tab, setTab] = useFormDialogValue(form, "tab");
  const [productId, setProductId] = useFormDialogValue(form, "productId");
  const [categoryId, setCategoryId] = useFormDialogValue(form, "categoryId");
  const [productNameAr, setProductNameAr] = useFormDialogValue(form, "productNameAr");
  const [descriptionAr, setDescriptionAr] = useFormDialogValue(form, "descriptionAr");
  const [categoryNameAr, setCategoryNameAr] = useFormDialogValue(form, "categoryNameAr");
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const { data: products = [] } = useQuery<ProductOption[]>({
    queryKey: companyQueryKey(API.factory.baleProducts.path, companyId, "translation-editor"),
    queryFn: async () => {
      const response = await fetch("/api/factory/bale-products?lang=en", { credentials: "include" });
      if (!response.ok) throw new Error(t("product-names.unableToLoadProducts"));
      return response.json();
    },
    enabled: open,
  });
  const { data: categories = [] } = useQuery<CategoryOption[]>({
    queryKey: companyQueryKey(API.factory.categories.path, companyId, "translation-editor"),
    queryFn: async () => {
      const response = await fetch("/api/factory/categories?lang=en", { credentials: "include" });
      if (!response.ok) throw new Error(t("product-names.unableToLoadCategories"));
      return response.json();
    },
    enabled: open,
  });

  const selectedProduct = useMemo(
    () => products.find((product) => String(product.id) === productId),
    [productId, products]
  );
  const selectedCategory = useMemo(
    () => categories.find((category) => String(category.id) === categoryId),
    [categoryId, categories]
  );

  useEffect(() => {
    setProductNameAr(selectedProduct?.nameAr ?? "");
    setDescriptionAr(selectedProduct?.descriptionAr ?? "");
  }, [selectedProduct, setProductNameAr, setDescriptionAr]);
  useEffect(() => setCategoryNameAr(selectedCategory?.nameAr ?? ""), [selectedCategory, setCategoryNameAr]);

  const productMutation = useSaveAction({
    mutationFn: () =>
      patchJson(`/api/factory/bale-products/${productId}`, {
        nameAr: productNameAr.trim() || null,
        descriptionAr: descriptionAr.trim() || null,
      }),
    invalidate: [[API.factory.baleProducts.path]],
    waitForRefresh: true,
    success: t("product-names.arabicProduct"),
    errorTitle: t("product-names.updateFailed"),
  });

  const categoryMutation = useSaveAction({
    mutationFn: () =>
      patchJson(`/api/factory/categories/${categoryId}`, {
        nameAr: categoryNameAr.trim() || null,
      }),
    invalidate: [[API.factory.categories.path], [API.factory.baleProducts.path]],
    waitForRefresh: true,
    success: t("product-names.arabicCategory"),
    errorTitle: t("product-names.updateFailed"),
  });

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Languages className="me-1.5 h-3.5 w-3.5" />
        {t("product-names.editArabic")}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={t("product-names.editArabicCatalog")}
        description={t("product-names.updateArabicText")}
        contentClassName="max-w-2xl"
        form={form}
        resetValues={() => ({ ...form.getValues(), tab: "product" })}
        onSubmit={() => (tab === "product" ? productMutation.mutateAsync() : categoryMutation.mutateAsync())}
        otherErrors="caller"
        confirmDiscard={false}
        submitKey="none"
        cancel={{ hidden: true }}
        submit={{
          label: tab === "product" ? t("product-names.saveProduct") : t("product-names.saveCategory"),
          pendingLabel: t("product-names.saving"),
          disabled: tab === "product" ? !productId : !categoryId,
        }}
        pending={productMutation.isPending || categoryMutation.isPending}
      >
        <Tabs dir="ltr" value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
          <TabsList aria-label={t("product-names.dialogSections")}>
            <TabsTrigger value="product">{t("product-names.product")}</TabsTrigger>
            <TabsTrigger value="category">{t("product-names.category")}</TabsTrigger>
          </TabsList>
          <TabsContent value="product" className="space-y-4 pt-3">
            <ExistingProductPicker productId={productId} products={products} setProductId={setProductId} />
            <ArabicProductNameSection productNameAr={productNameAr} setProductNameAr={setProductNameAr} />
            <div className="space-y-2">
              <Label htmlFor="translation-description-ar">{t("product-names.arabicDescription")}</Label>
              <Textarea
                id="translation-description-ar"
                dir="rtl"
                value={descriptionAr}
                onChange={(event) => setDescriptionAr(event.target.value)}
              />
            </div>
          </TabsContent>
          <TabsContent value="category" className="space-y-4 pt-3">
            <div className="space-y-2">
              <Label>{t("product-names.existingCategory")}</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("product-names.selectCategory")} />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={String(category.id)}>
                      {category.nameEn || category.name || t("product-names.categoryLabel", { id: category.id })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="translation-category-ar">{t("product-names.arabicCategoryName")}</Label>
              <Input
                id="translation-category-ar"
                dir="rtl"
                value={categoryNameAr}
                onChange={(event) => setCategoryNameAr(event.target.value)}
              />
            </div>
          </TabsContent>
        </Tabs>
      </FormDialog>
    </>
  );
}

function ArabicProductNameSection({
  productNameAr,
  setProductNameAr,
}: {
  productNameAr: string;
  setProductNameAr: (value: string) => void;
}) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <div className="space-y-2">
      <Label htmlFor="translation-product-ar">{t("product-names.arabicProductName")}</Label>
      <Input
        id="translation-product-ar"
        dir="rtl"
        value={productNameAr}
        onChange={(event) => setProductNameAr(event.target.value)}
      />
    </div>
  );
}

/** The product whose Arabic text is edited. */
function ExistingProductPicker({
  productId,
  products,
  setProductId,
}: {
  productId: string;
  products: ProductOption[];
  setProductId: (value: string) => void;
}) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <div className="space-y-2">
      <Label>{t("product-names.existingProduct")}</Label>
      <Select value={productId} onValueChange={setProductId}>
        <SelectTrigger>
          <SelectValue placeholder={t("product-names.selectArticleCode")} />
        </SelectTrigger>
        <SelectContent>
          {products.map((product) => (
            <SelectItem key={product.id} value={String(product.id)}>
              {product.articleCode} — {product.nameEn || product.name || product.articleCode}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
