import type { Dispatch, SetStateAction } from "react";
import type { SheetsAndSacksItem } from "@/pages/factory/factorysheetsandsacks/types";
// Extracted from ./FactorySheetsAndSacks.tsx to keep that module under the source-size cap.
import { renderStockActions } from "./sheetStockActions";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Layers } from "lucide-react";
import { fmtInt } from "./utils";
import { useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { formatUsd } from "@/lib/moneyDisplay";
import { ActionsTableHead } from "../shared/ActionsTableHead";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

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
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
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
          <div className="overflow-x-auto">
            <Table
              mobileLayout="cards"
              data-mobile-card-density="compact"
              data-testid="factory-sheets-sacks-table"
              wrapperClassName="rounded-none border-0"
              className="text-sm"
            >
              {renderStockHeader({
                allVisibleSelected,
                someVisibleSelected,
                toggleVisibleSelection,
                columnVisible,
                canEdit,
              })}
              <TableBody>
                {filtered.map((item) => {
                  const totalPcs = parseFloat(item.quantity || "0");
                  const totalVal = totalPcs * parseFloat(item.unitPrice || "0");
                  const bg = item.rowColor ? `${item.rowColor}18` : undefined;
                  const selected = selectedIds.includes(item.id);
                  function renderPieceCount() {
                    return (
                      columnVisible("pieces") && (
                        <TableCell className="text-end font-mono font-semibold">
                          {totalPcs > 0 ? totalPcs.toLocaleString("en-US") : "0"}
                        </TableCell>
                      )
                    );
                  }
                  function renderUnitPrice() {
                    return (
                      columnVisible("price") && (
                        <TableCell className="text-end font-mono">
                          {formatUsd(parseFloat(String(item.unitPrice) || "0"), 2)}
                        </TableCell>
                      )
                    );
                  }
                  return (
                    <TableRow
                      key={item.id}
                      data-state={selected ? "selected" : undefined}
                      className="border-slate-200/70 transition-colors hover:bg-indigo-50/70 dark:border-slate-700/60 dark:hover:bg-indigo-500/10"
                      style={bg ? { backgroundColor: bg } : undefined}
                    >
                      <TableCell className="px-3">
                        <SelectSection item={item} selected={selected} setSelectedIds={setSelectedIds} />
                      </TableCell>
                      <TableCell className="px-1">
                        <span
                          className="inline-block h-3 w-3 rounded-full border border-black/10 shadow-sm dark:border-white/20"
                          style={{ backgroundColor: item.rowColor || "transparent" }}
                        />
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">{item.name}</TableCell>
                      {columnVisible("type") && <TableCell>{typeBadge(item.type)}</TableCell>}
                      {columnVisible("size") && (
                        <TableCell className="text-muted-foreground">{item.size || "—"}</TableCell>
                      )}
                      {columnVisible("packs") && (
                        <TableCell className="text-end font-mono">{fmtInt(item.packQty)}</TableCell>
                      )}
                      {columnVisible("perPack") && (
                        <TableCell className="text-end font-mono">{fmtInt(item.pcsPerPack)}</TableCell>
                      )}
                      {renderPieceCount()}
                      {renderUnitPrice()}
                      {columnVisible("value") && (
                        <TableCell className="text-end font-mono font-semibold">{formatUsd(totalVal, 2)}</TableCell>
                      )}
                      {columnVisible("notes") && (
                        <TableCell className="max-w-[210px] truncate text-xs text-muted-foreground">
                          {item.notes || "—"}
                        </TableCell>
                      )}
                      {renderStockActions({ canEdit, setRestockItem, item, setDeductItem, setEditItem, setDeleteItem })}
                    </TableRow>
                  );
                })}
              </TableBody>
              <tfoot className="border-t-2 border-indigo-200 bg-indigo-50/70 font-semibold dark:border-indigo-400/20 dark:bg-indigo-500/10">
                <tr>
                  <td className="px-3 py-3" />
                  <td className="px-1 py-3" />
                  <td className="px-4 py-3 text-sm">
                    {tNode("factory-stock.totals", {
                      span: (
                        <span className="font-normal text-muted-foreground">
                          {tNode("factory-stock.items4", { count: filtered.length })}
                        </span>
                      ),
                    })}
                  </td>
                  {columnVisible("type") && <td className="px-4 py-3" />}
                  {columnVisible("size") && <td className="px-4 py-3" />}
                  {columnVisible("packs") && (
                    <td className="px-4 py-3 text-end font-mono text-sm">{renderPackTotals(colTotals)}</td>
                  )}
                  {columnVisible("perPack") && <td className="px-4 py-3" />}
                  {columnVisible("pieces") && (
                    <td className="px-4 py-3 text-end font-mono text-sm">{colTotals.pcs.toLocaleString("en-US")}</td>
                  )}
                  {columnVisible("price") && <td className="px-4 py-3" />}
                  {columnVisible("value") && (
                    <td className="px-4 py-3 text-end font-mono text-sm font-bold">{formatUsd(colTotals.value, 2)}</td>
                  )}
                  {columnVisible("notes") && <td className="px-4 py-3" />}
                  {cellClass(canEdit)}
                </tr>
              </tfoot>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function renderSelectionState(allVisibleSelected: boolean, someVisibleSelected: boolean) {
  return allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false;
}

function renderEditHeader(canEdit: boolean) {
  return (
    canEdit && (
      <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
        <FactoryStockMessage k="factory-stock.actions" />
      </TableHead>
    )
  );
}

function renderPackTotals(colTotals: { packQty: number; pcs: number; value: number }) {
  return colTotals.packQty > 0 ? colTotals.packQty.toLocaleString("en-US") : "—";
}

function cellClass(canEdit: boolean) {
  return canEdit && <td className="px-4 py-3" />;
}

function renderStockHeader({
  allVisibleSelected,
  someVisibleSelected,
  toggleVisibleSelection,
  columnVisible,
  canEdit,
}: Pick<
  Parameters<typeof FactorySheetsAndSacksCardSection>[0],
  "allVisibleSelected" | "someVisibleSelected" | "toggleVisibleSelection" | "columnVisible" | "canEdit"
>) {
  return (
    <TableHeader className="bg-muted dark:bg-muted">
      <TableRow className="border-border bg-muted hover:bg-muted dark:bg-muted dark:hover:bg-muted">
        <TableHead className="w-9 px-3">
          <Checkbox
            aria-label={factoryStockText("factory-stock.selectAllVisibleStock")}
            checked={renderSelectionState(allVisibleSelected, someVisibleSelected)}
            onCheckedChange={(checked) => toggleVisibleSelection(checked === true)}
          />
        </TableHead>
        <ActionsTableHead className="w-7 px-1" label={factoryStockText("factory-stock.rowColor")} />
        <TableHead className="min-w-40 text-xs font-bold uppercase tracking-wide">
          <FactoryStockMessage k="factory-stock.name" />
        </TableHead>
        {columnVisible("type") && (
          <TableHead className="text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.type" />
          </TableHead>
        )}
        {columnVisible("size") && (
          <TableHead className="text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.sizeWeight" />
          </TableHead>
        )}
        {columnVisible("packs") && (
          <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.qtyPacks" />
          </TableHead>
        )}
        {columnVisible("perPack") && (
          <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.pack" />
          </TableHead>
        )}
        {columnVisible("pieces") && (
          <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.totalPcs" />
          </TableHead>
        )}
        {columnVisible("price") && (
          <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.pricePc" />
          </TableHead>
        )}
        {columnVisible("value") && (
          <TableHead className="text-end text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.totalValue" />
          </TableHead>
        )}
        {columnVisible("notes") && (
          <TableHead className="text-xs font-bold uppercase tracking-wide">
            <FactoryStockMessage k="factory-stock.notes" />
          </TableHead>
        )}
        {renderEditHeader(canEdit)}
      </TableRow>
    </TableHeader>
  );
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
