import type { ReactNode } from "react";
import type {
  SackProfitGroup,
  SackProfitItem,
  SackProfitMetrics,
  SackProfitRow,
} from "@shared/retailSackProfitability";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function reportNumber(value: string | number) {
  const [whole, fraction] = String(value).split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (fraction ? "." + fraction : "")
  );
}
const dollars = (value: string) =>
  value.startsWith("-")
    ? "-$" + reportNumber(value.slice(1))
    : "$" + reportNumber(value);
const pct = (value: string | null) =>
  value === null ? "—" : reportNumber(value) + "%";
const profitColour = (value: string) =>
  Number(value) > 0
    ? "text-emerald-700 dark:text-emerald-400"
    : Number(value) < 0
      ? "text-red-700 dark:text-red-400"
      : undefined;

export function ProfitSummary({ totals }: { totals: SackProfitMetrics }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {[
        ["Original cost", dollars(totals.originalCost)],
        ["Net sales", dollars(totals.salesRevenue)],
        ["Cost of goods sold", dollars(totals.costOfGoodsSold)],
        ["Realized gross profit", dollars(totals.grossProfit)],
        ["Gross margin", pct(totals.grossMarginPct)],
        ["Sell-through", pct(totals.sellThroughPct)],
      ].map(([title, value]) => (
        <div key={title} className="rounded-lg border bg-card px-3 py-3">
          <div className="text-xs text-muted-foreground">{title}</div>
          <div
            className={cn(
              "mt-1 break-words text-lg font-semibold tabular-nums",
              title === "Realized gross profit" &&
                profitColour(totals.grossProfit),
            )}
          >
            {value}
          </div>
        </div>
      ))}
    </div>
  );
}
const measures: [string, keyof SackProfitMetrics][] = [
  ["Original cost", "originalCost"],
  ["Net sales", "salesRevenue"],
  ["COGS", "costOfGoodsSold"],
  ["Gross profit", "grossProfit"],
  ["Margin", "grossMarginPct"],
  ["Sell-through", "sellThroughPct"],
  ["Imported", "originalQuantity"],
  ["Sold", "soldQuantity"],
  ["Remaining", "remainingQuantity"],
  ["Remaining cost", "remainingCost"],
  ["In transit", "inTransitQuantity"],
  ["Lost", "lostQuantity"],
  ["Loss cost", "lossCost"],
];

function measuresFor(row: SackProfitMetrics) {
  return measures.map(([, key]) => (
    <td
      key={key}
      className={cn(
        "whitespace-nowrap p-2 text-right tabular-nums",
        key === "grossProfit" && profitColour(row.grossProfit),
      )}
    >
      {key === "sellThroughPct" || key === "grossMarginPct"
        ? pct(row[key])
        : reportNumber(row[key] as string | number)}
    </td>
  ));
}

type DataRow = { key: string; label: ReactNode; metrics: SackProfitMetrics };
function ProfitTable({
  title,
  column,
  rows,
  totals,
}: {
  title: string;
  column: string;
  rows: DataRow[];
  totals: SackProfitMetrics;
}) {
  return (
    <div className="max-h-[62vh] overflow-auto rounded-lg border">
      <table
        aria-label={title}
        className="w-full border-separate border-spacing-0 text-left text-sm"
      >
        <thead className="sticky top-0 z-10 bg-muted">
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-48 bg-muted p-2"
            >
              {column}
            </th>
            {measures.map(([label]) => (
              <th
                scope="col"
                className="whitespace-nowrap p-2 text-right"
                key={label}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="[&>td]:border-t [&>th]:border-t">
              <th scope="row" className="sticky left-0 bg-card p-2 font-medium">
                {row.label}
              </th>
              {measuresFor(row.metrics)}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-muted font-semibold">
          <tr>
            <th
              scope="row"
              className="sticky left-0 whitespace-nowrap border-t bg-muted p-2"
            >
              Filtered total
            </th>
            {measuresFor(totals)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function SackComparison({
  rows,
  totals,
  onOpen,
  selected,
  onSelect,
}: {
  rows: SackProfitRow[];
  totals: SackProfitMetrics;
  selected: number[];
  onSelect: (id: number) => void;
  onOpen: (id: number) => void;
}) {
  return (
    <ProfitTable
      title="Profit by sack"
      column="Sack"
      totals={totals}
      rows={rows.map((row) => ({
        key: String(row.sackId),
        metrics: row,
        label: (
          <div className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={selected.includes(row.sackId)}
              onChange={() => onSelect(row.sackId)}
              aria-label={"Select " + row.sackReference + " for comparison"}
              className="mt-1.5"
            />
            <div>
              <button
                type="button"
                className="text-left font-semibold text-primary underline underline-offset-2"
                onClick={() => onOpen(row.sackId)}
              >
                {row.sackReference}
              </button>
              <div className="text-xs font-normal text-muted-foreground">
                {row.supplierName} · {row.baleType || "Unspecified"} ·{" "}
                {row.importDate} · {row.status}
              </div>
            </div>
          </div>
        ),
      }))}
    />
  );
}

export function GroupComparison({
  group,
  rows,
  totals,
  onOpen,
}: {
  group: "Supplier" | "Bale type";
  rows: SackProfitGroup[];
  totals: SackProfitMetrics;
  onOpen: (key: string) => void;
}) {
  return (
    <ProfitTable
      title={"Profit by " + group.toLowerCase()}
      column={group}
      totals={totals}
      rows={rows.map((row) => ({
        key: row.key,
        metrics: row,
        label: (
          <button
            type="button"
            className="text-left text-primary underline underline-offset-2"
            onClick={() => onOpen(row.key)}
          >
            {row.label}
          </button>
        ),
      }))}
    />
  );
}

export function ItemProfit({
  items,
  totals,
}: {
  items: SackProfitItem[];
  totals: SackProfitMetrics;
}) {
  return (
    <ProfitTable
      title="Profit by item and location"
      column="Item / location"
      totals={totals}
      rows={items.map((item) => ({
        key: [item.sackId, item.rowNumber, item.locationId].join("-"),
        metrics: item,
        label: (
          <div>
            <span>{item.name}</span>
            <span className="block text-xs font-normal text-muted-foreground">
              {[
                item.locationName,
                item.sku,
                item.barcode,
                item.category,
                "Intake price $" + reportNumber(item.sellingPrice),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        ),
      }))}
    />
  );
}

export function ReportPagination({
  offset,
  next,
  count,
  total,
  onPage,
}: {
  offset: number;
  next: number | null;
  count: number;
  total: number;
  onPage: (offset: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
      <span className="text-muted-foreground">
        {offset + 1}–{offset + count} of {reportNumber(total)}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={!offset}
        onClick={() => onPage(Math.max(0, offset - 40))}
      >
        Previous
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={next === null}
        onClick={() => next !== null && onPage(next)}
      >
        Next
      </Button>
    </div>
  );
}
