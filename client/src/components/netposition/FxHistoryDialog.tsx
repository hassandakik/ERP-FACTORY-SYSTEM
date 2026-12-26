/**
 * Shared read-only company-wide FX report. Totals come from Net Position;
 * historical activity is evidence, not realized profit or fabricated postings.
 */
import { ErrorText } from "@/components/error-help/ErrorText";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeftRight, RefreshCw } from "lucide-react";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest } from "@/lib/queryClient";
import { buildFxReportAccounts, hasVisibleFxResult, type FxAccountEvidence, type FxTotalRow } from "./fxReportAccounts";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
export type { FxHistoryBreakdown } from "./fxReportAccounts";

import { color, type FxActivityEntry } from "./fxHistoryPresentation";
import { FxAccountList } from "./FxAccountList";
import { FxActivityHistory } from "./FxActivityHistory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
interface FxActivityData {
  companyId: number;
  mode: "erp" | "factory";
  entries: FxActivityEntry[];
  accounts?: FxAccountEvidence[];
  latestRates?: FxActivityEntry[];
  truncated: boolean;
}
type Tab = "accounts" | "transactions" | "rates";
export interface FxHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gain?: FxTotalRow;
  loss?: FxTotalRow;
  scope: "erp" | "factory";
  companyId?: number;
  asOf?: string;
  historical?: boolean;
}
const usd = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
function useFxData(props: FxHistoryDialogProps, view: Tab, from = "", to = "", source = "", enabled = true) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { companyId, scope, open, asOf } = props;
  const endpoint =
    scope === "factory" ? "/api/factory/net-position/fx-activity" : "/api/accounts/multi-currency/fx-activity";
  return useQuery<FxActivityData>({
    queryKey: companyQueryKey(endpoint, companyId, scope, view, from, to, source, asOf || ""),
    enabled: open && enabled && companyId != null,
    queryFn: async () => {
      const params = new URLSearchParams({ view });
      if (from) params.set("from", from);
      const cutoff = asOf && (!to || to > asOf) ? asOf : to;
      if (cutoff) params.set("to", cutoff);
      if (source) params.set("sourceKey", source);
      const response = await apiRequest("GET", `${endpoint}?${params}`);
      const result: FxActivityData = await response.json();
      if (result.companyId !== companyId || result.mode !== scope)
        throw new Error(t("dashboard.companyContextChangedReopen"));
      return result;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

function useFxHistoryView(props: FxHistoryDialogProps) {
  const { gain, loss, scope, asOf } = props;
  const factory = scope === "factory";
  const [tab, setTab] = useState<Tab>("accounts");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const catalog = useFxData(props, "accounts");
  const activity = useFxData(
    props,
    tab === "rates" ? "rates" : "transactions",
    from,
    to,
    tab === "transactions" ? source : "",
    tab !== "accounts"
  );
  const accounts = useMemo(() => buildFxReportAccounts(gain, loss, catalog.data?.accounts), [gain, loss, catalog.data]);
  const names = useMemo(() => new Map(accounts.map((a) => [a.sourceKey, a.label])), [accounts]);
  const visible = accounts.filter(
    (a) =>
      hasVisibleFxResult(a) &&
      `${a.label} ${a.currencies.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase())
  );
  const totalGain = gain?.value ?? 0;
  const totalLoss = loss?.value ?? 0;
  const hasSnapshotFx = !props.historical || Boolean(gain || loss);
  const net = Math.round((totalGain - totalLoss) * 100) / 100;
  const active = tab === "accounts" ? catalog : activity;
  const entries = activity.data?.entries ?? [];

  function showTransactions(key: string) {
    setSource(key);
    setFrom("");
    setTo("");
    setTab("transactions");
  }
  return {
    tab,
    setTab,
    catalog,
    activity,
    hasSnapshotFx,
    factory,
    asOf,
    active,
    totals: { totalGain, totalLoss, net },
    accountList: {
      visible,
      search,
      setSearch,
      selected,
      setSelected,
      isLoading: catalog.isLoading,
      hasSnapshotFx,
      factory,
      usd,
      showTransactions,
    },
    history: {
      tab,
      accounts,
      source,
      setSource,
      from,
      setFrom,
      to,
      setTo,
      asOf,
      activity,
      factory,
      entries,
      names,
      usd,
    },
  };
}
export type FxHistoryView = ReturnType<typeof useFxHistoryView>;

export function FxHistoryDialog(props: FxHistoryDialogProps) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const { open, onOpenChange } = props;
  const view = useFxHistoryView(props);
  const {
    factory,
    asOf,
    tab,
    setTab,
    active,
    catalog,
    activity,
    hasSnapshotFx,
    totals: { totalGain, totalLoss, net },
  } = view;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[96vw] max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        data-testid="dialog-fx-history"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5" /> {t("dashboard.fxGainLoss")}
          </DialogTitle>
          <DialogDescription>
            {tNode("dashboard.allCompanyAccountsUsd", {
              value: factory ? t("dashboard.factory") : "ERP",
              value2: asOf ? ` ${t("dashboard.asOf", { asOf })}` : "",
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 sm:gap-3">
          {[
            { label: t("dashboard.totalGains"), value: totalGain, tint: color(totalGain) },
            { label: t("dashboard.totalLosses"), value: totalLoss === 0 ? 0 : -totalLoss, tint: color(-totalLoss) },
            { label: t("dashboard.netFxResult"), value: net, tint: color(net) },
          ].map((item) => (
            <div key={item.label} className="min-w-0 rounded-lg border p-2 sm:p-4">
              <div className="text-xs text-muted-foreground">{item.label}</div>
              <div className={`font-semibold tabular-nums text-sm sm:text-xl break-words ${item.tint}`}>
                {hasSnapshotFx ? usd(item.value) : "—"}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1 items-center border-b pb-2">
          <ToggleGroup aria-label={t("dashboard.fxHistoryView")}>
            {(
              [
                ["accounts", t("dashboard.fxAccounts")],
                ["transactions", t("dashboard.fxTransactionHistory")],
                ["rates", t("dashboard.fxExchangeRates")],
              ] as const
            ).map(([value, label]) => (
              <ToggleGroupItem pressed={tab === value} key={value} onClick={() => setTab(value)}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ms-auto"
            title={t("dashboard.refreshRecorded")}
            onClick={() => {
              void catalog.refetch();
              if (tab !== "accounts") void activity.refetch();
            }}
            disabled={active.isFetching || props.companyId == null}
          >
            <RefreshCw className="h-4 w-4" />
            <span className="sr-only">{t("dashboard.refresh")}</span>
          </Button>
        </div>
        <div className="min-h-0 overflow-y-auto space-y-3 pe-1">
          {active.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          )}
          {active.error && (
            <ErrorText role="alert" className="text-sm text-destructive">
              {tNode("dashboard.couldNotLoadComplete", { message: (active.error as Error).message })}
            </ErrorText>
          )}
          {tab === "accounts" ? <FxAccountList view={view.accountList} /> : <FxActivityHistory view={view.history} />}
        </div>
        <p className="text-xs text-muted-foreground border-t pt-2">{t("dashboard.unrealizedFx")}</p>
      </DialogContent>
    </Dialog>
  );
}
