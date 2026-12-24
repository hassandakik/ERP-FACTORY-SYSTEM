import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Receipt } from "lucide-react";
import type { ExpenseRule, IntelligenceConfig } from "@shared/factoryIntelligence/config";
import type { IntelligenceSwitches } from "@shared/factoryIntelligence/features";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { errorText, SUITE, useSuiteCompany } from "./useReport";
import { useCellFormat } from "./useCellFormat";

export interface ExpenseSuggestion extends Pick<ExpenseRule, "accountId" | "kind" | "behaviour"> {
  name: string;
  monthly: number;
  choice: "suggested" | "check" | "excluded";
  reason: string;
}
interface SettingsState {
  switches: IntelligenceSwitches;
  config: IntelligenceConfig;
  revision: number;
}

/** Adds the accounts to whatever is set now; every other setting stays as it is. */
async function saveAccounts(accounts: readonly ExpenseSuggestion[]) {
  const response = await factoryApiRequest("GET", `${SUITE}/settings`);
  const { switches, config, revision } = (await response.json()) as SettingsState;
  const known = new Set(config.expenses.rules.map((rule) => rule.accountId));
  const added = accounts
    .filter(({ accountId }) => !known.has(accountId))
    .map(({ accountId, kind, behaviour }): ExpenseRule => ({ accountId, kind, behaviour, variablePercent: 50 }));
  const expenses = { ...config.expenses, allocation: "recent_average", rules: [...config.expenses.rules, ...added] };
  await factoryApiRequest("PUT", `${SUITE}/settings`, {
    expectedRevision: revision,
    action: "save",
    switches,
    config: { ...config, expenses },
  });
}

function AccountRow({
  account,
  checked,
  onCheck,
}: {
  account: ExpenseSuggestion;
  checked?: boolean;
  onCheck?: (checked: boolean) => void;
}) {
  const { cell } = useCellFormat();
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <li>
      <label className="flex items-start gap-3 py-2.5">
        {onCheck && (
          <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(value) => onCheck(value === true)} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium wrap-break-word">{account.name}</span>
          <span className="block text-xs text-muted-foreground">{account.reason}</span>
        </span>
        <span className="shrink-0 text-end text-sm font-medium tabular-nums">
          {cell(account.monthly, "money")}
          <span className="block text-xs font-normal text-muted-foreground">
            {t("factory.ownerIntelligence.everyMonth")}
          </span>
        </span>
      </label>
    </li>
  );
}

function AccountPicker({ accounts, onDone }: { accounts: readonly ExpenseSuggestion[]; onDone: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { toast } = useToast();
  const { cell } = useCellFormat();
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(
    () => new Set(accounts.filter((account) => account.choice === "suggested").map((account) => account.accountId))
  );
  const chosen = accounts.filter((account) => picked.has(account.accountId));
  const total = chosen.reduce((sum, account) => sum + account.monthly, 0);
  const check = (id: number, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(id);
    else next.delete(id);
    setPicked(next);
  };
  const save = async () => {
    setBusy(true);
    try {
      await saveAccounts(chosen);
      onDone();
    } catch (error) {
      toast({
        title: t("factory.ownerIntelligence.theSettingsWereNotSaved"),
        description: errorText(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const group = (choice: ExpenseSuggestion["choice"], title: string) => {
    const list = accounts.filter((account) => account.choice === choice);
    if (list.length === 0) return null;
    const open = choice !== "excluded";
    return (
      <section>
        <h3 className="text-sm font-semibold">{title}</h3>
        <ul className="divide-y">
          {list.map((account) => (
            <AccountRow
              key={account.accountId}
              account={account}
              checked={picked.has(account.accountId)}
              onCheck={open ? (on) => check(account.accountId, on) : undefined}
            />
          ))}
        </ul>
      </section>
    );
  };
  return (
    <div className="space-y-6">
      {group("suggested", t("factory.ownerIntelligence.suggestedAccounts"))}
      {group("check", t("factory.ownerIntelligence.accountsToDecide"))}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">
        <p className="text-sm">
          {t("factory.ownerIntelligence.chosenPerMonth", {
            amount: cell(total, "money"),
          })}
        </p>
        <Button
          type="button"
          disabled={busy || chosen.length === 0}
          onClick={() => void save()}
          data-testid="button-save-expenses"
        >
          {t("factory.ownerIntelligence.countTheseExpenses")}
        </Button>
      </div>
      {group("excluded", t("factory.ownerIntelligence.leftOutOnPurpose"))}
    </div>
  );
}

function SetupSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { companyId } = useSuiteCompany();
  const options = useQuery<{ expenses?: ExpenseSuggestion[] }>({
    queryKey: companyQueryKey(`${SUITE}/settings/options`, companyId),
    enabled: !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const accounts = options.data?.expenses ?? [];
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-xl" data-testid="expense-setup">
        <SheetHeader>
          <SheetTitle>{t("factory.ownerIntelligence.chooseTheFactorysExpenses")}</SheetTitle>
          <SheetDescription>{t("factory.ownerIntelligence.expenseSetupExplanation")}</SheetDescription>
        </SheetHeader>
        {options.isPending && <LoadingState title={t("factory.ownerIntelligence.loadingSettings")} />}
        {options.isError && (
          <ErrorState
            title={t("factory.ownerIntelligence.theSettingsCouldNotBeLoaded")}
            description={errorText(options.error)}
            actionLabel={t("factory.ownerIntelligence.tryAgain")}
            onAction={() => void options.refetch()}
          />
        )}
        {options.data && accounts.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("factory.ownerIntelligence.noExpenseWasPostedLately")}</p>
        )}
        {accounts.length > 0 && <AccountPicker accounts={accounts} onDone={onSaved} />}
      </SheetContent>
    </Sheet>
  );
}

/** Shown while no factory expense is counted. Everyone is told; owners and administrators can fix it here. */
export function ExpenseSetup({ onSaved }: { onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { privileged } = useSuiteCompany();
  const [open, setOpen] = useState(false);
  return (
    <Card
      className="flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft p-4 text-warning-soft-foreground print:hidden"
      data-testid="expense-setup-card"
    >
      <Receipt className="h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-sm font-semibold">{t("factory.ownerIntelligence.factoryExpensesAreNotCountedYet")}</p>
        <p className="text-sm">{t("factory.ownerIntelligence.profitAndBreakEvenLookBetterThan")}</p>
      </div>
      {privileged && (
        <Button type="button" onClick={() => setOpen(true)} data-testid="button-setup-expenses">
          {t("factory.ownerIntelligence.chooseExpenses")}
        </Button>
      )}
      {open && (
        <SetupSheet
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onSaved();
          }}
        />
      )}
    </Card>
  );
}
