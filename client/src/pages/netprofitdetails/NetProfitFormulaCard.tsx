import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./NetProfitDetails.tsx
import type { ReactNode } from "react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import { Badge } from "@/components/ui/badge";
import { ArrowDownRight, Minus, TrendingUp, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import type { NetProfitData } from "@/pages/netprofitdetails/NetProfitDetailsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

interface NetProfitFormulaCardProps {
  formatAmount: (amount: number | string | null | undefined) => string;
  forUsTotal: number;
  data: NetProfitData | undefined;
  onUsTotal: number;
  isPositive: boolean;
  netPos: number;
  assetPct: number;
  showBalanceCalculation?: boolean;
  /** Buttons beside the net figure. */
  actions?: ReactNode;
}

/** The net figure, then what we have and what we owe behind it. */
export function NetProfitFormulaCard({
  formatAmount,
  forUsTotal,
  data,
  onUsTotal,
  isPositive,
  netPos,
  assetPct,
  showBalanceCalculation = false,
  actions,
}: NetProfitFormulaCardProps) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div data-testid="card-formula" className="grid gap-3 lg:grid-cols-4">
      <section className={cn(SURFACE_CLASS, "overflow-hidden lg:col-span-2")}>
        <NetFigure {...{ formatAmount, netPos, isPositive, actions }} label={data?.netPositionLabel} />
        <NetPositionRatioBar assetPct={assetPct} />
        {showBalanceCalculation && (
          <BalanceCalculation
            {...{ formatAmount, forUsTotal, onUsTotal, netPos }}
            opening={data?.periodOpeningNetPosition}
          />
        )}
      </section>
      <StatCard
        filled
        title={t("netprofitdetails.whatWeHave")}
        value={formatAmount(forUsTotal)}
        hint={tNode("netprofitdetails.assetAccounts", { count: data?.forUs.accounts?.length || 0 })}
        icon={Wallet}
        tone="success"
      />
      <StatCard
        filled
        title={t("netprofitdetails.whatWeOwe")}
        value={formatAmount(onUsTotal)}
        hint={tNode("netprofitdetails.liabilityAccounts", { count: data?.onUs.accounts?.length || 0 })}
        icon={ArrowDownRight}
        tone="destructive"
      />
    </div>
  );
}

function NetFigure({
  formatAmount,
  netPos,
  isPositive,
  actions,
  label,
}: Pick<NetProfitFormulaCardProps, "formatAmount" | "netPos" | "isPositive" | "actions"> & { label?: string }) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const Icon = isPositive ? TrendingUp : Minus;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 p-4 pb-3 sm:p-5 sm:pb-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{uiLabel("netPosition")}</p>
          <p
            className={cn(
              "wrap-break-word text-2xl font-bold tracking-tight tabular-nums sm:text-3xl",
              !isPositive && "text-destructive-soft-foreground"
            )}
          >
            {formatAmount(netPos)}
          </p>
          <Badge variant={isPositive ? "success" : "destructive"} className="mt-1">
            {label || t("netprofitdetails.netPosition")}
          </Badge>
        </div>
      </div>
      {actions}
    </div>
  );
}

function BalanceCalculation({
  formatAmount,
  forUsTotal,
  onUsTotal,
  netPos,
  opening,
}: Pick<NetProfitFormulaCardProps, "formatAmount" | "forUsTotal" | "onUsTotal" | "netPos"> & { opening?: number }) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <p className="border-t px-4 py-3 text-sm sm:px-5" data-testid="net-position-balance-calculation">
      <span className="font-medium">
        {opening === undefined ? t("netprofitdetails.whatWeHaveWhat") : t("netprofitdetails.changeInWhatWe")}
      </span>
      <span className="mt-1 block tabular-nums">
        {formatAmount(forUsTotal)} − {onUsTotal < 0 ? `(${formatAmount(onUsTotal)})` : formatAmount(onUsTotal)}
        {" = "}
        {formatAmount(netPos)}
      </span>
    </p>
  );
}

function NetPositionRatioBar({ assetPct }: { assetPct: number }) {
  const { tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="px-4 pb-4 sm:px-5">
      <div className="h-2.5 overflow-hidden rounded-full bg-destructive">
        <div
          className="h-full border-e-2 border-card bg-success"
          style={{ width: `${Math.min(100, Math.max(0, assetPct))}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
        <span>{tNode("netprofitdetails.assets", { assetPct: assetPct.toFixed(0) })}</span>
        <span>{tNode("netprofitdetails.liabilities", { value: (100 - assetPct).toFixed(0) })}</span>
      </div>
    </div>
  );
}
