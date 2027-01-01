import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStockItemCreateForm, type StockItemCreateDialogProps } from "./useStockItemCreateForm";
import { StockGroupField } from "./StockGroupField";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";

export function StockItemCreateDialog({ open, onOpenChange }: StockItemCreateDialogProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { stockGroups, stockGrades, stockCategories, form, createMutation, onSubmit, onInvalid } =
    useStockItemCreateForm(open, onOpenChange);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      submit={{
        whenInvalid: true,
        label: t("stock-items.createItem"),
        pendingLabel: t("stock-items.creating"),
        testId: "button-create",
      }}
      onSubmit={onSubmit}
      onInvalid={onInvalid}
      otherErrors="caller"
      title={<span data-testid="text-dialog-title">{t("stock-items.createStockItem")}</span>}
      cancel={{ label: t("stock-items.cancel"), testId: "button-cancel" }}
      pending={createMutation.isPending}
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <CodeAndNameFields form={form} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormTextField
          control={form.control}
          name="uom"
          label={t("stock-items.unitOfMeasure")}
          inputProps={{ placeholder: t("stock-items.eGPiecesKg") }}
          testId="input-uom"
        />
        <StockGroupField form={form} stockGroups={stockGroups} />
      </div>

      {stockGrades.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <OptionalIdSelect
            form={form}
            name="gradeId"
            label={t("stock-items.grade")}
            placeholder={t("stock-items.selectGradeOptional")}
            emptyLabel={t("stock-items.noGrade")}
            options={stockGrades}
            testId="select-grade"
          />
          <OptionalIdSelect
            form={form}
            name="categoryId"
            label={t("stock-items.category")}
            placeholder={t("stock-items.selectCategoryOptional")}
            emptyLabel={t("stock-items.noCategory")}
            options={stockCategories}
            testId="select-category"
          />
        </div>
      )}
    </FormDialog>
  );
}

/** A choice stored as a number, or null for "none". */
function OptionalIdSelect({
  form,
  name,
  label,
  placeholder,
  emptyLabel,
  options,
  testId,
}: {
  form: ReturnType<typeof useStockItemCreateForm>["form"];
  name: "gradeId" | "categoryId";
  label: string;
  placeholder: string;
  emptyLabel: string;
  options: ReadonlyArray<{ id: number; name: string }>;
  testId: string;
}) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <Select
            value={field.value?.toString() || "none"}
            onValueChange={(value) => field.onChange(value === "none" ? null : parseInt(value))}
          >
            <FormControl>
              <SelectTrigger data-testid={testId}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="none">{emptyLabel}</SelectItem>
              {options.map((option) => (
                <SelectItem key={option.id} value={option.id.toString()}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function CodeAndNameFields({ form }: { form: ReturnType<typeof useStockItemCreateForm>["form"] }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormTextField
        control={form.control}
        name="code"
        label={t("stock-items.code")}
        inputProps={{ placeholder: t("stock-items.eGItem001") }}
        testId="input-code"
      />
      <FormTextField
        control={form.control}
        name="name"
        label={t("stock-items.name")}
        inputProps={{ placeholder: t("stock-items.itemName") }}
        testId="input-name"
      />
    </div>
  );
}
