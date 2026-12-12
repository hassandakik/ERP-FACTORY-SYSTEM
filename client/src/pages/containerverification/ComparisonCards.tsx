/**
 * The detailed breakdown of a container verification: the alias-conflict
 * warning that qualifies the whole comparison, and the four cards that split
 * it into the four things a buyer acts on — too much sent, too little sent,
 * something sent that was never ordered, and a price that moved.
 *
 * All four cards are the same object with different columns, so the card
 * shell is shared and each card contributes only its own rows and totals.
 * They read nothing but the rows handed to them.
 *
 * Extracted from ContainerVerification.tsx during the god-file split.
 */
import type { ReactNode } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, DollarSign } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";

import type { AliasConflict, ComparisonItem } from "./types";

const OVER = "text-destructive-soft-foreground";
const UNDER = "text-warning-soft-foreground";
const EXTRA = "text-warning-soft-foreground";

/** Red when the difference costs money, green when it saves it. */
function signedTone(value: number) {
  return value > 0 ? OVER : "text-success-soft-foreground";
}

function signed(value: number, digits: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function sum(items: ComparisonItem[], pick: (item: ComparisonItem) => number) {
  return items.reduce((total, item) => total + pick(item), 0);
}

const itemColumn = (count: number): Column => ({
  id: "item",
  header: "Item",
  cell: (item) => (
    <>
      <div className="text-xs font-medium">{item.itemName}</div>
      <div className="text-xs text-muted-foreground font-mono">{item.barcode}</div>
    </>
  ),
  footer: `Total (${count} items)`,
  footerClassName: "text-xs font-bold",
});

type Column = DataTableColumn<ComparisonItem>;

function figure(
  id: string,
  header: string,
  cell: (item: ComparisonItem) => ReactNode,
  footer: ReactNode,
  tone?: (item: ComparisonItem) => string | undefined,
  footerTone?: string
): Column {
  return {
    id,
    header,
    align: "end",
    className: (item) => cn("font-mono text-xs", tone?.(item)),
    cell,
    footer,
    footerClassName: cn("font-mono text-xs font-bold", footerTone),
  };
}

function BreakdownCard({
  icon,
  title,
  items,
  columns,
}: {
  icon: ReactNode;
  title: string;
  items: ComparisonItem[];
  columns: Column[];
}) {
  const count = items.length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2">
          {icon}
          <CardTitle className="text-sm">
            {title} ({count})
          </CardTitle>
        </div>
        <Badge variant="secondary">{count}</Badge>
      </CardHeader>
      <CardContent>
        {count === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">None</p>
        ) : (
          <DataTable maxHeight="400px" columns={columns} rows={items} rowKey={(item) => item.barcode} />
        )}
      </CardContent>
    </Card>
  );
}

export function AliasConflictAlert({ conflicts }: { conflicts: AliasConflict[] }) {
  if (conflicts.length === 0) return null;

  return (
    <div
      className="mb-4 rounded-md border border-warning-soft-border bg-warning-soft p-3"
      data-testid="alert-alias-conflicts"
    >
      <div className="flex items-center gap-2 mb-2">
        <AlertTriangle className="h-4 w-4 text-warning-soft-foreground shrink-0" />
        <span className="text-sm font-medium text-warning-soft-foreground">
          {conflicts.length} barcode alias conflict{conflicts.length > 1 ? "s" : ""} detected — comparison below skipped
          these and may be incomplete
        </span>
      </div>
      <p className="text-xs text-muted-foreground mb-2">
        A barcode is registered as an alias for one item, but that exact barcode is also the item's own primary code for
        a different stock item. This can cause proforma and loaded quantities to be matched to the wrong item. Fix the
        alias in Stock Item Aliases before trusting this report.
      </p>
      <ul className="text-xs font-mono space-y-1">
        {conflicts.map((c, i) => (
          <li key={i}>
            "{c.aliasCode}" is aliased to {c.aliasedToName} ({c.aliasedToCode}), but is also the primary code of{" "}
            {c.ownerName} ({c.ownerCode})
          </li>
        ))}
      </ul>
    </div>
  );
}

