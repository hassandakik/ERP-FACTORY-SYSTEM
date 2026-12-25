import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronRight, ExternalLink } from "lucide-react";

import type { FxHistoryView as DialogView } from "./FxHistoryDialog";
import { sourceLink, color } from "./fxHistoryPresentation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

type FxHistoryView = DialogView["accountList"];
export function FxAccountList({ view }: { view: FxHistoryView }) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { visible, search, setSearch, isLoading, hasSnapshotFx } = view;
  return (
    <>
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("dashboard.searchAnyAccount")}
        aria-label={t("dashboard.searchAccountsLabel")}
      />
      <div className="rounded-md border divide-y">
        <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
          <span>{t("dashboard.account")}</span>
          <span>{t("dashboard.unrealizedGainLoss")}</span>
        </div>
        {visible.map((account) => (
          <FxAccountRow key={account.sourceKey} account={account} view={view} />
        ))}
        {!visible.length && !isLoading && (
          <p className="text-center text-sm text-muted-foreground p-5">
            {search.trim() ? t("dashboard.noMatchingAccountsFx") : t("dashboard.noAccountsNonZero")}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("dashboard.onlyAccountsNonZero", {
          value: hasSnapshotFx ? t("dashboard.totalsReconcile") : t("dashboard.historicalReportDoes"),
        })}
      </p>
    </>
  );
}
function FxAccountRow({ account, view }: { account: FxHistoryView["visible"][number]; view: FxHistoryView }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { factory, selected, setSelected, usd, showTransactions } = view;
  const result = (account.gain ?? 0) - (account.loss ?? 0);
  const href = sourceLink(account.sourceKey, factory);
  const expanded = selected === account.sourceKey;
  return (
    <div key={account.sourceKey}>
      <button
        type="button"
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 text-start px-3 py-3 hover:bg-muted/40"
        onClick={() => setSelected(expanded ? "" : account.sourceKey)}
      >
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium break-words">{account.label}</span>
          <span className="block text-xs text-muted-foreground">
            {account.currencies.join(", ") || t("dashboard.foreignCurrency")}
          </span>
        </span>
        <span className={`text-sm font-medium tabular-nums text-end shrink-0 ${color(result)}`}>{usd(result)}</span>
        <ChevronRight className={`w-4 h-4 shrink-0 text-muted-foreground ${expanded ? "rotate-90" : ""}`} />
      </button>
      {expanded && (
        <div className="px-4 pb-3 pt-1 bg-muted/20 space-y-2 text-sm">
          {account.details.map((detail, index) => (
            <div key={index} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <span>
                <span className="block text-xs text-muted-foreground">{t("dashboard.bookUsdValue")}</span>
                {detail.bookUsd == null ? "—" : usd(detail.bookUsd)}
              </span>
              <span>
                <span className="block text-xs text-muted-foreground">{t("dashboard.revaluedUsdValue")}</span>
                {detail.currentUsd == null ? "—" : usd(detail.currentUsd)}
              </span>
              {detail.native && (
                <span>
                  <span className="block text-xs text-muted-foreground">{t("dashboard.nativeBalance")}</span>
                  {detail.native}
                </span>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 items-center">
            {!account.sourceKey.startsWith("unlinked:") && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  showTransactions(account.sourceKey);
                }}
              >
                {t("dashboard.viewTransactions")}
              </Button>
            )}
            {href && (
              <a
                className="inline-flex gap-1 items-center text-primary hover:underline"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("dashboard.openAccount")} <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
