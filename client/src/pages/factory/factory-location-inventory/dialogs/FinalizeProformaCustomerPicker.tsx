// Extracted from ./FinalizeProformaDialog.tsx
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Plus, Check } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Customer } from "@/pages/factory/factorylocationinventory/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import type { ClientErrorLike } from "@/lib/clientError";

export function FinalizeProformaCustomerPicker({
  showCreateCustomer,
  newCustomerName,
  setNewCustomerName,
  createCustomerMutation,
  setShowCreateCustomer,
  customerSearch,
  setCustomerSearch,
  filteredCustomers,
  selectedCustomerId,
  setSelectedCustomerId,
}: {
  showCreateCustomer: boolean;
  newCustomerName: string;
  setNewCustomerName: Dispatch<SetStateAction<string>>;
  createCustomerMutation: UseMutationResult<Pick<Customer, "id">, ClientErrorLike, { legalName: string }, unknown>;
  setShowCreateCustomer: Dispatch<SetStateAction<boolean>>;
  customerSearch: string;
  setCustomerSearch: Dispatch<SetStateAction<string>>;
  filteredCustomers: Customer[];
  selectedCustomerId: string;
  setSelectedCustomerId: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div>
      <label className="text-sm font-medium mb-1 block">{t("factory-stock.customer")}</label>
      {showCreateCustomer ? (
        <FinalizeProformaNewCustomerForm
          newCustomerName={newCustomerName}
          setNewCustomerName={setNewCustomerName}
          createCustomerMutation={createCustomerMutation}
          setShowCreateCustomer={setShowCreateCustomer}
        />
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <SearchField
              placeholder={t("factory-stock.searchCustomers")}
              value={customerSearch}
              onValueChange={setCustomerSearch}
              wrapperClassName="flex-1"
              data-testid="input-search-customers"
            />
            <NewButton setShowCreateCustomer={setShowCreateCustomer} />
          </div>
          <div className="max-h-32 overflow-y-auto border rounded-md">
            {filteredCustomers.length === 0 ? (
              <div className="text-center text-muted-foreground text-sm py-3">
                {t("factory-stock.noCustomersFound")}
              </div>
            ) : (
              filteredCustomers.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={`block w-full px-3 py-2 text-start cursor-pointer text-sm hover-elevate ${selectedCustomerId === String(c.id) ? "bg-primary/10 font-medium" : ""}`}
                  onClick={() => setSelectedCustomerId(String(c.id))}
                  aria-pressed={selectedCustomerId === String(c.id)}
                  data-testid={`row-customer-${c.id}`}
                >
                  {c.legalName}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NewButton({ setShowCreateCustomer }: { setShowCreateCustomer: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => setShowCreateCustomer(true)}
      data-testid="button-create-customer"
    >
      <Plus className="h-4 w-4 me-1" /> {t("factory-stock.new")}
    </Button>
  );
}

function FinalizeProformaNewCustomerForm({
  newCustomerName,
  setNewCustomerName,
  createCustomerMutation,
  setShowCreateCustomer,
}: {
  newCustomerName: string;
  setNewCustomerName: Dispatch<SetStateAction<string>>;
  createCustomerMutation: UseMutationResult<Pick<Customer, "id">, ClientErrorLike, { legalName: string }, unknown>;
  setShowCreateCustomer: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex items-center gap-2">
      <Input
        placeholder={t("factory-stock.customerName")}
        value={newCustomerName}
        onChange={(e) => setNewCustomerName(e.target.value)}
        className="flex-1"
        data-testid="input-new-customer-name"
      />
      <Button
        type="button"
        size="sm"
        onClick={() => {
          if (newCustomerName.trim()) createCustomerMutation.mutate({ legalName: newCustomerName.trim() });
        }}
        disabled={!newCustomerName.trim() || createCustomerMutation.isPending}
        data-testid="button-save-new-customer"
      >
        <Check className="h-4 w-4 me-1" /> {t("factory-stock.save")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setShowCreateCustomer(false);
          setNewCustomerName("");
        }}
        aria-label={t("factory-stock.cancelNewCustomer")}
        data-testid="button-cancel-new-customer"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
