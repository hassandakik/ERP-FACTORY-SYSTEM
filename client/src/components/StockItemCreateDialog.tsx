import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStockItemCreateForm, type StockItemCreateDialogProps } from "./useStockItemCreateForm";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export function StockItemCreateDialog({ open, onOpenChange }: StockItemCreateDialogProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const stockItemCreateForm = useStockItemCreateForm(open, onOpenChange);
  const { stockGroups, stockGrades, stockCategories, form, createMutation, onSubmit, onInvalid } = stockItemCreateForm;

  const handleCancel = () => {
    form.reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="text-dialog-title">{t("stock-items.createStockItem")}</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={voidAsync(form.handleSubmit(onSubmit, onInvalid))} className="space-y-4 py-4" noValidate>
            <CodeAndNameFields form={form} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="uom"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("stock-items.unitOfMeasure")}</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder={t("stock-items.eGPiecesKg")} data-testid="input-uom" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="stockGroupId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("stock-items.stockGroup")}</FormLabel>
                    <Select
                      value={field.value?.toString() || ""}
                      onValueChange={(value) => field.onChange(parseInt(value))}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-stock-group">
                          <SelectValue placeholder={t("stock-items.selectAGroupRequired")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {stockGroups.map((group) => (
                          <SelectItem key={group.id} value={group.id.toString()}>
                            {group.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {stockGrades.length > 0 && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="gradeId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("stock-items.grade")}</FormLabel>
                      <Select
                        value={field.value?.toString() || "none"}
                        onValueChange={(value) => field.onChange(value === "none" ? null : parseInt(value))}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-grade">
                            <SelectValue placeholder={t("stock-items.selectGradeOptional")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">{t("stock-items.noGrade")}</SelectItem>
                          {stockGrades.map((grade) => (
                            <SelectItem key={grade.id} value={grade.id.toString()}>
                              {grade.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="categoryId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("stock-items.category")}</FormLabel>
                      <Select
                        value={field.value?.toString() || "none"}
                        onValueChange={(value) => field.onChange(value === "none" ? null : parseInt(value))}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-category">
                            <SelectValue placeholder={t("stock-items.selectCategoryOptional")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">{t("stock-items.noCategory")}</SelectItem>
                          {stockCategories.map((cat) => (
                            <SelectItem key={cat.id} value={cat.id.toString()}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-4" style={{ display: "none" }}>
              <FormField
                control={form.control}
                name="openingQty"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("stock-items.openingQty")}</FormLabel>
                    <FormControl>
                      <NumericInput {...field} value={field.value ?? ""} step="0.001" placeholder="0" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="openingRate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("stock-items.openingRate")}</FormLabel>
                    <FormControl>
                      <NumericInput {...field} value={field.value ?? ""} step="0.01" placeholder="0.00" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="openingValue"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("stock-items.openingValue")}</FormLabel>
                    <FormControl>
                      <NumericInput {...field} value={field.value ?? ""} step="0.01" placeholder="0.00" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleCancel}
                disabled={createMutation.isPending}
                data-testid="button-cancel"
              >
                {t("stock-items.cancel")}
              </Button>
              <Button type="submit" disabled={createMutation.isPending} data-testid="button-create">
                {createMutation.isPending ? t("stock-items.creating") : t("stock-items.createItem")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function CodeAndNameFields({ form }: { form: ReturnType<typeof useStockItemCreateForm>["form"] }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField
        control={form.control}
        name="code"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("stock-items.code")}</FormLabel>
            <FormControl>
              <Input {...field} placeholder={t("stock-items.eGItem001")} data-testid="input-code" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="name"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("stock-items.name")}</FormLabel>
            <FormControl>
              <Input {...field} placeholder={t("stock-items.itemName")} data-testid="input-name" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
