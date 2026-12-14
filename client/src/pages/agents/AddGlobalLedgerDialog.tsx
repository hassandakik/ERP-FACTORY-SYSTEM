import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { drCrClass } from "@/lib/formatNumber";
import type { GlobalLedgerGroup } from "@shared/globalLedgerPolicy";
import type { GlobalAccount as Account, LedgerCompany } from "./useGlobalLedger";

interface Props {
  companies: LedgerCompany[];
  companyId: number;
  onCompanyChange: (companyId: number) => void;
  groups: GlobalLedgerGroup[];
  initialGroupId: string | null;
  loadError?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: string;
  onSearchChange: (value: string) => void;
  availableAccounts: Account[];
  loading: boolean;
  busy: boolean;
  formatAmount: (value: number) => string;
  onAdd: (account: Account, groupId: string | null) => Promise<void>;
}

export function AddGlobalLedgerDialog({
  companies, companyId, onCompanyChange, groups, initialGroupId, loadError, open, onOpenChange,
  search, onSearchChange, availableAccounts, loading, busy, formatAmount, onAdd,
}: Props) {
  const [groupId, setGroupId] = useState(initialGroupId ?? "");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeGroupId = groups.some(group => group.id === groupId) ? groupId : "";
  const saving = busy || savingId !== null;
  async function add(account: Account) {
    if (saving) return;
    setSavingId(account.id);
    setError(null);
    try {
      await onAdd(account, activeGroupId || null);
      // Keep the larger picker open to add several accounts quickly.
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to add account."); }
    finally { setSavingId(null); }
  }
  return (
    <Dialog open={open} onOpenChange={value => { if (!saving) onOpenChange(value); }}>
      <DialogContent className="max-w-5xl gap-4" data-testid="global-ledger-account-picker">
        <DialogHeader>
          <DialogTitle>Add Account to Global Ledger</DialogTitle>
          <DialogDescription>Accounts are shared with authorized users. Choose a company and an optional group.</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block min-w-0 space-y-1 text-sm font-medium">
              Company
              <select className="w-full rounded-md border bg-background p-2" value={companyId} disabled={saving}
                onChange={event => onCompanyChange(Number(event.target.value))}>
                {companies.map(company => <option value={company.id} key={company.id}>{company.name}</option>)}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium">
              Account group
              <select className="w-full rounded-md border bg-background p-2" value={activeGroupId} disabled={saving}
                onChange={event => setGroupId(event.target.value)}>
                <option value="">Ungrouped</option>
                {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
          </div>
          {(loadError || error) && <p role="alert" className="text-sm text-destructive">{error || loadError}</p>}
          <SearchField value={search} onValueChange={onSearchChange} placeholder="Search name, account code, type or amount…"
            autoFocus data-testid="input-add-agent-search" />
          <div className="max-h-[62dvh] min-h-48 overflow-auto rounded-xl border sm:max-h-[64dvh]">
            {loading ? <div className="space-y-2 p-4">{[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
              : availableAccounts.length === 0 ? <div className="p-6 text-center text-sm text-muted-foreground">No accounts found</div>
              : <table className="w-full min-w-[540px] text-start text-sm">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr>
                    <th scope="col" className="p-3 text-start">Account name ↑</th>
                    <th scope="col" className="p-3 text-start">Code</th>
                    <th scope="col" className="p-3 text-start">Type</th>
                    <th scope="col" className="p-3 text-end">Balance</th>
                    <th scope="col" className="p-3 text-end"><span className="sr-only">Add</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {availableAccounts.map(account => (
                    <tr key={account.id} className="hover:bg-muted/40">
                      <td className="max-w-sm break-words p-3 font-medium">{account.name}</td>
                      <td className="p-3 font-mono text-xs">{account.code}</td>
                      <td className="p-3 capitalize text-muted-foreground">{account.type}</td>
                      <td className="whitespace-nowrap p-3 text-end font-mono tabular-nums">
                        {formatAmount(Math.abs(Number(account.balance)))} <span className={drCrClass(account.balanceSide)}>{account.balanceSide ?? ""}</span>
                      </td>
                      <td className="p-3 text-end"><Button type="button" size="sm" variant="outline" disabled={saving}
                        data-testid={"button-add-account-" + account.id} onClick={() => void add(account)}>
                        {savingId === account.id ? "Adding…" : "Add"}
                      </Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>}
          </div>
          <p className="text-xs text-muted-foreground">{availableAccounts.length.toLocaleString()} available accounts · A–Z</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
