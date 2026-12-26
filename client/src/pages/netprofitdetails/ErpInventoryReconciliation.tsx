import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import type { InventoryReconciliation } from "@shared/erpInventoryReconciliation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export function ErpInventoryReconciliation({
  companyId,
  day,
  assets,
  liabilities,
}: {
  companyId: number;
  day?: string;
  assets: (informationalGroup?: ReactNode) => ReactNode;
  liabilities: (informationalGroup?: ReactNode) => ReactNode;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const params = new URLSearchParams({ inventoryReconciliation: "1", expectedCompany: String(companyId) });
  if (day) params.set("day", day);
  const { data, isError, isPending } = useQuery({
    queryKey: erpCompanyDataKey(`/api/stats/net-profit?${params}`, companyId),
    queryFn: getQueryFn<InventoryReconciliation>({ on401: "throw" }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const result = !isError && data?.companyId === companyId ? data : undefined;
  const value = result?.status === "available" && result.netEffectUsd != null ? Number(result.netEffectUsd) : NaN;
  const net = Number.isFinite(value) ? value : null;
  const side = getSide(net);
  const tint = getTint(side);
  const renderResult = () => (
    <div className="space-y-2 border-t border-border/50 px-3 py-2 text-sm">
      {result && <p className="text-xs text-muted-foreground">{result.day}</p>}
      <p className="text-xs text-muted-foreground">{t("netprofitdetails.showsSupportedInventoryDiffere")}</p>
      {isPending && <p role="status">{t("netprofitdetails.checkingInventoryRecords")}</p>}
      {!isPending && !result && <p role="status">{t("netprofitdetails.inventoryEvidenceCouldNot")}</p>}
      {result?.status === "not-applicable" && <p>{t("netprofitdetails.thisComparisonUsesErp")}</p>}
      {result?.status === "too-large" && <p>{t("netprofitdetails.tooManyRecordsTo")}</p>}
      {result?.status === "available" &&
        (result.rows.length === 0 ? (
          <p>{t("netprofitdetails.noSupportedDifferencesFound")}</p>
        ) : (
          <ul className="divide-y">
            {result.rows.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-4 py-2">
                <span>
                  <span className="font-medium">
                    {row.kind === "sale"
                      ? t("netprofitdetails.costAlreadyCountedIn")
                      : t("netprofitdetails.offloadCoveredAStock")}
                  </span>
                  <span className="block break-words text-xs text-muted-foreground">
                    {row.code} · {row.name} · {row.location} · {row.reference}
                  </span>
                </span>
                <span className={`shrink-0 tabular-nums ${Number(row.effectUsd) < 0 ? "text-destructive" : ""}`}>
                  {Number(row.effectUsd) > 0 ? "+" : ""}
                  {usd.format(Number(row.effectUsd))}
                </span>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
  const note = (
    <details
      className={`group overflow-hidden ${side === "neutral" ? "" : "rounded-md border border-border/60"}`}
      data-testid="erp-inventory-shortage-ledger"
      data-side={side}
    >
      <summary
        className={`flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-2 text-sm font-semibold hover-elevate [&::-webkit-details-marker]:hidden ${tint}`}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-open:rotate-90" aria-hidden />
          <span className="text-foreground">{t("netprofitdetails.inventoryImpact")}</span>
          {result?.rows.length ? (
            <span className="rounded-sm bg-background/60 px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
              {result.rows.length}
            </span>
          ) : null}
          <span className="text-xs font-normal text-muted-foreground">{t("netprofitdetails.notIncludedInEither")}</span>
        </span>
        {getNetSpan(net, side)}
      </summary>
      {renderResult()}
    </details>
  );
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      {assets(side === "asset" ? note : undefined)}
      {liabilities(side === "liability" ? note : undefined)}
      {side === "neutral" && <div className="xl:col-span-2">{note}</div>}
    </div>
  );
}

function getSide(net: number | null) {
  return net === null || net === 0 ? "neutral" : net < 0 ? "liability" : "asset";
}

function getNetSpan(net: number | null, side: "neutral" | "liability" | "asset") {
  return (
    net !== null && (
      <span
        className={`ms-auto font-mono font-bold tabular-nums ${side === "liability" ? "text-destructive-soft-foreground" : side === "asset" ? "text-success-soft-foreground" : ""}`}
      >
        {net > 0 ? "+" : ""}
        {usd.format(net)}
      </span>
    )
  );
}

function getTint(side: "neutral" | "liability" | "asset") {
  return side === "asset"
    ? "bg-emerald-50/60 dark:bg-emerald-950/30"
    : side === "liability"
      ? "bg-rose-50/60 dark:bg-rose-950/30"
      : "";
}
