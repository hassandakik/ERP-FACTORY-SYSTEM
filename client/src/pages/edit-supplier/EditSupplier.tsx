import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useEditSupplierState } from "./useEditSupplierState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { editSupplierCatalog } from "@/i18n/catalog/edit-supplier";

export default function EditSupplier() {
  const { t } = useModuleTranslation(editSupplierCatalog);
  const { navigate, handleBack, isLoading, supplier, stockGroups, form, updateMutation, onSubmit } =
    useEditSupplierState();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!supplier) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("edit-supplier.supplierNotFound")} onBack={handleBack} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("edit-supplier.editSupplier")}
        subtitle={t("edit-supplier.updateSupplierInformationAnd")}
        onBack={handleBack}
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("edit-supplier.supplierDetails")}</CardTitle>
          <CardDescription>{t("edit-supplier.updateSupplier")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-6" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("edit-supplier.code")}</FormLabel>
                      <FormControl>
                        <Input placeholder={t("edit-supplier.sup001")} {...field} data-testid="input-code" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="legalName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("edit-supplier.legalName")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("edit-supplier.acmeCorporation")}
                          {...field}
                          data-testid="input-legalName"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="openingBalance"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("edit-supplier.openingBalance")}</FormLabel>
                      <FormControl>
                        <NumericInput step="0.01" placeholder="0.00" {...field} data-testid="input-openingBalance" />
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
                      <FormLabel>{t("edit-supplier.linkedStockGroup")}</FormLabel>
                      <Select
                        value={field.value ? String(field.value) : "__none__"}
                        onValueChange={(v) => field.onChange(v === "__none__" ? null : Number(v))}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-stock-group">
                            <SelectValue placeholder={t("edit-supplier.noStockGroupLinked")} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__none__">{t("edit-supplier.noStockGroupLinked")}</SelectItem>
                          {stockGroups.map((g) => (
                            <SelectItem key={g.id} value={String(g.id)}>
                              {g.name}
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
                  name="active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0 pt-8">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="checkbox-active"
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel>{t("edit-supplier.active")}</FormLabel>
                      </div>
                    </FormItem>
                  )}
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-4">
                <CancelButton navigate={navigate} />
                <Button type="submit" disabled={updateMutation.isPending} data-testid="button-save">
                  {updateMutation.isPending ? t("edit-supplier.saving") : t("edit-supplier.save")}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}

function CancelButton({ navigate }: { navigate: ReturnType<typeof useEditSupplierState>["navigate"] }) {
  const { t } = useModuleTranslation(editSupplierCatalog);
  return (
    <Button type="button" variant="outline" onClick={() => navigate("/suppliers")} data-testid="button-cancel">
      {t("edit-supplier.cancel")}
    </Button>
  );
}
