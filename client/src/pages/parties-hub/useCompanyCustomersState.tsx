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

  const CustomerForm = ({ isEdit }: { isEdit: boolean }) => (
    <Form {...form}>
      <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
        <FormField
          control={form.control}
          name="legalName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Legal Name *</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  placeholder="ABC Company Ltd."
                  data-testid={isEdit ? "input-edit-legal-name" : "input-legal-name"}
                />
              </FormControl>
              {!isEdit && <FormDescription>Customer code will be auto-generated</FormDescription>}
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="phone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Phone Number</FormLabel>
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
                  <FormLabel>Opening Balance</FormLabel>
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
                  <FormLabel>Balance Side</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || "Dr"}>
                    <FormControl>
                      <SelectTrigger data-testid={isEdit ? "select-edit-balance-side" : "select-balance-side"}>
                        <SelectValue placeholder="Select side" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="Dr">Dr (Debit)</SelectItem>
                      <SelectItem value="Cr">Cr (Credit)</SelectItem>
                    </SelectContent>
                  </Select>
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
            Cancel
          </Button>
          <ErpPendingButton
            type="submit"
            pending={isEdit ? updateMutation.isPending : createMutation.isPending}
            pendingLabel={isEdit ? "Updating..." : "Creating..."}
            data-testid={isEdit ? "button-submit-edit-customer" : "button-submit-customer"}
          >
            {isEdit ? "Update Customer" : "Create Customer"}
          </ErpPendingButton>
        </ErpFormActions>
      </form>
    </Form>
  );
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
