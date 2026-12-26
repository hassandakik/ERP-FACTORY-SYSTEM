// Extracted from ./Customers.tsx to keep that module under the source-size cap.
import { searchIncludes } from "@shared/searchNormalization";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { ErpFormActions, ErpPendingButton } from "@/erp-core";
import { type Customer } from "@shared/schema";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { z } from "zod";
import { useCompanyCustomersData, formSchema } from "./useCompanyCustomersData";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog } from "@/i18n/catalog/parties-hub";

export function useCompanyCustomersState() {
  const companyCustomersData = useCompanyCustomersData();
  const {
    selectedCompany,
    formatHistoricalBaseAmount,
    isCreateOpen,
    setIsCreateOpen,
    isEditOpen,
    setIsEditOpen,
    editingCustomer,
    setEditingCustomer,
    recordChanges,
    searchQuery,
    hideZero,
    setFilter,
    resetFilters,
    hasActiveFilters,
    statementCustomer,
    setStatementCustomer,
    ledgerTxns,
    txnsLoading,
    retailHistory,
    retailHistoryLoading,
    retailHistoryError,
    customers,
    isLoading,
    customersError,
    refetchCustomers,
    form,
    createMutation,
    updateMutation,
  } = companyCustomersData;

  const onSubmit = (data: z.infer<typeof formSchema>) => {
    if (editingCustomer) {
      updateMutation.mutate(customerEditPayload(data, editingCustomer.id, form.getFieldState));
    } else {
      createMutation.mutate(data);
    }
  };

  const handleEditClick = (customer: Customer) => {
    setEditingCustomer(customer);
    form.reset({
      companyId: customer.companyId,
      legalName: customer.legalName,
      phone: customer.phone || "",
      openingBalance: customer.openingBalance || "0",
      openingBalanceSide:
        customer.openingBalanceSide === "Dr" || customer.openingBalanceSide === "Cr"
          ? customer.openingBalanceSide
          : "Dr",
    });
    setIsEditOpen(true);
  };

  const filteredCustomers = customers.filter((customer) => {
    const matchesSearch = searchIncludes(customer.legalName, searchQuery);
    const hasBalance = (customer.balance || 0) !== 0;
    if (!matchesSearch) return false;
    if (hideZero && !hasBalance && !searchQuery) return false;
    return true;
  });

  // Stats
  const totalCustomers = customers.length;
  const withBalance = customers.filter((c) => (c.balance || 0) !== 0).length;
  const totalReceivable = customers
    .filter((c) => c.balanceSide === "Dr" && (c.balance || 0) > 0)
    .reduce((s, c) => s + (c.balance || 0), 0);
  const totalPayable = customers
    .filter((c) => c.balanceSide === "Cr" && (c.balance || 0) > 0)
    .reduce((s, c) => s + (c.balance || 0), 0);

  const CustomerForm = ({ isEdit }: { isEdit: boolean }) => {
    const { t } = useModuleTranslation(partiesHubCatalog);
    return (
      <Form {...form}>
        <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
          <FormField
            control={form.control}
            name="legalName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("parties-hub.legalName")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder={t("parties-hub.abcCompanyLtd")}
                    data-testid={isEdit ? "input-edit-legal-name" : "input-legal-name"}
                  />
                </FormControl>
                {!isEdit && <FormDescription>{t("parties-hub.customerCodeWillBe")}</FormDescription>}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("parties-hub.phoneNumber")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value || ""}
                    placeholder="+1234567890"
                    data-testid={isEdit ? "input-edit-phone" : "input-phone"}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {/* Create Only adds customers without an opening balance (refused by the server). */}
          {!recordChanges.isCreateOnly && (
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="openingBalance"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("parties-hub.openingBalance")}</FormLabel>
                    <FormControl>
                      <NumericInput
                        {...field}
                        value={field.value || "0"}
                        step="0.01"
                        placeholder="0.00"
                        data-testid={isEdit ? "input-edit-opening-balance" : "input-opening-balance"}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="openingBalanceSide"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("parties-hub.balanceSide")}</FormLabel>
                    <BalanceSideSelect value={field.value} onChange={field.onChange} isEdit={isEdit} />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}
          <ErpFormActions>
            <Button
              type="button"
              variant="outline"
              onClick={() => (isEdit ? setIsEditOpen(false) : setIsCreateOpen(false))}
              data-testid={isEdit ? "button-edit-cancel" : "button-cancel"}
            >
              {t("parties-hub.cancel")}
            </Button>
            <ErpPendingButton
              type="submit"
              pending={isEdit ? updateMutation.isPending : createMutation.isPending}
              pendingLabel={isEdit ? t("parties-hub.updating") : t("parties-hub.creating")}
              data-testid={isEdit ? "button-submit-edit-customer" : "button-submit-customer"}
            >
              {isEdit ? t("parties-hub.updateCustomer") : t("parties-hub.createCustomer")}
            </ErpPendingButton>
          </ErpFormActions>
        </form>
      </Form>
    );
  };
  return {
    customers,
    refetchCustomers,
    customersError,
    CustomerForm,
    filteredCustomers,
    form,
    formatHistoricalBaseAmount,
    handleEditClick,
    hasActiveFilters,
    hideZero,
    isCreateOpen,
    isEditOpen,
    isLoading,
    ledgerTxns,
    recordChanges,
    resetFilters,
    retailHistory,
    retailHistoryError,
    retailHistoryLoading,
    searchQuery,
    selectedCompany,
    setEditingCustomer,
    setFilter,
    setIsCreateOpen,
    setIsEditOpen,
    setStatementCustomer,
    statementCustomer,
    totalCustomers,
    totalPayable,
    totalReceivable,
    txnsLoading,
    withBalance,
  };
}

// Unchanged financial fields must not turn a metadata edit into a financial mutation.
function customerEditPayload(
  data: z.infer<typeof formSchema>,
  id: number,
  getFieldState: (field: "openingBalance" | "openingBalanceSide") => { isDirty: boolean }
) {
  const { openingBalance, openingBalanceSide, ...metadata } = data;
  return {
    ...metadata,
    id,
    ...(getFieldState("openingBalance").isDirty ? { openingBalance } : {}),
    ...(getFieldState("openingBalanceSide").isDirty ? { openingBalanceSide } : {}),
  };
}

function BalanceSideSelect({
  value,
  onChange,
  isEdit,
}: {
  value?: string;
  onChange: (value: string) => void;
  isEdit: boolean;
}) {
  const { t } = useModuleTranslation(partiesHubCatalog);
  return (
    <Select onValueChange={onChange} value={value || "Dr"}>
      <FormControl>
        <SelectTrigger data-testid={isEdit ? "select-edit-balance-side" : "select-balance-side"}>
          <SelectValue placeholder={t("parties-hub.selectSide")} />
        </SelectTrigger>
      </FormControl>
      <SelectContent>
        <SelectItem value="Dr">{t("parties-hub.drDebit")}</SelectItem>
        <SelectItem value="Cr">{t("parties-hub.crCredit")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
