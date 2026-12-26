/**
 * Command-palette style account search results shown while the Accounts
 * Overview search box has a query.
 *
 * Split out of AccountsLegacy.tsx unchanged, including the Dr/Cr colouring and
 * the hide-balances permission gate.
 */
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { ArrowRight, Pencil, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { FxAgentNativeBalance } from "../accounts/FxAgentNativeBalance";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
import { type Account } from "@/pages/accounts/accountTypes";

export function AccountSearchResults({ model }: { model: AccountsLegacyModel }) {
  const { t } = useModuleTranslation(accountsCatalog);
  const { filteredAccounts, hideBalances } = model;

  if (filteredAccounts.length === 0) {
    return (
      <EmptyState icon={Search} title={t("accounts.noAccountsFound")} description={t("accounts.tryADifferentName")} />
    );
  }

  return (
    <div className="rounded-xl border overflow-hidden divide-y">
      <DirectoryChunks
        count={filteredAccounts.length}
        render={(start, end) =>
          filteredAccounts.slice(start, end).map((acc) => {
            const balanceSide = acc.balanceSide || (acc.balance >= 0 ? "Dr" : "Cr");
            return (
              <div
                key={acc.id}
                className="w-full flex items-center gap-3 px-4 py-3 text-start hover:bg-muted/40 transition-colors group"
              >
                <button
                  data-testid={`button-search-account-${acc.accountId}`}
                  className="flex flex-1 min-w-0 items-center gap-3 text-start"
                  onClick={() => model.handleAccountChange(acc.id)}
                >
                  <AccountResultLabel acc={acc} />
                  {!hideBalances && acc.fxWallet ? (
                    <FxAgentNativeBalance wallet={acc.fxWallet} />
                  ) : (
                    !hideBalances && (
                      <span
                        className={cn(
                          "font-mono tabular-nums text-sm font-medium shrink-0",
                          balanceSide === "Dr" ? "text-success-soft-foreground" : "text-warning-soft-foreground"
                        )}
                      >
                        {model.formatAmountForAccount(Math.abs(acc.balance), acc.type)}
                        <span className="ms-1 text-[11px] opacity-60">{balanceSide}</span>
                      </span>
                    )
                  )}
                </button>
                {model.canChangeExistingRecords && acc.type === "ledger" && (
                  <button
                    type="button"
                    className="opacity-0 group-hover:opacity-100 touch:opacity-100 focus-visible:opacity-100 transition-opacity p-1 rounded-sm hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                    onClick={() => model.openEditAccountDialog(acc)}
                    title={t("accounts.editAccount")}
                    aria-label={t("accounts.edit", { name: acc.name })}
                    data-testid={`button-edit-account-${acc.accountId}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0 rtl:-scale-x-100" />
              </div>
            );
          })
        }
      />
    </div>
  );
}

function AccountResultLabel({ acc }: { acc: Account }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="flex-1 min-w-0 flex items-center gap-2.5">
      <span className="text-sm font-medium truncate">{acc.name}</span>
      {acc.type === "employee" && <span className="text-[11px] text-muted-foreground">{t("accounts.payroll")}</span>}
      {acc.type === "ledger" && <span className="text-[11px] text-muted-foreground">{t("accounts.ledger")}</span>}
      {acc.accountId && <span className="text-[11px] text-muted-foreground font-mono shrink-0">#{acc.accountId}</span>}
    </div>
  );
}
