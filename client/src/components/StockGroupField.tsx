import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { MasterDataCreateDialog } from "@/pages/accountingcreate/MasterDataCreateDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import type { useStockItemCreateForm } from "./useStockItemCreateForm";

/** Stock group of a new item, with a button to create a missing group without leaving the form. */
export function StockGroupField({
  form,
  stockGroups,
}: Pick<ReturnType<typeof useStockItemCreateForm>, "form" | "stockGroups">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { canCreate } = useExistingRecordChangeAccess();
  const [creating, setCreating] = useState(false);
  return (
    <FormField
      control={form.control}
      name="stockGroupId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("stock-items.stockGroup")}</FormLabel>
          <div className="flex items-center gap-2">
            <Select value={field.value?.toString() || ""} onValueChange={(value) => field.onChange(parseInt(value))}>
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
            {canCreate("POST", API.stockGroups.list.path) && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => setCreating(true)}
                aria-label={t("stock-items.newStockGroup")}
                title={t("stock-items.newStockGroup")}
                data-testid="button-new-stock-group"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
          <FormMessage />
          <MasterDataCreateDialog
            entityType="stockGroup"
            open={creating}
            onOpenChange={setCreating}
            onCreated={(group) => form.setValue("stockGroupId", group.id, { shouldValidate: true })}
          />
        </FormItem>
      )}
    />
  );
}
