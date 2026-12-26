import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Eye, EyeOff, Plus, Minus, Equal, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { NetProfitData } from "./NetProfitDetailsTypes";
import type { AccountItem } from "./NetPositionSidePanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

type Side = "assets" | "liabilities" | "equity";
type CustomRow = AccountItem & { key: string };

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function keyedAccounts(side: Side, accounts: AccountItem[]): CustomRow[] {
  const occurrences = new Map<string, number>();
  return accounts.map((account) => {
    const identity = JSON.stringify(
      account.id != null ? [side, "ledger", account.id] : [side, account.code, account.name, account.category]
    );
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return { ...account, key: JSON.stringify([identity, occurrence]) };
  });
}

function sumVisible(rows: CustomRow[], hidden: ReadonlySet<string>) {
  return rows.reduce((total, row) => (hidden.has(row.key) ? total : total.plus(row.value)), new Money(0));
}

function loadHidden(key: string): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []);
  } catch {
    return new Set();
  }
}

function CustomSide({
  side,
  rows,
  hidden,
  toggle,
  total,
  formatAmount,
}: {
  side: Side;
  rows: CustomRow[];
  hidden: ReadonlySet<string>;
  toggle: (key: string) => void;
  total: number;
  formatAmount: (n: number) => string;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const title =
    side === "assets"
      ? t("netprofitdetails.whatWeHave")
      : side === "liabilities"
        ? t("netprofitdetails.whatWeOwe")
        : t("netprofitdetails.partnerCapitalEquity");
  const Icon = side === "assets" ? Plus : side === "liabilities" ? Minus : Scale;
  const color =
    side === "assets"
      ? "text-success-soft-foreground"
      : side === "liabilities"
        ? "text-destructive-soft-foreground"
        : "text-violet-600 dark:text-violet-400";
  return (
    <section className="space-y-1" aria-label={title}>
      <div className={`flex items-center gap-1.5 mb-2 text-xs font-semibold uppercase tracking-wide ${color}`}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {title}
      </div>
      {rows.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">{uiLabel("noAccounts")}</p>}
      {rows.map((row) => {
        const excluded = hidden.has(row.key);
        const VisibilityIcon = excluded ? EyeOff : Eye;
        return (
          <button
            key={row.key}
            type="button"
            aria-label={t("netprofitdetails.includeInCustomNet", { name: row.name })}
            aria-pressed={!excluded}
            onClick={() => toggle(row.key)}
            className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-md text-sm text-start hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-opacity ${excluded ? "opacity-50" : ""}`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <VisibilityIcon
                aria-hidden="true"
                className={`h-3.5 w-3.5 shrink-0 ${excluded ? "text-muted-foreground" : color}`}
              />
              <span className={excluded ? "line-through text-muted-foreground break-words" : "break-words"}>
                {row.name}
              </span>
            </span>
            <span
              className={`shrink-0 whitespace-nowrap font-mono tabular-nums ${excluded ? "text-muted-foreground" : color}`}
            >
              {formatAmount(row.value)}
            </span>
          </button>
        );
      })}
      <div className="flex justify-between items-center px-3 py-2 rounded-md bg-muted/50 mt-1">
        <span className={`text-xs font-semibold ${color}`}>{uiLabel("visibleSubtotal")}</span>
        <span data-testid={`custom-net-position-${side}-total`} className={`font-mono font-bold tabular-nums ${color}`}>
          {formatAmount(total)}
        </span>
      </div>
    </section>
  );
}

/** Display-only scenario: never changes ledger balances, official reports, or exports. */
export function ErpCustomNetPositionView({
  companyId,
  data,
  formatAmount,
}: {
  companyId: number;
  data: Pick<NetProfitData, "forUs" | "onUs" | "equity" | "netPosition" | "forUsTotal" | "onUsTotal">;
  formatAmount: (n: number) => string;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  // The parent keys this component by company so selections cannot leak across companies.
  const storageKey = `erp_netpos_details_custom_view_hidden:${companyId}`;
  const [hidden, setHidden] = useState(() => loadHidden(storageKey));
  useEffect(() => {
    try {
      if (hidden.size) localStorage.setItem(storageKey, JSON.stringify([...hidden]));
      else localStorage.removeItem(storageKey);
    } catch {
      // Storage is optional: the view still works for the current session.
    }
  }, [storageKey, hidden]);

  const assets = useMemo(() => keyedAccounts("assets", data.forUs.accounts), [data.forUs.accounts]);
  const liabilities = useMemo(() => keyedAccounts("liabilities", data.onUs.accounts), [data.onUs.accounts]);
  const includesEquity = data.equity?.includedInNetPosition === true;
  const equity = useMemo(
    () => keyedAccounts("equity", includesEquity ? (data.equity?.accounts ?? []) : []),
    [includesEquity, data.equity?.accounts]
  );
  const allRows = [...assets, ...liabilities, ...equity];
  const hiddenCount = allRows.filter((row) => hidden.has(row.key)).length;
  const assetTotal = sumVisible(assets, hidden);
  const liabilityTotal = sumVisible(liabilities, hidden);
  const equityTotal = sumVisible(equity, hidden);
  const customNet = assetTotal.minus(liabilityTotal).plus(equityTotal).toDecimalPlaces(2).toNumber();
  const allIncludedNet = sumVisible(assets, new Set<string>())
    .minus(sumVisible(liabilities, new Set<string>()))
    .plus(sumVisible(equity, new Set<string>()));
  const unreconciled =
    !allIncludedNet.toDecimalPlaces(2).equals(data.netPosition) ||
    !sumVisible(assets, new Set<string>()).toDecimalPlaces(2).equals(data.forUsTotal) ||
    !sumVisible(liabilities, new Set<string>()).toDecimalPlaces(2).equals(data.onUsTotal);
  const toggle = (key: string) =>
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <Card data-testid="card-erp-custom-net-position">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{uiLabel("customNetPositionView")}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">{t("netprofitdetails.toggleAccountsToCalculate")}</p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={hidden.size === 0}
              onClick={() => setHidden(new Set())}
            >
              <Eye className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
              {t("netprofitdetails.showAll")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={hiddenCount === allRows.length}
              onClick={() => setHidden((previous) => new Set([...previous, ...allRows.map((row) => row.key)]))}
            >
              <EyeOff className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
              {t("netprofitdetails.hideAll")}
            </Button>
            <div
              aria-live="polite"
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold font-mono tabular-nums ${customNet >= 0 ? "bg-success-soft text-success-soft-foreground" : "bg-destructive-soft text-destructive-soft-foreground"}`}
            >
              <Equal className="h-3.5 w-3.5" aria-hidden="true" />
              <span data-testid="custom-net-position-total">{formatAmount(customNet)}</span>
            </div>
          </div>
        </div>
        {unreconciled && (
          <p role="status" className="text-xs text-warning-soft-foreground">
            {t("netprofitdetails.theListedAccountBalances")}
          </p>
        )}
      </CardHeader>
      <CardContent className="pt-0">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <CustomSide
            side="assets"
            rows={assets}
            hidden={hidden}
            toggle={toggle}
            total={assetTotal.toNumber()}
            formatAmount={formatAmount}
          />
          <CustomSide
            side="liabilities"
            rows={liabilities}
            hidden={hidden}
            toggle={toggle}
            total={liabilityTotal.toNumber()}
            formatAmount={formatAmount}
          />
          {includesEquity && (
            <CustomSide
              side="equity"
              rows={equity}
              hidden={hidden}
              toggle={toggle}
              total={equityTotal.toNumber()}
              formatAmount={formatAmount}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
