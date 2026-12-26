import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./NetProfitDetails.tsx
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Minus, TrendingUp, Wallet, Scale } from "lucide-react";
import type { NetProfitData } from "@/pages/netprofitdetails/NetProfitDetailsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

export function NetProfitFormulaCard({
  formatAmount,
  forUsTotal,
  data,
  onUsTotal,
  isPositive,
  netPos,
  assetPct,
  showBalanceCalculation = false,
}: {
  formatAmount: (amount: number | string | null | undefined) => string;
  forUsTotal: number;
  data: NetProfitData | undefined;
  onUsTotal: number;
  isPositive: boolean;
  netPos: number;
  assetPct: number;
  showBalanceCalculation?: boolean;
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <Card data-testid="card-formula" className="overflow-hidden">
      <CardContent className="p-0">
        {/* Three stat blocks */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
          <NetPositionAssets {...{ formatAmount, forUsTotal, data }} />

          {/* What We Owe */}
          <WhatWeOweSection formatAmount={formatAmount} onUsTotal={onUsTotal} data={data} />

          {/* Net Position */}
          <div
            className={`p-5 flex items-center gap-4 ${isPositive ? "bg-emerald-50/40 dark:bg-emerald-950/20" : "bg-rose-50/40 dark:bg-rose-950/20"}`}
          >
            <div className={`p-2.5 rounded-xl shrink-0 ${isPositive ? "bg-success-soft" : "bg-destructive-soft"}`}>
              {isPositive ? (
                <TrendingUp className="h-5 w-5 text-success-soft-foreground" />
              ) : (
                <Minus className="h-5 w-5 text-destructive-soft-foreground" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">
                {uiLabel("netPosition")}
              </p>
              <p
                className={`text-2xl font-bold font-mono tabular-nums truncate ${isPositive ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
              >
                {formatAmount(netPos)}
              </p>
              <Badge variant={isPositive ? "default" : "destructive"} className="mt-1 text-xs">
                {data?.netPositionLabel || t("netprofitdetails.netPosition")}
              </Badge>
            </div>
          </div>
        </div>

        {showBalanceCalculation && (
          <p className="border-t px-5 py-3 text-sm" data-testid="net-position-balance-calculation">
            <span className="font-medium">
              {data?.periodOpeningNetPosition === undefined
                ? t("netprofitdetails.whatWeHaveWhat")
                : t("netprofitdetails.changeInWhatWe")}
            </span>
            <span className="mt-1 block font-mono tabular-nums">
              {formatAmount(forUsTotal)} − {onUsTotal < 0 ? `(${formatAmount(onUsTotal)})` : formatAmount(onUsTotal)}
              {" = "}
              {formatAmount(netPos)}
            </span>
          </p>
        )}
        <NetPositionRatioBar assetPct={assetPct} />
      </CardContent>
    </Card>
  );
}

function WhatWeOweSection({
  formatAmount,
  onUsTotal,
  data,
}: {
  formatAmount: (amount: number | string | null | undefined) => string;
  onUsTotal: number;
  data: NetProfitData | undefined;
}) {
  const { tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="p-5 flex items-center gap-4">
      <div className="p-2.5 rounded-xl bg-destructive-soft shrink-0">
        <Scale className="h-5 w-5 text-destructive-soft-foreground" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">
          {uiLabel("whatWeOwe")}
        </p>
        <p className="text-2xl font-bold font-mono tabular-nums text-destructive-soft-foreground truncate">
          {formatAmount(onUsTotal)}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {tNode("netprofitdetails.liabilityAccounts", { count: data?.onUs.accounts?.length || 0 })}
        </p>
      </div>
    </div>
  );
}

function NetPositionRatioBar({ assetPct }: { assetPct: number }) {
  const { tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="px-5 pb-4 pt-1">
      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
        <span>{tNode("netprofitdetails.assets", { assetPct: assetPct.toFixed(0) })}</span>
        <span>{tNode("netprofitdetails.liabilities", { value: (100 - assetPct).toFixed(0) })}</span>
      </div>
      <div className="h-1.5 rounded-full bg-destructive-soft overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 dark:bg-emerald-500 transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, assetPct))}%` }}
        />
      </div>
    </div>
  );
}

function NetPositionAssets({
  formatAmount,
  forUsTotal,
  data,
}: Pick<Parameters<typeof NetProfitFormulaCard>[0], "formatAmount" | "forUsTotal" | "data">) {
  const { tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="p-5 flex items-center gap-4">
      <div className="p-2.5 rounded-xl bg-success-soft shrink-0">
        <Wallet className="h-5 w-5 text-success-soft-foreground" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">
          {uiLabel("whatWeHave")}
        </p>
        <p className="text-2xl font-bold font-mono tabular-nums text-success-soft-foreground truncate">
          {formatAmount(forUsTotal)}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {tNode("netprofitdetails.assetAccounts", { count: data?.forUs.accounts?.length || 0 })}
        </p>
      </div>
    </div>
  );
}