function OverloadedCard({ items }: { items: ComparisonItem[] }) {
  return (
    <BreakdownCard
      icon={<ArrowUpRight className="h-4 w-4 text-destructive-soft-foreground" />}
      title="Overloaded"
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "expected",
          "Expected",
          (c) => c.expectedQty,
          sum(items, (c) => c.expectedQty)
        ),
        figure(
          "loaded",
          "Loaded",
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => OVER,
          OVER
        ),
        figure(
          "excess",
          "Excess",
          (c) => `+${c.loadedQty - c.expectedQty}`,
          `+${sum(items, (c) => c.loadedQty - c.expectedQty)}`,
          () => OVER,
          OVER
        ),
      ]}
    />
  );
}

function LessLoadedCard({ items }: { items: ComparisonItem[] }) {
  return (
    <BreakdownCard
      icon={<ArrowDownRight className="h-4 w-4 text-warning-soft-foreground" />}
      title="Less Loaded / Missing"
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "expected",
          "Expected",
          (c) => c.expectedQty,
          sum(items, (c) => c.expectedQty)
        ),
        figure(
          "loaded",
          "Loaded",
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => UNDER,
          UNDER
        ),
        figure(
          "short",
          "Short",
          (c) => `-${c.expectedQty - c.loadedQty}`,
          `-${sum(items, (c) => c.expectedQty - c.loadedQty)}`,
          () => UNDER,
          UNDER
        ),
      ]}
    />
  );
}

function NotRequestedCard({ items }: { items: ComparisonItem[] }) {
  return (
    <BreakdownCard
      icon={<AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />}
      title="Not Requested"
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "loaded",
          "Loaded Qty",
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => EXTRA,
          EXTRA
        ),
        figure(
          "weight",
          "Total Weight",
          (c) => c.loadedWeightTotal.toFixed(3),
          sum(items, (c) => c.loadedWeightTotal).toFixed(3)
        ),
        figure(
          "value",
          "Total Value",
          (c) => c.loadedTotalValue.toFixed(2),
          sum(items, (c) => c.loadedTotalValue).toFixed(2)
        ),
      ]}
    />
  );
}

function PriceDiffCard({ items }: { items: ComparisonItem[] }) {
  const totalDiff = sum(items, (c) => c.totalPriceDiff);

  return (
    <BreakdownCard
      icon={<DollarSign className="h-4 w-4 text-blue-500" />}
      title="Price Differences"
      items={items}
      columns={[
        itemColumn(items.length),
        figure("proforma", "Proforma", (c) => c.expectedPricePerBale.toFixed(2), null),
        figure("loaded", "Loaded", (c) => c.loadedPricePerBale.toFixed(2), null),
        figure(
          "diffPerBale",
          "Diff/Bale",
          (c) => signed(c.priceDiffPerBale, 2),
          null,
          (c) => signedTone(c.priceDiffPerBale)
        ),
        figure(
          "totalDiff",
          "Total Diff",
          (c) => signed(c.totalPriceDiff, 2),
          signed(totalDiff, 2),
          (c) => signedTone(c.totalPriceDiff),
          signedTone(totalDiff)
        ),
      ]}
    />
  );
}

export function ComparisonCards({
  overloaded,
  lessLoaded,
  notRequested,
  priceDiffs,
}: {
  overloaded: ComparisonItem[];
  lessLoaded: ComparisonItem[];
  notRequested: ComparisonItem[];
  priceDiffs: ComparisonItem[];
}) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <OverloadedCard items={overloaded} />
      <LessLoadedCard items={lessLoaded} />
      <NotRequestedCard items={notRequested} />
      <PriceDiffCard items={priceDiffs} />
    </div>
  );
}
