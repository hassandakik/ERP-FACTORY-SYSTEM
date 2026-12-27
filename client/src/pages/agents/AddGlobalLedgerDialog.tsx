import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { drCrClass } from "@/lib/balanceSide";
import { formatCount } from "@/lib/format";
import type { GlobalAccount as Account, LedgerCompany } from "./useGlobalLedger";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog, AgentsMessage, agentsText } from "@/i18n/catalog/agents";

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

/** Adds one account at a time and keeps the picker open to add several quickly. */
function useAccountAdder(onAdd: Props["onAdd"], busy: boolean) {
  const { t } = useModuleTranslation(agentsCatalog);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saving = busy || savingId !== null;
  async function add(account: Account) {
    if (saving) return;
    setSavingId(account.id);
    setError(null);
    try {
      await onAdd(account);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("agents.unableToAddAccount"));
    } finally {
      setSavingId(null);
    }
  }
  return { saving, savingId, error, add };
}

function CompanyMenu({
  companies,
  companyId,
  onCompanyChange,
  disabled,
}: Pick<Props, "companies" | "companyId" | "onCompanyChange"> & { disabled: boolean }) {
  const { t } = useModuleTranslation(agentsCatalog);

  const companyName = companies.find((company) => company.id === companyId)?.name ?? t("agents.selectCompany");
  return (
    <div className="min-w-0 space-y-1 text-sm font-medium">
      <span id="global-ledger-company-label">{t("agents.company")}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between font-normal"
            disabled={disabled}
            aria-labelledby="global-ledger-company-label global-ledger-company-value"
            data-testid="button-global-ledger-company"
          >
            <span id="global-ledger-company-value" className="truncate">
              {companyName}
            </span>
            <ChevronDown className="h-4 w-4 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="max-h-72 w-[var(--radix-dropdown-menu-trigger-width)] overflow-auto"
        >
          <DropdownMenuRadioGroup value={String(companyId)} onValueChange={(value) => onCompanyChange(Number(value))}>
            {companies.map((company) => (
              <DropdownMenuRadioItem key={company.id} value={String(company.id)}>
                {company.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function accountColumns(
  formatAmount: Props["formatAmount"],
  adder: ReturnType<typeof useAccountAdder>
): DataTableColumn<Account>[] {
  return [
    {
      id: "name",
      header: agentsText("agents.accountName"),
      phone: "title",
      cell: (a) => a.name,
      className: "max-w-sm break-words font-medium",
    },
    { id: "code", header: agentsText("agents.code"), cell: (a) => a.code, className: "font-mono text-xs" },
    {
      id: "type",
      header: agentsText("agents.type"),
      cell: (a) => a.type,
      className: "capitalize text-muted-foreground",
    },
    {
      id: "balance",
      header: agentsText("agents.balance"),
      numeric: true,
      cell: (a) => (
        <>
          {formatAmount(Math.abs(Number(a.balance)))}{" "}
          <span className={drCrClass(a.balanceSide)}>{a.balanceSide ?? ""}</span>
        </>
      ),
    },
    {
      id: "add",
      header: (
        <span className="sr-only">
          <AgentsMessage k="agents.add" />
        </span>
      ),
      label: agentsText("agents.add"),
      align: "end",
      phone: "actions",
      cell: (a) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={adder.saving}
          data-testid={"button-add-account-" + a.id}
          onClick={() => void adder.add(a)}
        >
          {adder.savingId === a.id ? <AgentsMessage k="agents.adding" /> : <AgentsMessage k="agents.add" />}
        </Button>
      ),
    },
  ];
}

/** Account picker, not a form: the company menu scopes the list and each row adds one account. */
export function AddGlobalLedgerDialog(props: Props) {
  const { t, tNode } = useModuleTranslation(agentsCatalog);

  const { companies, companyId, onCompanyChange, loadError, open, onOpenChange, search, onSearchChange } = props;
  const { availableAccounts, loading } = props;
  const adder = useAccountAdder(props.onAdd, props.busy);
  return (
    <Dialog open={open} onOpenChange={(value) => !adder.saving && onOpenChange(value)}>
      <DialogContent className="max-w-5xl gap-4" data-testid="global-ledger-account-picker">
        <DialogHeader>
          <DialogTitle>{t("agents.addAccountToGlobalLedger")}</DialogTitle>
          <DialogDescription>{t("agents.chooseACompanyAndAddIndividual")}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-3">
          <CompanyMenu
            companies={companies}
            companyId={companyId}
            onCompanyChange={onCompanyChange}
            disabled={adder.saving}
          />
          {(loadError || adder.error) && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {adder.error || loadError}
            </ErrorText>
          )}
          <SearchField
            value={search}
            onValueChange={onSearchChange}
            placeholder={t("agents.searchNameAccountCodeTypeOr")}
            autoFocus
            data-testid="input-add-agent-search"
          />
          <div className="max-h-[62dvh] min-h-48 overflow-auto rounded-xl border sm:max-h-[64dvh]">
            <DataTable
              columns={accountColumns(props.formatAmount, adder)}
              rows={availableAccounts}
              rowKey={(account) => account.id}
              loading={loading}
              emptyMessage={t("agents.noAccountsFound")}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {tNode("agents.availableAccountsAZ", {
              count: formatCount(availableAccounts.length),
            })}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
