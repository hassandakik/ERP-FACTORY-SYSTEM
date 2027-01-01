// The desktop raw stock table: one row per category, and the sources of each open category under it.
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatMoney, formatNumber } from "@/lib/format";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { sumRows } from "@/lib/sumRows";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";
import type { RawStockRow } from "./RawStockTableHeader";
import { RawStockDesktopCategoryName } from "./RawStockDesktopCategoryName";
import { RawStockDesktopRowActions } from "./RawStockDesktopRowActions";
import { RawStockSourceCell } from "./RawStockSourceCell";
import { RawStockTotals } from "./RawStockTotals";

interface RawStockDesktopTableProps {
  categories: string[];
  groupedStock: Record<string, RawStockRow[]>;
  expandedCategories: Record<string, boolean>;
  toggleCategory: (cat: string) => void;
  /** The listed sources; the totals cover them whether or not their category is open. */
  shownStock: RawStockRow[];
  emptyText: string;
  openHistory: (row: RawStockRow) => void;
  recordChanges: ExistingRecordChangeAccess;
  onAdjust: (row: RawStockRow) => void;
  onDeduct: (row: RawStockRow) => void;
  onAddToBatch: (row: RawStockRow) => void;
}

type RawStockRowActions = Pick<
  RawStockDesktopTableProps,
  "openHistory" | "recordChanges" | "onAdjust" | "onDeduct" | "onAddToBatch"
>;
type CategoryLine = { kind: "category"; cat: string; rows: RawStockRow[] };
type SourceLine = { kind: "source"; key: string; row: RawStockRow };
type Line = CategoryLine | SourceLine;

const kilos = (value: (row: RawStockRow) => string | undefined) => (line: Line) =>
  formatNumber(line.kind === "category" ? sumRows(line.rows, value) : parseFloat(value(line.row) || "0"));

const kiloClass = (line: Line) =>
  cn("font-mono py-3 text-muted-foreground", line.kind === "category" ? "text-sm" : "text-xs");

const KILOS = { align: "end", headerClassName: "py-3", className: kiloClass } as const;

function useRawStockColumns(
  expandedCategories: Record<string, boolean>,
  { openHistory, recordChanges, onAdjust, onDeduct, onAddToBatch }: RawStockRowActions
): DataTableColumn<Line>[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      id: "source",
      header: t("factory-raw.sourceSupplier"),
      headerClassName: "sm:w-[300px] py-3",
      className: (line) => (line.kind === "category" ? "font-semibold py-3" : "ps-12 py-3"),
      cell: (line) =>
        line.kind === "category" ? (
          <RawStockDesktopCategoryName
            cat={line.cat}
            isExpanded={expandedCategories[line.cat]}
            sourceCount={line.rows.length}
          />
        ) : (
          <RawStockSourceCell openHistory={openHistory} row={line.row} />
        ),
    },
    { id: "received", header: t("factory-raw.totalReceived"), ...KILOS, cell: kilos((row) => row.receivedKg) },
    { id: "used", header: t("factory-raw.totalUsed"), ...KILOS, cell: kilos((row) => row.usedKg) },
    {
      id: "free",
      header: t("factory-raw.availableFree"),
      align: "end",
      headerClassName: "py-3",
      className: (line) =>
        cn("font-mono text-sm py-3 text-foreground", line.kind === "category" ? "font-semibold" : "font-medium"),
      cell: kilos((row) => row.freeKg),
    },
    {
      id: "value",
      header: t("factory-raw.value"),
      align: "end",
      headerClassName: "py-3",
      className: kiloClass,
      cell: (line) =>
        line.kind === "category" ? (
          formatMoney(
            sumRows(line.rows, (row) => row.valueRemainingUsd),
            { currency: "USD" }
          )
        ) : (
          <SourceValue row={line.row} />
        ),
    },
    {
      id: "actions",
      header: "",
      label: t("factory-raw.actions"),
      align: "end",
      headerClassName: "w-[120px] py-3",
      className: "py-3 pe-4",
      cell: (line) =>
        line.kind === "source" && (
          <RawStockDesktopRowActions {...{ recordChanges, onAdjust, onDeduct, onAddToBatch }} row={line.row} />
        ),
    },
  ];
}

export function RawStockDesktopTable({
  categories,
  groupedStock,
  expandedCategories,
  toggleCategory,
  shownStock,
  emptyText,
  ...actions
}: RawStockDesktopTableProps) {
  const lines = categories.flatMap((cat): Line[] => {
    const rows = groupedStock[cat];
    const sources = rows.map((row, index): Line => ({ kind: "source", key: `${cat}-${index}`, row }));
    return [{ kind: "category", cat, rows }, ...(expandedCategories[cat] ? sources : [])];
  });
  return (
    <DataTable
      columns={useRawStockColumns(expandedCategories, actions)}
      rows={lines}
      rowKey={(line) => (line.kind === "category" ? `cat-${line.cat}` : line.key)}
      rowProps={(line) =>
        line.kind === "category"
          ? {
              className: "group/cat cursor-pointer select-none bg-primary/5 transition-colors hover:bg-primary/10",
              onClick: () => toggleCategory(line.cat),
            }
          : {
              className: "group even:bg-muted/15 transition-colors hover:bg-primary/5",
              "data-testid": `row-raw-stock-${line.row.supplierId}`,
            }
      }
      emptyMessage={emptyText}
      footerRows={<RawStockTotals rows={shownStock} />}
      mobileLayout="scroll"
      stickyFirstColumn
      className={BLUE_HEAD_CLASS}
    />
  );
}

function SourceValue({ row }: { row: RawStockRow }) {
  const displayAmount = useDisplayUsdFormatter();
  return (
    <div className="flex flex-col items-end">
      <span>{displayAmount(row.valueRemainingUsd, 0, 2)}</span>
      <span className="text-[11px] opacity-60">
        {/* Rate is the received-weighted purchase cost/kg — it must only
            move when new stock is received (offload/ADD adjustment),
            never when existing stock is drawn down by a mix batch. Do
            NOT derive it from valueRemainingUsd/freeKg — that ratio
            shifts with usage and drifted from the true rate. */}
        {displayAmount(row.costPerKgUsd || "0", 6)}
        /kg
      </span>
    </div>
  );
}
