import type { Dispatch, SetStateAction } from "react";
import type { SheetsAndSacksItem } from "@/pages/factory/factorysheetsandsacks/types";
// Extracted from ./FactorySheetsAndSacks.tsx to keep that module under the source-size cap.
import { SheetStockActions } from "./sheetStockActions";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Layers } from "lucide-react";
import { fmtInt } from "./utils";
import { useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { formatUsd } from "@/lib/moneyDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

export function FactorySheetsAndSacksCardSection({
  allVisibleSelected,
  canEdit,
  colTotals,
  columnVisible,
  filtered,
  itemsQuery,
  items,
  selectedIds,
  setDeductItem,
  setDeleteItem,
  setEditItem,
  setRestockItem,
  setSelectedIds,
  setShowAddDialog,
  someVisibleSelected,
  toggleVisibleSelection,
  typeBadge,
}: Pick<
  ReturnType<typeof useFactorySheetsAndSacksState>,
  | "allVisibleSelected"
  | "canEdit"
  | "colTotals"
  | "columnVisible"
  | "filtered"
  | "itemsQuery"
  | "items"
  | "selectedIds"
  | "setDeductItem"
  | "setDeleteItem"
  | "setEditItem"
  | "setRestockItem"
  | "setSelectedIds"
  | "setShowAddDialog"
  | "someVisibleSelected"
  | "toggleVisibleSelection"
  | "typeBadge"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const renderItemsError = () =>
    itemsQuery.isError && (
      <ErrorState
        title={t("factory-stock.couldNotLoadSheets2")}
        description={items.length > 0 ? t("factory-stock.showingTheLastLoaded3") : itemsQuery.error?.message}
        actionLabel={t("factory-stock.retry")}
        onAction={() => void itemsQuery.refetch()}
        actionPending={itemsQuery.isFetching}
      />
    );
  const renderItems = () =>
    itemsQuery.isSuccess && (
      <EmptyState
        icon={Layers}
        title={items.length === 0 ? t("factory-stock.noItemsYetAdd") : t("factory-stock.noItemsMatchYour")}
        actionLabel={items.length === 0 && canEdit ? t("factory-stock.addItem") : undefined}
        onAction={() => setShowAddDialog(true)}
      />
    );
  return (
    <Card className="rounded-none border-0 bg-transparent shadow-none">
      <CardContent className="p-0">
        {renderItemsError()}
        {itemsQuery.isLoading ? (
          <LoadingState title={t("factory-stock.loadingSheetsAndSacks")} />
        ) : filtered.length === 0 ? (
          renderItems()
        ) : (
          <DataTable
            data-testid="factory-sheets-sacks-table"
            wrapperClassName="rounded-none border-0"
            className="text-sm"
            columns={(
              [
                {
                  id: "select",
                  header: (
                    <Checkbox
                      aria-label={t("factory-stock.selectAllVisibleStock")}
                      checked={renderSelectionState(allVisibleSelected, someVisibleSelected)}
                      onCheckedChange={(checked) => toggleVisibleSelection(checked === true)}
                    />
                  ),
                  phone: "actions",
                  headerClassName: "w-9 px-3",
                  className: "px-3",
                  cell: (item) => (
                    <SelectSection
                      item={item}
                      selected={selectedIds.includes(item.id)}
                      setSelectedIds={setSelectedIds}
                    />
                  ),
                },
                ...itemColumns(t, typeBadge, filtered.length),
                ...figureColumns(t, colTotals),
                canEdit && {
                  id: "actions",
                  header: t("factory-stock.actions"),
                  align: "end",
                  phone: "actions",
                  cell: (item) => (
                    <SheetStockActions
                      item={item}
                      setRestockItem={setRestockItem}
                      setDeductItem={setDeductItem}
                      setEditItem={setEditItem}
                      setDeleteItem={setDeleteItem}
                    />
                  ),
                },
              ] satisfies (ItemColumn | false)[]
            ).filter((column) => !column || shownColumn(column.id, columnVisible))}
            rows={filtered}
            rowKey={(item) => item.id}
            rowProps={(item) => ({
              "data-state": selectedIds.includes(item.id) ? "selected" : undefined,
              className: "border-border/70 transition-colors hover:bg-brand-soft/70",
              style: item.rowColor ? { backgroundColor: `${item.rowColor}18` } : undefined,
            })}
            footerProps={{ className: "border-t-2 border-brand-soft-border bg-brand-soft/70 font-semibold" }}
          />
        )}
      </CardContent>
    </Card>
  );
}

function renderSelectionState(allVisibleSelected: boolean, someVisibleSelected: boolean) {
  return allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false;
}

type SheetsState = Parameters<typeof FactorySheetsAndSacksCardSection>[0];
type ItemColumn = DataTableColumn<SheetsAndSacksItem>;

/** Columns people can switch off; the others always show. */
const OPTIONAL_COLUMNS = ["type", "size", "packs", "perPack", "pieces", "price", "value", "notes"] as const;

function shownColumn(id: string, columnVisible: SheetsState["columnVisible"]): boolean {
  const optional = OPTIONAL_COLUMNS.find((column) => column === id);
  return !optional || columnVisible(optional);
}

function itemColumns(t: typeof factoryStockText, typeBadge: SheetsState["typeBadge"], count: number): ItemColumn[] {
  return [
    {
      id: "color",
      header: "",
      label: t("factory-stock.rowColor"),
      phone: "hidden",
      headerClassName: "w-7 px-1",
      className: "px-1",
      cell: (item) => (
        <span
          className="inline-block h-3 w-3 rounded-full border border-black/10 shadow-sm dark:border-white/20"
          style={{ backgroundColor: item.rowColor || "transparent" }}
        />
      ),
    },
    {
      id: "name",
      header: t("factory-stock.name"),
      phone: "title",
      headerClassName: "min-w-40",
      className: "font-semibold text-foreground",
      cell: (item) => item.name,
      footer: (
        <FactoryStockMessage
          k="factory-stock.totals"
          params={{
            span: (
              <span className="font-normal text-muted-foreground">
                <FactoryStockMessage k="factory-stock.items4" params={{ count }} />
              </span>
            ),
          }}
        />
      ),
    },
    { id: "type", header: t("factory-stock.type"), cell: (item) => typeBadge(item.type) },
    {
      id: "size",
      header: t("factory-stock.sizeWeight"),
      className: "text-muted-foreground",
      cell: (item) => item.size || "—",
    },
  ];
}

function figureColumns(t: typeof factoryStockText, colTotals: SheetsState["colTotals"]): ItemColumn[] {
  const pieces = (item: SheetsAndSacksItem) => parseFloat(item.quantity || "0");
  return [
    {
      id: "packs",
      header: t("factory-stock.qtyPacks"),
      numeric: true,
      className: "font-mono",
      footerClassName: "font-mono",
      cell: (item) => fmtInt(item.packQty),
      footer: colTotals.packQty > 0 ? colTotals.packQty.toLocaleString("en-US") : "—",
    },
    {
      id: "perPack",
      header: t("factory-stock.pack"),
      numeric: true,
      className: "font-mono",
      cell: (item) => fmtInt(item.pcsPerPack),
    },
    {
      id: "pieces",
      header: t("factory-stock.totalPcs"),
      numeric: true,
      className: "font-mono font-semibold",
      footerClassName: "font-mono",
      cell: (item) => (pieces(item) > 0 ? pieces(item).toLocaleString("en-US") : "0"),
      footer: colTotals.pcs.toLocaleString("en-US"),
    },
    {
      id: "price",
      header: t("factory-stock.pricePc"),
      numeric: true,
      className: "font-mono",
      cell: (item) => formatUsd(parseFloat(String(item.unitPrice) || "0"), 2),
    },
    {
      id: "value",
      header: t("factory-stock.totalValue"),
      numeric: true,
      className: "font-mono font-semibold",
      footerClassName: "font-mono font-bold",
      cell: (item) => formatUsd(pieces(item) * parseFloat(item.unitPrice || "0"), 2),
      footer: formatUsd(colTotals.value, 2),
    },
    {
      id: "notes",
      header: t("factory-stock.notes"),
      className: "max-w-[210px] truncate text-xs text-muted-foreground",
      cell: (item) => item.notes || "—",
    },
  ];
}

function SelectSection({
  item,
  selected,
  setSelectedIds,
}: {
  item: SheetsAndSacksItem;
  selected: boolean;
  setSelectedIds: Dispatch<SetStateAction<number[]>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Checkbox
      aria-label={t("factory-stock.select", { name: String(item.name) })}
      checked={selected}
      onCheckedChange={(checked) =>
        setSelectedIds((ids) => (checked ? [...new Set([...ids, item.id])] : ids.filter((id) => id !== item.id)))
      }
    />
  );
}
