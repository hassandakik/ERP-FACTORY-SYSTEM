// Extracted from ./FinalizeProformaDialog.tsx
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X, Plus, Check } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Customer } from "@/pages/factory/factorylocationinventory/types";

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
  createCustomerMutation: UseMutationResult<Pick<Customer, "id">, Error, { legalName: string }, unknown>;
  setShowCreateCustomer: Dispatch<SetStateAction<boolean>>;
  customerSearch: string;
  setCustomerSearch: Dispatch<SetStateAction<string>>;
  filteredCustomers: Customer[];
  selectedCustomerId: string;
  setSelectedCustomerId: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div>
      <label className="text-sm font-medium mb-1 block">Customer</label>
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
              placeholder="Search customers..."
              value={customerSearch}
              onValueChange={setCustomerSearch}
              wrapperClassName="flex-1"
              data-testid="input-search-customers"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCreateCustomer(true)}
              data-testid="button-create-customer"
            >
              <Plus className="h-4 w-4 me-1" /> New
            </Button>
          </div>
          <div className="max-h-32 overflow-y-auto border rounded-md">
            {filteredCustomers.length === 0 ? (
              <div className="text-center text-muted-foreground text-sm py-3">No customers found</div>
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

function FinalizeProformaNewCustomerForm({
  newCustomerName,
  setNewCustomerName,
  createCustomerMutation,
  setShowCreateCustomer,
}: {
  newCustomerName: string;
  setNewCustomerName: Dispatch<SetStateAction<string>>;
  createCustomerMutation: UseMutationResult<Pick<Customer, "id">, Error, { legalName: string }, unknown>;
  setShowCreateCustomer: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        placeholder="Customer name..."
        value={newCustomerName}
        onChange={(e) => setNewCustomerName(e.target.value)}
        className="flex-1"
        data-testid="input-new-customer-name"
      />
      <Button
        size="sm"
        onClick={() => {
          if (newCustomerName.trim()) createCustomerMutation.mutate({ legalName: newCustomerName.trim() });
        }}
        disabled={!newCustomerName.trim() || createCustomerMutation.isPending}
        data-testid="button-save-new-customer"
      >
        <Check className="h-4 w-4 me-1" /> Save
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setShowCreateCustomer(false);
          setNewCustomerName("");
        }}
        aria-label="Cancel new customer"
        data-testid="button-cancel-new-customer"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
