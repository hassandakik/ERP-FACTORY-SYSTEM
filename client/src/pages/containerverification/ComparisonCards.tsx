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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerverificationCatalog, containerverificationText } from "@/i18n/catalog/containerverification";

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
  header: containerverificationText("containerverification.item"),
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
  const { t } = useModuleTranslation(containerverificationCatalog);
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
          <p className="text-sm text-muted-foreground text-center py-4">{t("containerverification.none")}</p>
        ) : (
          <DataTable maxHeight="400px" columns={columns} rows={items} rowKey={(item) => item.barcode} />
        )}
      </CardContent>
    </Card>
  );
}

export function AliasConflictAlert({ conflicts }: { conflicts: AliasConflict[] }) {
  const { t, tNode } = useModuleTranslation(containerverificationCatalog);
  if (conflicts.length === 0) return null;

  return (
    <div
      className="mb-4 rounded-md border border-warning-soft-border bg-warning-soft p-3"
      data-testid="alert-alias-conflicts"
    >
      <div className="flex items-center gap-2 mb-2">
        <AlertTriangle className="h-4 w-4 text-warning-soft-foreground shrink-0" />
        <span className="text-sm font-medium text-warning-soft-foreground">
          {t("containerverification.aliasConflicts", { count: conflicts.length })}
        </span>
      </div>
      <p className="text-xs text-muted-foreground mb-2">{t("containerverification.barcodeRegistered")}</p>
      <ul className="text-xs font-mono space-y-1">
        {conflicts.map((c, i) => (
          <li key={i}>
            {tNode("containerverification.aliasedButAlso", {
              aliasCode: c.aliasCode,
              aliasedToName: c.aliasedToName,
              aliasedToCode: c.aliasedToCode,
              ownerName: c.ownerName,
              ownerCode: c.ownerCode,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OverloadedCard({ items }: { items: ComparisonItem[] }) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <BreakdownCard
      icon={<ArrowUpRight className="h-4 w-4 text-destructive-soft-foreground" />}
      title={t("containerverification.overloaded")}
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "expected",
          t("containerverification.expected"),
          (c) => c.expectedQty,
          sum(items, (c) => c.expectedQty)
        ),
        figure(
          "loaded",
          t("containerverification.loaded"),
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => OVER,
          OVER
        ),
        figure(
          "excess",
          t("containerverification.excess"),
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
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <BreakdownCard
      icon={<ArrowDownRight className="h-4 w-4 text-warning-soft-foreground" />}
      title={t("containerverification.lessLoadedMissing")}
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "expected",
          t("containerverification.expected"),
          (c) => c.expectedQty,
          sum(items, (c) => c.expectedQty)
        ),
        figure(
          "loaded",
          t("containerverification.loaded"),
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => UNDER,
          UNDER
        ),
        figure(
          "short",
          t("containerverification.short"),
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
  const { t } = useModuleTranslation(containerverificationCatalog);
  return (
    <BreakdownCard
      icon={<AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />}
      title={t("containerverification.notRequested")}
      items={items}
      columns={[
        itemColumn(items.length),
        figure(
          "loaded",
          t("containerverification.loadedQty"),
          (c) => c.loadedQty,
          sum(items, (c) => c.loadedQty),
          () => EXTRA,
          EXTRA
        ),
        figure(
          "weight",
          t("containerverification.totalWeight"),
          (c) => c.loadedWeightTotal.toFixed(3),
          sum(items, (c) => c.loadedWeightTotal).toFixed(3)
        ),
        figure(
          "value",
          t("containerverification.totalValue"),
          (c) => c.loadedTotalValue.toFixed(2),
          sum(items, (c) => c.loadedTotalValue).toFixed(2)
        ),
      ]}
    />
  );
}

function PriceDiffCard({ items }: { items: ComparisonItem[] }) {
  const { t } = useModuleTranslation(containerverificationCatalog);
  const totalDiff = sum(items, (c) => c.totalPriceDiff);

  return (
    <BreakdownCard
      icon={<DollarSign className="h-4 w-4 text-brand-soft-foreground" />}
      title={t("containerverification.priceDifferences")}
      items={items}
      columns={[
        itemColumn(items.length),
        figure("proforma", t("containerverification.proforma"), (c) => c.expectedPricePerBale.toFixed(2), null),
        figure("loaded", t("containerverification.loaded"), (c) => c.loadedPricePerBale.toFixed(2), null),
        figure(
          "diffPerBale",
          "Diff/Bale",
          (c) => signed(c.priceDiffPerBale, 2),
          null,
          (c) => signedTone(c.priceDiffPerBale)
        ),
        figure(
          "totalDiff",
          t("containerverification.totalDiff"),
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
