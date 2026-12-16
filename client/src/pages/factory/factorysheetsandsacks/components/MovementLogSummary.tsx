/**
 * Movement log period cards and column rules. The cards always cover every
 * loaded movement of the period/direction/item toolbar; column rules are
 * evaluated by the server before its row limit and only narrow the list.
 */
import type { ReactNode } from "react";
import { ArrowDownCircle, ArrowUpCircle, BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/formatNumber";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  sheetsSacksLogHeaderContract,
  sheetsSacksLogHeaderFields,
  sheetsSacksLogHeaderKinds,
  sheetsSacksLogHeaderLabels,
} from "@shared/sheetsSacksLogHeaders";
import { usd } from "./MovementLogContent";
import type { movementTotals } from "./movementLogTotals";
import type { useMovementLogRules } from "./useMovementLogRules";

function Card(props: { tone: string; icon: ReactNode; label: string; value: string; detail?: string }) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${props.tone}`}>
      <div className="flex items-center gap-1.5 text-xs mb-1">
        {props.icon}
        <span className="font-medium">{props.label}</span>
      </div>
      <p className="font-mono font-bold text-sm">{props.value}</p>
      {props.detail && <p className="text-xs mt-0.5">{props.detail}</p>}
    </div>
  );
}

export function MovementLogSummary({ totals, count }: { totals: ReturnType<typeof movementTotals>; count: number }) {
  const gain = totals.net >= 0;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Card
        tone="bg-success-soft text-success-soft-foreground"
        icon={<ArrowUpCircle className="h-3.5 w-3.5" />}
        label="Total In"
        value={`${formatCount(totals.inPcs)} pcs`}
        detail={usd(totals.inVal)}
      />
      <Card
        tone="bg-destructive-soft text-destructive-soft-foreground"
        icon={<ArrowDownCircle className="h-3.5 w-3.5" />}
        label="Total Out"
        value={`${formatCount(totals.outPcs)} pcs`}
        detail={usd(totals.outVal)}
      />
      <Card
        tone={gain ? "bg-primary/5 text-primary" : "bg-warning-soft text-warning-soft-foreground"}
        icon={gain ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
        label="Net Change"
        value={`${gain ? "+" : ""}${formatCount(totals.net)} pcs`}
      />
      <Card
        tone="bg-muted/30"
        icon={<BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />}
        label="Transactions"
        value={formatCount(count)}
      />
    </div>
  );
}

export function MovementLogColumnFilters({ rules }: { rules: ReturnType<typeof useMovementLogRules> }) {
  const { state, filtered } = rules;
  return (
    <div>
      <ColumnFilterToolbar testId="movement-log-column-filters" label="Movement log column filters">
        {sheetsSacksLogHeaderFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={sheetsSacksLogHeaderContract}
            label={sheetsSacksLogHeaderLabels[field]}
            kind={sheetsSacksLogHeaderKinds[field]}
            state={state}
            testId={`movement-log-filter-${field}`}
            facetKey="movement-log-header-facet"
            fallbackError="Could not load column values"
          />
        ))}
      </ColumnFilterToolbar>
      {state.query && filtered && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="movement-log-filtered"
        >
          <span>
            {`${formatCount(filtered.total)} of ${formatCount(filtered.unfilteredTotal)} movements match.`}
            {filtered.total > filtered.rows.length ? ` Showing the latest ${formatCount(filtered.rows.length)}.` : ""}
            {" The cards keep every movement of the period."}
          </span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            Clear column filters
          </Button>
        </div>
      )}
    </div>
  );
}
