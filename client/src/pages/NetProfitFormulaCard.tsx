// Extracted from ./NetProfitDetails.tsx
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Minus, TrendingUp, Wallet, Scale } from "lucide-react";
import type { NetProfitData } from "@/pages/NetProfitDetailsTypes";
import { NetPositionCalculationEvidence } from "./netprofitdetails/NetPositionCalculationEvidence";

export function NetProfitFormulaCard({
  formatAmount,
  forUsTotal,
  data,
  onUsTotal,
  isPositive,
  netPos,
  assetPct,
  movement,
  explanationOpen,
  onExplanationToggle,
}: {
  formatAmount: (amount: number | string | null | undefined) => string;
  forUsTotal: number;
  data: NetProfitData | undefined;
  onUsTotal: number;
  isPositive: boolean;
  netPos: number;
  assetPct: number;
  movement?: ReactNode;
  explanationOpen?: boolean;
  onExplanationToggle?: (open: boolean) => void;
}) {
  return (
    <Card data-testid="card-formula" className="overflow-hidden">
      <CardContent className="p-0">
        {/* Three stat blocks */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
          {/* What We Have */}
          <div className="p-5 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 shrink-0">
              <Wallet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">What We Have</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                {formatAmount(forUsTotal)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{data?.forUs.accounts?.length || 0} asset accounts</p>
            </div>
          </div>

          {/* What We Owe */}
          <div className="p-5 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-rose-100 dark:bg-rose-900/50 shrink-0">
              <Scale className="h-5 w-5 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">What We Owe</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 truncate">
                {formatAmount(onUsTotal)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {data?.onUs.accounts?.length || 0} liability accounts
              </p>
            </div>
          </div>

          {/* Net Position */}
          <div
            className={`p-5 flex items-center gap-4 ${isPositive ? "bg-emerald-50/40 dark:bg-emerald-950/20" : "bg-rose-50/40 dark:bg-rose-950/20"}`}
          >
            <div
              className={`p-2.5 rounded-xl shrink-0 ${isPositive ? "bg-emerald-100 dark:bg-emerald-900/50" : "bg-rose-100 dark:bg-rose-900/50"}`}
            >
              {isPositive ? (
                <TrendingUp className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Minus className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-0.5">Net Position</p>
              <p
                className={`text-2xl font-bold font-mono tabular-nums truncate ${isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}
              >
                {formatAmount(netPos)}
              </p>
              <Badge variant={isPositive ? "default" : "destructive"} className="mt-1 text-xs">
                {data?.netPositionLabel || "Net Position"}
              </Badge>
            </div>
          </div>
        </div>

        <NetPositionRatioBar assetPct={assetPct} />
        {data && (
          <NetPositionCalculationEvidence
            data={data}
            formatAmount={formatAmount}
            movement={movement}
            open={explanationOpen}
            onOpenChange={onExplanationToggle}
          />
        )}
      </CardContent>
    </Card>
  );
}

function NetPositionRatioBar({ assetPct }: { assetPct: number }) {
  return (
    <div className="px-5 pb-4 pt-1">
      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
        <span>Assets {assetPct.toFixed(0)}%</span>
        <span>Liabilities {(100 - assetPct).toFixed(0)}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-rose-200 dark:bg-rose-900/60 overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-500 dark:bg-emerald-500 transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, assetPct))}%` }}
        />
      </div>
    </div>
  );
}
