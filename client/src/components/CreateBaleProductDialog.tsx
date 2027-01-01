import { BaleGradeOptions } from "@/components/BaleGradeOptions";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Palette } from "lucide-react";
import { useCreateBaleProductDialogState, type CreateBaleProductDialogProps } from "./useCreateBaleProductDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { productNamesCatalog } from "@/i18n/catalog/product-names";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormNumberField } from "@/components/form-dialog/FormDialogFields";

export function CreateBaleProductDialog({ open, onOpenChange, adminAuth }: CreateBaleProductDialogProps) {
  const { t: mt } = useModuleTranslation(productNamesCatalog);
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { colors, canCreateProduct, categories, sources, form, createMutation } = useCreateBaleProductDialogState({
    onOpenChange,
    adminAuth,
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      submit={{
        whenInvalid: true,
        label: mt("product-names.createProduct"),
        pendingLabel: mt("product-names.creating"),
        hidden: !canCreateProduct,
        testId: "button-submit",
      }}
      onSubmit={(data) => (canCreateProduct ? createMutation.mutateAsync(data) : undefined)}
      otherErrors="caller"
      title={t("stock.bale.createBaleProduct")}
      description={t("stock.bale.languageNote")}
      cancel={{ label: t("stock.bale.cancel"), testId: "button-cancel" }}
      pending={createMutation.isPending}
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <GradeAndNameFields control={form.control} />
      <div className="grid grid-cols-2 gap-4">
        <FormField
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("stock.bale.category")}</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger data-testid="select-category">
                    <SelectValue placeholder={t("stock.bale.selectCategory")} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="none">{t("stock.bale.uncategorized")}</SelectItem>
                  {categories
                    ?.filter((category) => category.isActive)
                    .map((category) => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.nameAr && category.nameAr !== category.name
                          ? `${category.name} / ${category.nameAr}`
                          : category.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormNumberField
          control={form.control}
          name="weightPerBaleKg"
          label={t("stock.bale.weightBaleKg")}
          inputProps={{ placeholder: "45", step: "0.01" }}
          testId="input-weight"
        />
      </div>

      <FormField
        control={form.control}
        name="source"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("stock.bale.source")}</FormLabel>
            <FormControl>
              <Input
                {...field}
                placeholder={t("stock.bale.sourceHint")}
                list="create-product-sources"
                data-testid="input-source"
              />
            </FormControl>
            <datalist id="create-product-sources">
              {sources.map((source) => (
                <option key={source} value={source} />
              ))}
            </datalist>
            <FormMessage />
          </FormItem>
        )}
      />

      <div className="grid grid-cols-2 gap-4">
        <FormNumberField
          control={form.control}
          name="sellingPrice"
          label={t("stock.bale.sellingPrice")}
          inputProps={{ step: "0.01", min: "0" }}
          testId="input-selling-price"
        />
      </div>

      <ProductDescriptionFields control={form.control} />

      <LabelDesignColorField control={form.control} colors={colors} />
    </FormDialog>
  );
}

type CreateBaleProductDialogState = ReturnType<typeof useCreateBaleProductDialogState>;

function LabelDesignColorField({
  control,
  colors,
}: {
  control: CreateBaleProductDialogState["form"]["control"];
  colors: CreateBaleProductDialogState["colors"];
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <FormField
      control={control}
      name="labelDesignColor"
      render={({ field }) => (
        <FormItem>
          <FormLabel className="flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-muted-foreground" />
            {t("stock.bale.labelDesignColor")}
          </FormLabel>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="button-label-color-none"
              onClick={() => field.onChange("")}
              className={`px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${!field.value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover-elevate"}`}
            >
              {t("stock.bale.noDesign")}
            </button>
            {colors.map((option) => (
              <button
                type="button"
                key={option.value}
                data-testid={`button-label-color-${option.value}`}
                onClick={() => field.onChange(option.value)}
                className={`px-3 py-1.5 rounded-md border text-sm font-medium transition-colors ${field.value === option.value ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover-elevate"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function ProductDescriptionFields({ control }: { control: CreateBaleProductDialogState["form"]["control"] }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <FormField
        control={control}
        name="description"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("stock.bale.descriptionEnglish")}</FormLabel>
            <FormControl>
              <Textarea {...field} placeholder={t("stock.bale.productDetails")} data-testid="input-description" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="descriptionAr"
        render={({ field }) => (
          <FormItem>
            <FormLabel>الوصف — العربية</FormLabel>
            <FormControl>
              <Textarea {...field} placeholder="تفاصيل المنتج..." dir="rtl" data-testid="input-description-ar" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

function GradeAndNameFields({ control }: { control: CreateBaleProductDialogState["form"]["control"] }) {
  const { t: mt } = useModuleTranslation(productNamesCatalog);
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <>
      <FormField
        control={control}
        name="grade"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("stock.bale.grade")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger data-testid="select-create-grade">
                  <SelectValue placeholder={t("stock.bale.selectGrade")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <BaleGradeOptions />
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <FormTextField
          control={control}
          name="name"
          label={t("stock.bale.productNameEnglish")}
          inputProps={{ placeholder: mt("product-names.menBagCream20kg") }}
          testId="input-name"
        />
        <FormTextField
          control={control}
          name="nameAr"
          label="اسم المنتج — العربية"
          inputProps={{ placeholder: "حقيبة رجالية كريمي 20 كغ", dir: "rtl" }}
          testId="input-name-ar"
        />
      </div>
    </>
  );
}
