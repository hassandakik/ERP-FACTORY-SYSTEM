// Columns of the bales history table (./BalesHistoryTable.tsx).
import { formatDateTime } from "@/lib/format";
import { Checkbox } from "@/components/ui/checkbox";
import { formatLabelNum } from "@/lib/labelHtml";
import { baleCheckboxProps } from "./balesHistoryA11y";
import { factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { type BalesHistoryTableProps } from "./BalesHistoryTable";
import { type BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import {
  type BaleGroup,
  SelectAllBales,
  GroupCheckbox,
  GroupToggle,
  GroupStatuses,
  BaleName,
  BaleWeight,
  BaleStatus,
  BaleActions,
} from "./BalesHistoryCells";

type HistoryColumn = DataTableColumn<BalesHistoryRow>;

/** A product's summary row, or one bale of an opened product. */
export type BalesHistoryRow = { kind: "group"; group: BaleGroup } | { kind: "bale"; row: BaleRow };

function productColumns(props: BalesHistoryTableProps, t: typeof factoryStockText): HistoryColumn[] {
  const { filtered, selectedIds, setSelectedIds, toggleSelect, toggleSelectAll } = props;
  return [
    {
      id: "select",
      header: <SelectAllBales filtered={filtered} selectedIds={selectedIds} toggleSelectAll={toggleSelectAll} />,
      width: "2.5rem",
      phone: "actions",
      className: (row) => (row.kind === "bale" ? "ps-6" : undefined),
      cell: (row) =>
        row.kind === "group" ? (
          <GroupCheckbox group={row.group} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
        ) : (
          <Checkbox
            checked={selectedIds.has(row.row.bale.id)}
            onCheckedChange={() => toggleSelect(row.row.bale.id)}
            {...baleCheckboxProps(row.row.bale.id)}
          />
        ),
    },
    {
      id: "ref",
      header: t("factory-stock.ref"),
      phone: "subtitle",
      className: (row) => (row.kind === "bale" ? "font-mono text-xs ps-6" : "text-xs text-muted-foreground font-mono"),
      cell: (row) =>
        row.kind === "group" ? (
          <Badge variant="outline" className="text-xs font-mono">
            <FactoryStockMessage k="factory-stock.bales3" params={{ count: row.group.rows.length }} />
          </Badge>
        ) : (
          row.row.bale.referenceNumber || row.row.bale.baleCode || "-"
        ),
    },
    {
      id: "product",
      header: t("factory-stock.product"),
      phone: "title",
      className: (row) => (row.kind === "bale" ? "ps-8" : undefined),
      cell: (row) =>
        row.kind === "group" ? <GroupToggle group={row.group} {...props} /> : <BaleName row={row.row} {...props} />,
    },
    {
      id: "article",
      header: t("factory-stock.article"),
      className: "text-xs text-muted-foreground",
      cell: (row) =>
        row.kind === "group" ? row.group.articleCode : row.row.product?.articleCode || row.row.bale.category || "-",
    },
  ];
}

function quantityColumns(props: BalesHistoryTableProps, t: typeof factoryStockText): HistoryColumn[] {
  return [
    {
      id: "qty",
      header: t("factory-stock.qty"),
      numeric: true,
      className: (row) => (row.kind === "group" ? "font-semibold" : undefined),
      cell: (row) => (row.kind === "group" ? row.group.totalQty : row.row.bale.quantity),
    },
    {
      id: "weight",
      header: t("factory-stock.weightKg"),
      numeric: true,
      className: (row) => (row.kind === "group" ? "font-mono font-semibold" : "font-mono"),
      cell: (row) =>
        row.kind === "group" ? formatLabelNum(row.group.totalWeightKg) : <BaleWeight bale={row.row.bale} {...props} />,
    },
  ];
}

function recordColumns(props: BalesHistoryTableProps, t: typeof factoryStockText): HistoryColumn[] {
  return [
    {
      id: "status",
      header: t("factory-stock.status"),
      cell: (row) =>
        row.kind === "group" ? <GroupStatuses group={row.group} /> : <BaleStatus bale={row.row.bale} {...props} />,
    },
    {
      id: "lastPrinted",
      header: t("factory-stock.lastPrinted"),
      className: "text-xs text-muted-foreground",
      cellProps: (row) => (row.kind === "bale" ? { "data-testid": `text-last-printed-${row.row.bale.id}` } : {}),
      cell: (row) =>
        row.kind === "bale" &&
        (row.row.lastPrintedAt ? formatDateTime(row.row.lastPrintedAt) : t("factory-stock.never")),
    },
    {
      id: "actions",
      header: t("factory-stock.actions"),
      align: "end",
      phone: "actions",
      cell: (row) => row.kind === "bale" && <BaleActions row={row.row} {...props} />,
    },
  ];
}

export function balesHistoryColumns(props: BalesHistoryTableProps, t: typeof factoryStockText): HistoryColumn[] {
  return [...productColumns(props, t), ...quantityColumns(props, t), ...recordColumns(props, t)];
}
