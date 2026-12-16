import { PageHeader } from "@/components/PageHeader";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Plus, Users, DollarSign } from "lucide-react";
import { drCrClass } from "@/lib/formatNumber";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { usePOSCustomersState } from "./usePOSCustomersState";
import { POSCustomersDialogSection } from "./POSCustomersDialogSection";
import { POSCustomersSection } from "./POSCustomersSection";
import { POSCustomerOpeningFields } from "./POSCustomerOpeningFields";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { POSCustomer } from "./usePOSCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";

const customerColumns = defineLoadedTableColumns(
  ["name", "phone"] as const,
  { name: "Customer Name", phone: "Phone" },
  { name: "text", phone: "text" },
  {
    name: (row: POSCustomer) => row.legalName,
    phone: (row: POSCustomer) => row.phone || null,
  }
);

export default function POSCustomers() {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const {
    customers,
    canCreateCustomer,
    isPosCashier,
    refetch,
    isError,
    closingBalance,
    createMutation,
    filteredCustomers,
    form,
    formatAmount,
    formatCashAmount,
    handlePrint,
    hasActiveFilters,
    isCreateOpen,
    isLoading,
    onSubmit,
    openingBalance,
    printRef,
    resetFilters,
    searchQuery,
    selectedCompany,
    setFilter,
    setIsCreateOpen,
    setStatementCustomer,
    sorted,
    statementCustomer,
    totalCr,
    totalCustomers,
    totalDr,
    totalReceivables,
    txnsLoading,
  } = usePOSCustomersState();
  const customerHeaders = useLoadedTableColumnMenus(
    filteredCustomers,
    customerColumns,
    `pos-customers:${selectedCompany?.id ?? "none"}:${searchQuery}`,
    "pos-customers"
  );
  const displayedCustomers = customerHeaders.filteredRows;

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title={t("pos.pOSCustomers.customers")} subtitle="Manage customer accounts" />
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          {canCreateCustomer && (
            <DialogTrigger asChild>
              <Button size="sm" data-testid="button-create-customer">
                <Plus className="me-2 h-4 w-4" />
                {t("pos.pOSCustomers.newCustomer")}
              </Button>
            </DialogTrigger>
          )}
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("pos.pOSCustomers.createNewCustomer")}</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
                <FormField
                  control={form.control}
                  name="legalName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("pos.pOSCustomers.customerName")}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder={t("pos.pOSCustomers.enterCustomerName")}
                          data-testid="input-legal-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("pos.pOSCustomers.phoneNumber")}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ""}
                          placeholder="+1234567890"
                          data-testid="input-phone"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {!isPosCashier && <POSCustomerOpeningFields control={form.control} />}
                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsCreateOpen(false)}
                    data-testid="button-cancel"
                  >
                    {t("pos.pOSCustomers.cancel")}
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending} data-testid="button-submit-customer">
                    {createMutation.isPending ? "Creating..." : "Create Customer"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <Users className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">{t("pos.pOSCustomers.totalCustomers")}</p>
            {isLoading ? (
              <Skeleton className="h-5 w-10 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none" data-testid="text-total-customers">
                {totalCustomers}
              </p>
            )}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/40 px-4 py-2.5 flex items-center gap-3">
          <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
          <div>
            <p className="text-xs text-muted-foreground leading-none mb-0.5">
              {t("pos.pOSCustomers.totalReceivables")}
            </p>
            {isLoading ? (
              <Skeleton className="h-5 w-20 mt-0.5" />
            ) : (
              <p className="text-lg font-semibold leading-none font-mono" data-testid="text-total-receivables">
                {formatCashAmount(totalReceivables)}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <DataTableToolbar
          search={searchQuery}
          onSearchChange={(value) => setFilter("searchQuery", value)}
          searchPlaceholder="Search customers..."
          searchTestId="input-search-customers"
          actions={
            hasActiveFilters ? (
              <Button variant="outline" type="button" onClick={resetFilters} data-testid="button-reset-filters">
                {t("pos.pOSCustomers.resetFilters")}
              </Button>
            ) : undefined
          }
        />

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : isError && customers.length === 0 ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-12" />
        ) : filteredCustomers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={searchQuery ? "No customers found" : "No customers yet"}
            description={searchQuery ? "Try a different search term" : "Create your first customer to get started"}
            className="py-12"
          />
        ) : (
          <div className="space-y-2">
            {customerHeaders.active && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>
                  {tNode("pos.pOSCustomers.showingOfCustomersCustomerTotalsRemain", {
                    count: displayedCustomers.length,
                    count2: filteredCustomers.length,
                  })}
                </span>
                <button type="button" className="underline" onClick={customerHeaders.clear}>
                  {t("pos.pOSCustomers.clearColumnFilters")}
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-1 sm:hidden" aria-label={t("pos.pOSCustomers.posCustomerColumnFilters")}>
              {customerColumns.fields.map((field) => customerHeaders.render(field, "mobile"))}
            </div>
            <div className="border rounded-xl overflow-hidden">
              <div className="table-responsive">
                <Table mobileLayout="cards">
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="text-xs">
                        <span className="sm:hidden">{t("pos.pOSCustomers.customerName2")}</span>
                        <span className="hidden sm:inline">{customerHeaders.render("name", "desktop")}</span>
                      </TableHead>
                      <TableHead className="text-xs hidden sm:table-cell">
                        {customerHeaders.render("phone", "desktop")}
                      </TableHead>
                      <TableHead className="text-xs text-end">{t("pos.pOSCustomers.balance")}</TableHead>
                      <TableHead className="text-xs">{t("pos.pOSCustomers.side")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displayedCustomers.map((customer) => (
                      <TableRow
                        key={customer.id}
                        className="cursor-pointer hover-elevate"
                        onClick={() => setStatementCustomer(customer)}
                        data-testid={`row-customer-${customer.id}`}
                      >
                        <TableCell className="font-medium text-sm">
                          <span className="underline decoration-dotted underline-offset-2">{customer.legalName}</span>
                        </TableCell>
                        <TableCell className="text-sm hidden sm:table-cell text-muted-foreground">
                          {customer.phone || "—"}
                        </TableCell>
                        <TableCell className="text-end font-mono text-sm">
                          {formatCashAmount(customer.balance || 0)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className={drCrClass(customer.balanceSide || "Dr")}
                            data-testid={`badge-balance-side-${customer.id}`}
                          >
                            {customer.balanceSide || "Dr"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                    {displayedCustomers.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                          {t("pos.pOSCustomers.noCustomersMatchTheseColumnRules")}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Customer Statement Dialog */}
      <POSCustomersDialogSection
        closingBalance={closingBalance}
        formatAmount={formatAmount}
        formatCashAmount={formatCashAmount}
        handlePrint={handlePrint}
        openingBalance={openingBalance}
        setStatementCustomer={setStatementCustomer}
        sorted={sorted}
        statementCustomer={statementCustomer}
        totalCr={totalCr}
        totalDr={totalDr}
        txnsLoading={txnsLoading}
      />

      {/* Hidden print template */}
      <POSCustomersSection
        closingBalance={closingBalance}
        formatAmount={formatAmount}
        formatCashAmount={formatCashAmount}
        openingBalance={openingBalance}
        printRef={printRef}
        selectedCompany={selectedCompany}
        sorted={sorted}
        statementCustomer={statementCustomer}
        totalCr={totalCr}
        totalDr={totalDr}
      />
    </div>
  );
}
