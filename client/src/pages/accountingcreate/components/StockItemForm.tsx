import type { AccountingForm, AccountingFormSubmit, AccountingFormValues, StockGroupOption } from "../types";
/**
 * StockItemForm — extracted sub-component.
 *
 * Extracted from AccountingCreate.tsx during the Phase 4 god-file split.
 */
import { CreateFormShell } from "./CreateFormShell";
import { Package } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useQuery } from "@tanstack/react-query";

import { FormButtons } from "./FormButtons";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateText, accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";

const stockItemFormDescription = () => accountingcreateText("accountingcreate.createTheItemFirstStock");

const stockItemCreationNote = () => accountingcreateText("accountingcreate.quantityOpeningValueAndReorder");

export // Stock Item Form Component
function StockItemForm({
  form,
  onSubmit,
  onCancel,
  isPending,
}: {
  form: AccountingForm;
  onSubmit: AccountingFormSubmit;
  onCancel: () => void;
  isPending: boolean;
}) {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  const { data: stockGroups = [] } = useQuery<StockGroupOption[]>({
    queryKey: [API.stockGroups.list.path],
  });

  return (
    <CreateFormShell icon={Package} title={t("accountingcreate.newStockItem")} description={stockItemFormDescription()}>
      <Form {...form}>
        <form
          noValidate
          onSubmit={voidAsync(form.handleSubmit((data: AccountingFormValues) => onSubmit(data, false)))}
          className="space-y-6"
        >
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-2">
            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.code")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.item001")} data-testid="input-code" />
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
                  <FormLabel>{t("accountingcreate.name")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.premiumCottonBale")} data-testid="input-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <StockGroupField form={form} stockGroups={stockGroups} />

            <FormField
              control={form.control}
              name="uom"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.unitOfMeasure")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.eGPcsKg")} data-testid="input-uom" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="sellingPrice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.sellingPrice")}</FormLabel>
                  <FormControl>
                    <NumericInput {...field} step="0.01" placeholder="0.00" data-testid="input-selling-price" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="active"
              render={({ field }) => (
                <FormItem className="flex items-center gap-2 space-y-0 pt-8">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} data-testid="checkbox-active" />
                  </FormControl>
                  <FormLabel className="mt-0!">{t("accountingcreate.active")}</FormLabel>
                </FormItem>
              )}
            />
          </div>

          <p className="text-xs text-muted-foreground">{stockItemCreationNote()}</p>
          <FormButtons onCancel={onCancel} isPending={isPending} submitLabel={t("accountingcreate.createItem")} />
        </form>
      </Form>
    </CreateFormShell>
  );
}

// Reusable Form Buttons Component

function StockGroupField({ form, stockGroups }: { form: AccountingForm; stockGroups: StockGroupOption[] }) {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  return (
    <FormField
      control={form.control}
      name="stockGroupId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("accountingcreate.stockGroup")}</FormLabel>
          <Select
            onValueChange={(v) => field.onChange(v ? parseInt(v) : undefined)}
            value={field.value?.toString() || ""}
          >
            <FormControl>
              <SelectTrigger data-testid="select-stock-group">
                <SelectValue placeholder={t("accountingcreate.none")} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {stockGroups.map((grp) => (
                <SelectItem key={grp.id} value={grp.id.toString()}>
                  {grp.name}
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
