import type { AccountingForm, AccountingFormSubmit, AccountingFormValues } from "../types";
/**
 * EmployeeForm — extracted sub-component.
 *
 * Extracted from AccountingCreate.tsx during the Phase 4 god-file split.
 */
import { CreateFormShell } from "./CreateFormShell";
import { Users } from "lucide-react";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { FormButtons } from "./FormButtons";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";

const EMPLOYEE_FORM_DESCRIPTION =
  "Save employee details and choose whether they work in the warehouse or on the shop floor.";

export // Employee Form Component
function EmployeeForm({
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
    <CreateFormShell icon={Users} title={t("accountingcreate.newEmployee")} description={EMPLOYEE_FORM_DESCRIPTION}>
      <Form {...form}>
        <form
          noValidate
          onSubmit={voidAsync(form.handleSubmit((data: AccountingFormValues) => onSubmit(data, false)))}
          className="space-y-6"
        >
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-2">
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.firstName")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.john")} data-testid="input-first-name" />
                  </FormControl>
                  <FormDescription>{t("accountingcreate.codeWillBeAuto")}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.lastName")}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t("accountingcreate.doe")} data-testid="input-last-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="joinDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("accountingcreate.startingDate")}</FormLabel>
                  <FormControl>
                    <Input {...field} type="date" data-testid="input-join-date" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <EmployeeTypeField form={form} />

            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t("accountingcreate.phone")}{" "}
                    <span className="text-muted-foreground font-normal">{t("accountingcreate.optional")}</span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t("accountingcreate.contactNumber")}
                      type="tel"
                      data-testid="input-phone"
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
                  <FormLabel>{t("accountingcreate.openingBalance")}</FormLabel>
                  <FormDescription>{t("accountingcreate.positiveCreditOwedTo")}</FormDescription>
                  <FormControl>
                    <NumericInput {...field} step="0.01" placeholder="0.00" data-testid="input-opening-balance" />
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

          <FormButtons onCancel={onCancel} isPending={isPending} submitLabel={t("accountingcreate.createEmployee")} />
        </form>
      </Form>
    </CreateFormShell>
  );
}

// Supplier Form Component

function EmployeeTypeField({ form }: { form: AccountingForm }) {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  return (
    <FormField
      control={form.control}
      name="employeeType"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("accountingcreate.type")}</FormLabel>
          <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
            <FormControl>
              <SelectTrigger data-testid="select-employee-type">
                <SelectValue placeholder={t("accountingcreate.selectEmployeeType")} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="Employee">{t("accountingcreate.employeeWarehouseStaff")}</SelectItem>
              <SelectItem value="Worker">{t("accountingcreate.workerShopFloorStaff")}</SelectItem>
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
