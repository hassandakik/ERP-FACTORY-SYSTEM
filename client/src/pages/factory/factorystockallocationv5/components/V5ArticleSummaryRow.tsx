// One article's summary row in the V5 allocation table. Memoized: expanding or
// collapsing another article previously re-rendered every row in the table.
import { memo } from "react";
import { AlertTriangle, ChevronDown, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { labelled } from "../../shared/factoryA11yProps";
import type { V5Row } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export const V5ArticleSummaryRow = memo(function V5ArticleSummaryRow({
  row,
  idx,
  isExpanded,
  hasDetails,
  nameFor,
  onToggle,
}: {
  row: V5Row;
  idx: number;
  isExpanded: boolean;
  hasDetails: boolean;
  nameFor: (articleCode: string | null | undefined, originalName: string) => string;
  onToggle: (articleCode: string) => void;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const isShortage = row.freeToPromise < 0;
  return (
    <tr
      className={cn(
        "border-b transition-colors",
        idx % 2 === 0 ? "bg-card" : "bg-muted/25",
        isShortage && "bg-rose-500/[0.06]"
      )}
      style={isShortage ? { boxShadow: "inset 3px 0 0 hsl(var(--destructive))" } : undefined}
      data-testid={`row-v5-${row.articleCode}`}
    >
      <td className="sticky start-0 z-10 border-e bg-inherit px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center">
            {isShortage && <AlertTriangle className="h-4 w-4 text-destructive-soft-foreground" />}
          </span>
          <span
            className="block truncate text-xs font-semibold sm:text-sm"
            title={nameFor(row.articleCode, row.productName)}
          >
            {nameFor(row.articleCode, row.productName)}
          </span>
        </div>
      </td>
      <td className="border-e px-3 py-2.5 font-mono text-xs text-muted-foreground">{row.articleCode}</td>

      <V5QuantityCells row={row} />
      <V5FreeToPromiseCell freeToPromise={row.freeToPromise} />

      <td className="px-2 py-2.5 text-center">
        {hasDetails ? (
          <Button
            size="icon"
            variant="ghost"
            onClick={() => onToggle(row.articleCode)}
            {...labelled(t("factory-sales.viewDetails"), `button-v5-expand-${row.articleCode}`)}
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <MoreHorizontal className="h-4 w-4" />}
          </Button>
        ) : (
          <span className="text-muted-foreground/30 text-xs">—</span>
        )}
      </td>
    </tr>
  );
});

/** Stock available, expected to load and loaded. */
function V5QuantityCells({ row }: { row: V5Row }) {
  return (
    <>
      <td className="border-e px-2 py-2.5 text-center font-mono text-xs tabular-nums">
        {row.stockAvailable > 0 ? (
          <span className="text-success-soft-foreground font-medium">{row.stockAvailable}</span>
        ) : (
          <span className="text-muted-foreground/40">0</span>
        )}
      </td>

      <td
        className={cn(
          "border-e px-2 py-2.5 text-center font-mono text-xs tabular-nums",
          row.expectedToLoad > 0 ? "text-warning-soft-foreground" : "text-muted-foreground/40"
        )}
      >
        {row.expectedToLoad > 0 ? row.expectedToLoad : "0"}
      </td>

      <td
        className={cn(
          "border-e px-2 py-2.5 text-center font-mono text-xs tabular-nums",
          row.totalLoaded > 0 ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground/40"
        )}
      >
        {row.totalLoaded > 0 ? row.totalLoaded : <span className="text-muted-foreground/40">—</span>}
      </td>
    </>
  );
}

function V5FreeToPromiseCell({ freeToPromise }: { freeToPromise: number }) {
  const { tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <td className="border-e px-2 py-2.5 text-center">
      <div className="flex flex-col items-center gap-0.5">
        <span
          className={cn(
            "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold font-mono tabular-nums ring-1",
            freeToPromise < 0
              ? "bg-destructive/10 text-destructive ring-destructive/30"
              : freeToPromise === 0
                ? "bg-muted text-muted-foreground ring-border"
                : "bg-success-soft text-success-soft-foreground ring-green-500/30"
          )}
        >
          {freeToPromise > 0 ? `+${freeToPromise}` : freeToPromise}
        </span>
        {freeToPromise < 0 && (
          <span className="text-[11px] text-destructive/70 font-normal">
            {tNode("factory-sales.needMore", { abs: Math.abs(freeToPromise) })}
          </span>
        )}
      </div>
    </td>
  );
}
