import type { AccountingForm, AccountingFormSubmit } from "../types";
/**
 * LocationForm — extracted sub-component.
 *
 * Extracted from AccountingCreate.tsx during the Phase 4 god-file split.
 */
import { CreateFormShell } from "./CreateFormShell";
import { MapPin } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { FormButtons } from "./FormButtons";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";

export // Location Form Component
function LocationForm({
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
  return (
    <CreateFormShell
      icon={MapPin}
      title={t("accountingcreate.newLocation")}
      description={t("accountingcreate.addWarehouseShop")}
    >
      <Form {...form}>
        <form noValidate onSubmit={voidAsync(form.handleSubmit((data) => onSubmit(data)))} className="space-y-6">
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-2">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.name")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.eGMainWarehouse")} data-testid="input-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <p className="text-xs text-muted-foreground">{t("accountingcreate.location")}</p>
          <FormButtons onCancel={onCancel} isPending={isPending} submitLabel={t("accountingcreate.createLocation")} />
        </form>
      </Form>
    </CreateFormShell>
  );
}

// Ledger Account Form Component
