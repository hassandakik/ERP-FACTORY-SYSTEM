import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { drCrClass, formatCount } from "@/lib/formatNumber";
import { GlobalLedgerCompanySelect } from "./GlobalLedgerCompanySelect";
import type { GlobalAccount as Account, LedgerCompany } from "./useGlobalLedger";

interface Props {
  companies: LedgerCompany[];
  companyId: number;
  onCompanyChange: (companyId: number) => void;
  loadError?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: string;
  onSearchChange: (value: string) => void;
  availableAccounts: Account[];
  loading: boolean;
  busy: boolean;
  formatAmount: (value: number) => string;
  onAdd: (account: Account) => Promise<void>;
}

/** The A–Z account list of the picker; each row adds one account to the shared ledger. */
function AvailableAccountsTable({
  accounts,
  loading,
  saving,
  savingId,
  formatAmount,
  onAdd,
}: {
  accounts: Account[];
  loading: boolean;
  saving: boolean;
  savingId: string | null;
  formatAmount: (value: number) => string;
  onAdd: (account: Account) => void;
}) {
  return (
    <DataTable
      rows={accounts}
      rowKey={(account) => account.id}
      loading={loading}
      emptyMessage="No accounts found"
      minimumWidth="540px"
      maxHeight="62dvh"
      columns={[
        {
          id: "name",
          header: "Account name ↑",
          cell: (account) => <span className="max-w-sm break-words font-medium">{account.name}</span>,
        },
        { id: "code", header: "Code", cell: (account) => <span className="font-mono text-xs">{account.code}</span> },
        {
          id: "type",
          header: "Type",
          cell: (account) => <span className="capitalize text-muted-foreground">{account.type}</span>,
        },
        {
          id: "balance",
          header: "Balance",
          numeric: true,
          cell: (account) => (
            <span className="whitespace-nowrap">
              {formatAmount(Math.abs(Number(account.balance)))}{" "}
              <span className={drCrClass(account.balanceSide)}>{account.balanceSide ?? ""}</span>
            </span>
          ),
        },
        {
          id: "add",
          header: <span className="sr-only">Add</span>,
          numeric: true,
          cell: (account) => (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              data-testid={"button-add-account-" + account.id}
              onClick={() => onAdd(account)}
            >
              {savingId === account.id ? "Adding…" : "Add"}
            </Button>
          ),
        },
      ]}
    />
  );
}

/** Adds one account at a time and keeps the error of the last failed add. */
function useAddAccount(busy: boolean, onAdd: (account: Account) => Promise<void>) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = busy || savingId !== null;
  async function add(account: Account) {
    if (saving) return;
    setSavingId(account.id);
    setError(null);
    try {
      await onAdd(account);
      // Keep the larger picker open to add several accounts quickly.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add account.");
    } finally {
      setSavingId(null);
    }
  }
  return { savingId, saving, error, add };
}

export function AddGlobalLedgerDialog({
  companies,
  companyId,
  onCompanyChange,
  loadError,
  open,
  onOpenChange,
  search,
  onSearchChange,
  availableAccounts,
  loading,
  busy,
  formatAmount,
  onAdd,
}: Props) {
  const { savingId, saving, error, add } = useAddAccount(busy, onAdd);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!saving) onOpenChange(value);
      }}
    >
      <DialogContent className="max-w-5xl gap-4" data-testid="global-ledger-account-picker">
        <DialogHeader>
          <DialogTitle>Add Account to Global Ledger</DialogTitle>
          <DialogDescription>Choose a company and add individual accounts to the shared ledger.</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <GlobalLedgerCompanySelect
            companies={companies}
            companyId={companyId}
            onCompanyChange={onCompanyChange}
            disabled={saving}
          />
          {(loadError || error) && (
            <p role="alert" className="text-sm text-destructive">
              {error || loadError}
            </p>
          )}
          <SearchField
            value={search}
            onValueChange={onSearchChange}
            placeholder="Search name, account code, type or amount…"
            autoFocus
            data-testid="input-add-agent-search"
          />
          <AvailableAccountsTable
            accounts={availableAccounts}
            loading={loading}
            saving={saving}
            savingId={savingId}
            formatAmount={formatAmount}
            onAdd={(account) => void add(account)}
          />
          <p className="text-xs text-muted-foreground">
            {formatCount(availableAccounts.length)} available accounts · A–Z
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
