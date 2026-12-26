import { ErrorText } from "@/components/error-help/ErrorText";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { defined } from "@shared/defined";
import { useEffect, useId, useState } from "react";
import {
  type QueryObserverRefetchErrorResult,
  type QueryObserverLoadingErrorResult,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { Search, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { money } from "./retailPosTypes";
import { createRetailCustomer, searchRetailCustomers } from "./retailApi";
import type { RetailCustomerSummary as Customer } from "./retailTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

function invalidateRetailCustomerQueries(companyId: number | undefined) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["/api/customers/stats", companyId] }),
    queryClient.invalidateQueries({ queryKey: [API.customers.list.path, companyId] }),
    queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path, companyId] }),
    queryClient.invalidateQueries({ queryKey: [API.accounts.all.path, companyId] }),
    queryClient.invalidateQueries({ queryKey: ["/api/pos/customers"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-customers", companyId] }),
  ]);
}

/**
 * Optional customer picker for retail checkout.
 *
 * Walk-in stays the default and costs nothing: the picker only queries when the cashier
 * opens it. Search matches name, phone or code; a customer can be quick-created inline.
 */
export function RetailCustomerPicker({
  customer,
  onSelect,
}: {
  customer: Customer | null;
  onSelect: (customer: Customer | null) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const canCreateCustomer = useExistingRecordChangeAccess().canCreate("POST", "/api/pos/retail/customers");
  const customerPickerId = useId();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(term.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [term]);

  const customersQuery = useQuery({
    queryKey: ["retail-pos-customers", selectedCompany?.id, search],
    queryFn: () => searchRetailCustomers(search),
    enabled: open && selectedCompany?.companyType === "retail",
    staleTime: 15_000,
  });

  const balanceQuery = useQuery<{ customerId: number; balance: number }>({
    queryKey: ["retail-pos-customer-balance", selectedCompany?.id, customer?.id],
    queryFn: async () => {
      const response = await apiRequest(
        "GET",
        `/api/pos/retail/customers/${defined(customer, "selected customer").id}/balance`
      );
      return (await response.json()) as { customerId: number; balance: number };
    },
    enabled: selectedCompany?.companyType === "retail" && Boolean(customer?.id),
    staleTime: 10_000,
  });

  const createMutation = useMutation({
    mutationFn: () => createRetailCustomer({ legalName: newName.trim(), phone: newPhone.trim() || undefined }),
    onSuccess: (created) => {
      // The Retail POS quick-create now also creates the canonical customer
      // ledger. Refresh Accounting -> Parties and Accounts before those pages
      // are revisited, so the new customer and zero opening show immediately.
      void invalidateRetailCustomerQueries(selectedCompany?.id);
      onSelect(created);
      setCreating(false);
      setNewName("");
      setNewPhone("");
      setTerm("");
      setOpen(false);
      toast({
        title: t("pos.retailCustomerPicker.customerCreated"),
        description: `${created.legalName} (${created.code})`,
      });
    },
    onError: saveErrorToast(toast, { title: t("pos.retailCustomerPicker.couldNotCreateCustomer") }),
  });

  if (customer) {
    return (
      <div
        className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2 text-sm"
        data-testid="retail-pos-customer"
      >
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium" data-no-translate>
            {customer.legalName}
          </div>
          <div className="truncate text-xs text-muted-foreground" data-no-translate>
            {customer.code}
            {customer.phone ? ` · ${customer.phone}` : ""}
          </div>
          {balanceQuery.data && (
            <div className="text-xs font-medium" data-testid="retail-customer-balance" data-no-translate>
              {balanceQuery.data.balance > 0.005
                ? t("pos.accountBalanceOwed", { money: money(balanceQuery.data.balance) })
                : balanceQuery.data.balance < -0.005
                  ? t("pos.customerCreditBalance", { money: money(-balanceQuery.data.balance) })
                  : t("pos.accountBalance000")}
            </div>
          )}
          {balanceQuery.isError && (
            <div className="text-xs text-destructive">{t("pos.retailCustomerPicker.couldNotLoadCustomerBalance")}</div>
          )}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="min-h-11 sm:min-h-8"
          onClick={() => onSelect(null)}
          data-testid="retail-pos-customer-clear"
        >
          <X className="me-1 h-3.5 w-3.5" /> {t("pos.retailCustomerPicker.walkIn")}
        </Button>
      </div>
    );
  }
  const renderUserPlus = () =>
    !canCreateCustomer ? null : creating ? (
      <div className="space-y-2 rounded-sm border bg-muted/20 p-2">
        <div>
          <Label htmlFor="retail-new-customer-name">{t("pos.retailCustomerPicker.customerName")}</Label>
          <Input
            id="retail-new-customer-name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            data-testid="retail-pos-customer-name"
          />
        </div>
        <div>
          <Label htmlFor="retail-new-customer-phone">{t("pos.retailCustomerPicker.phoneOptional")}</Label>
          <Input
            id="retail-new-customer-phone"
            value={newPhone}
            onChange={(event) => setNewPhone(event.target.value)}
            data-testid="retail-pos-customer-phone"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-8" onClick={() => setCreating(false)}>
            {t("pos.retailCustomerPicker.cancel")}
          </Button>
          <Button
            size="sm"
            disabled={!newName.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            data-testid="retail-pos-customer-save"
          >
            {createMutation.isPending ? t("pos.saving") : t("pos.createCustomer2")}
          </Button>
        </div>
      </div>
    ) : (
      <Button
        size="sm"
        variant="outline"
        className="w-full"
        onClick={() => setCreating(true)}
        data-testid="retail-pos-customer-create"
      >
        <UserPlus className="me-1 h-3.5 w-3.5" /> {t("pos.retailCustomerPicker.newCustomer")}
      </Button>
    );
  const renderButton = () => (
    <div
      className="max-h-40 space-y-1 overflow-y-auto"
      role="group"
      aria-label={t("pos.retailCustomerPicker.customerSearchResults")}
      aria-busy={customersQuery.isLoading}
    >
      {renderCustomerOptions(customersQuery, onSelect, setOpen, setTerm)}
      {customersQuery.isLoading && (
        <div role="status" className="p-2 text-xs text-muted-foreground">
          {t("pos.retailCustomerPicker.searching")}
        </div>
      )}
      {customersQuery.isError && <CustomerSearchFailedSection customersQuery={customersQuery} />}
      {!customersQuery.isLoading && !customersQuery.isError && !(customersQuery.data ?? []).length && (
        <div role="status" className="p-2 text-xs text-muted-foreground">
          {t("pos.retailCustomerPicker.noCustomerMatches")}
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground" data-i18n-ui>
          {t("pos.retailCustomerPicker.walkInCustomer")}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={customerPickerId}
          data-testid="retail-pos-customer-open"
        >
          <Search className="me-1 h-3.5 w-3.5" /> {t("pos.retailCustomerPicker.addCustomer")}
        </Button>
      </div>
      {open && (
        <div
          id={customerPickerId}
          role="region"
          aria-label={t("pos.retailCustomerPicker.selectRetailCustomer")}
          className="space-y-2 rounded-lg border p-2"
        >
          <SearchField
            autoFocus
            value={term}
            onValueChange={setTerm}
            placeholder={t("pos.retailCustomerPicker.searchNamePhoneOrCode")}
            data-testid="retail-pos-customer-search"
          />
          {renderButton()}
          {renderUserPlus()}
        </div>
      )}
    </div>
  );
}
function CustomerSearchFailedSection({
  customersQuery,
}: {
  customersQuery:
    QueryObserverRefetchErrorResult<Customer[], Error> | QueryObserverLoadingErrorResult<Customer[], Error>;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <ErrorText role="alert" className="flex items-center justify-between gap-2 p-2 text-xs text-destructive">
      {t("pos.retailCustomerPicker.customerSearchFailed")}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          void customersQuery.refetch();
        }}
      >
        {t("pos.retailCustomerPicker.retry")}
      </Button>
    </ErrorText>
  );
}

function renderCustomerOptions(
  customersQuery: import("@tanstack/react-query").UseQueryResult<Customer[], Error>,
  onSelect: (customer: Customer | null) => void,
  setOpen: React.Dispatch<React.SetStateAction<boolean>>,
  setTerm: React.Dispatch<React.SetStateAction<string>>
) {
  return (customersQuery.data ?? []).map((entry: Customer) => (
    <button
      key={entry.id}
      type="button"
      className="flex min-h-11 w-full items-center justify-between rounded-sm border px-2 py-1.5 text-start text-sm hover:bg-muted/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => {
        onSelect(entry);
        setOpen(false);
        setTerm("");
      }}
      data-testid="retail-pos-customer-option"
    >
      <span className="min-w-0 truncate" data-no-translate>
        {entry.legalName}
      </span>
      <span className="ms-2 shrink-0 text-xs text-muted-foreground" data-no-translate>
        {entry.code}
        {entry.phone ? ` · ${entry.phone}` : ""}
      </span>
    </button>
  ));
}
