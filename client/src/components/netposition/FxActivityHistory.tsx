import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExternalLink } from "lucide-react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

import type { FxHistoryView as DialogView } from "./FxHistoryDialog";
import { sourceLink, num, eventLabels } from "./fxHistoryPresentation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

type FxHistoryView = DialogView["history"];
export function FxActivityHistory({ view }: { view: FxHistoryView }) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { tab, to, activity, factory } = view;
  return (
    <>
      <FxActivityFilters view={view} />
      {tab === "rates" && Boolean(activity.data?.latestRates?.length) && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">
            {tNode("dashboard.latestSavedRates", { value: to ? t("dashboard.through", { to: String(to) }) : "" })}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {activity.data?.latestRates?.map((rate) => (
              <div key={rate.id} className="rounded-md border p-3">
                <div className="text-xs text-muted-foreground">{rate.reference}</div>
                <div className="font-semibold tabular-nums">{num(rate.rate)}</div>
                <div className="text-xs text-muted-foreground">{rate.date}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {factory ? t("dashboard.ratesSavedFactory") : t("dashboard.storedCurrencyPairs")}
          </p>
          <h3 className="text-sm font-medium">{t("dashboard.rateHistory")}</h3>
        </section>
      )}
      <ActivityTable view={view} />
      {activity.data?.truncated && (
        <p className="text-xs text-warning-soft-foreground">{t("dashboard.moreRecordsExist")}</p>
      )}
    </>
  );
}
function FxActivityFilters({ view }: { view: FxHistoryView }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { tab, accounts, source, setSource, from, to, asOf, setFrom, setTo } = view;
  return (
    <div className="flex flex-wrap gap-2 items-end">
      {tab === "transactions" && (
        <label className="text-xs text-muted-foreground flex-1 min-w-[160px]">
          {t("dashboard.account")}
          <select
            className="block h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground"
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="">{t("dashboard.allCompanyAccounts")}</option>
            {accounts
              .filter((a) => !a.sourceKey.startsWith("unlinked:"))
              .map((a) => (
                <option key={a.sourceKey} value={a.sourceKey}>
                  {a.label}
                </option>
              ))}
          </select>
        </label>
      )}
      <BrowseRangeNavigation
        from={from}
        to={to}
        onChange={(from, to) => {
          setFrom(from);
          setTo(to);
        }}
        scopeKey="fx-history"
        bounds={{ maxDate: asOf || undefined }}
        primary={false}
      >
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <label className="text-xs text-muted-foreground">
            {t("dashboard.from")}
            <Input type="date" value={from} max={to || asOf} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-xs text-muted-foreground">
            {t("dashboard.to")}
            <Input type="date" value={to} min={from || undefined} max={asOf} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      </BrowseRangeNavigation>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setFrom("");
          setTo("");
          setSource("");
        }}
      >
        {uiLabel("clear")}
      </Button>
    </div>
  );
}
function ActivityTable({ view }: { view: FxHistoryView }) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { tab, entries, activity, names, factory, usd } = view;
  return (
    <div className="rounded-md border overflow-x-auto">
      <MobileCardsTable className="w-full text-start text-sm">
        <thead className="bg-muted/50 text-muted-foreground text-xs">
          <tr>
            <th className="px-3 py-2">{uiLabel("date")}</th>
            <th className="px-3 py-2">
              {tab === "rates" ? t("dashboard.currencyQuote") : t("dashboard.accountTransaction")}
            </th>
            {tab === "transactions" && <th className="px-3 py-2 text-end">{uiLabel("amount")}</th>}
            <th className="px-3 py-2 text-end">{uiLabel("rate")}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {entries.map((entry) => {
            const href = entry.voucherId
              ? `${factory ? "/factory" : ""}/voucher-detail/${entry.voucherId}`
              : sourceLink(entry.sourceKey, factory);
            return (
              <tr key={entry.id} title={entry.description} data-testid={`row-fx-event-${entry.id}`}>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">{entry.date}</td>
                <td className="px-3 py-2">
                  <span className="block font-medium">
                    {tab === "rates"
                      ? entry.reference
                      : (entry.sourceKey && names.get(entry.sourceKey)) || eventLabels[entry.kind]}
                  </span>
                  {tab === "transactions" && (
                    <span className="block text-xs text-muted-foreground">
                      {href ? (
                        <a
                          href={href}
                          className="text-primary hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {entry.reference} <ExternalLink className="w-3 h-3 inline" />
                        </a>
                      ) : (
                        entry.reference
                      )}
                    </span>
                  )}
                  {tab === "rates" && <span className="block text-xs text-muted-foreground">{entry.description}</span>}
                </td>
                {tab === "transactions" && (
                  <td className="px-3 py-2 text-end tabular-nums whitespace-nowrap">
                    {num(entry.nativeAmount)} {entry.currency}
                    {entry.usdAmount !== null && (
                      <span className="block text-xs text-muted-foreground">
                        {tNode("dashboard.recordedUsd", { usd: usd(Number(entry.usdAmount)) })}
                      </span>
                    )}
                  </td>
                )}
                <td className="px-3 py-2 text-end tabular-nums">{num(entry.rate)}</td>
              </tr>
            );
          })}
        </tbody>
      </MobileCardsTable>
      {!entries.length && !activity.isLoading && (
        <p className="p-5 text-center text-sm text-muted-foreground">{t("dashboard.noRecordedEntries")}</p>
      )}
    </div>
  );
}
