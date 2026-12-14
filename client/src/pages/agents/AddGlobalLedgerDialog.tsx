/**
 * "Add Account to Global Ledger" dialog.
 *
 * Extracted from pages/Agents.tsx; markup, styling, and test ids are
 * unchanged.
 */
import { SearchField } from "@/components/ui/search-field";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { drCrClass } from "@/lib/formatNumber";
import type { GlobalAccount as Account, LedgerCompany } from "./useGlobalLedger";

interface AddGlobalLedgerDialogProps {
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
  formatAmount: (value: number) => string;
  onAdd: (account: Account) => void;
}

export function AddGlobalLedgerDialog({
  companies, companyId, onCompanyChange, loadError,
  open,
  onOpenChange,
  search,
  onSearchChange,
  availableAccounts,
  loading,
  formatAmount,
  onAdd,
}: AddGlobalLedgerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Account to Global Ledger</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            Company
            <select className="w-full rounded-md border bg-background p-2" value={companyId} onChange={event => onCompanyChange(Number(event.target.value))}>
              {companies.map(company => <option value={company.id} key={company.id}>{company.name}</option>)}
            </select>
          </label>
          {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
          <SearchField
            value={search}
            onValueChange={onSearchChange}
            placeholder="Search by name, code or type..."
            autoFocus
            data-testid="input-add-agent-search"
          />
          <div className="max-h-80 overflow-y-auto border rounded-xl divide-y">
            {loading ? (
              <div className="p-4 space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : availableAccounts.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">No accounts found</div>
            ) : (
              availableAccounts.slice(0, 100).map((account) => (
                <button
                  key={account.id}
                  className="w-full px-4 py-3 text-start hover-elevate flex items-center gap-3"
                  onClick={() => {
                    onAdd(account);
                    onOpenChange(false);
                  }}
                  data-testid={`button-add-account-${account.id}`}
                >
                  <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0">
                    {account.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join("")
                      .toUpperCase() || "—"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{account.name}</p>
                    <p className="text-xs text-muted-foreground capitalize">{account.type}</p>
                  </div>
                  {account.balance !== 0 && (
                    <span className="text-xs tabular-nums text-muted-foreground shrink-0 font-mono">
                      {formatAmount(Math.abs(account.balance))}{" "}
                      <span className={drCrClass(account.balanceSide)}>{account.balanceSide ?? ""}</span>
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
