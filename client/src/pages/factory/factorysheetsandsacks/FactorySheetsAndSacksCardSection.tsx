// Extracted from ./FactorySheetsAndSacks.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Layers, MinusCircle, Pencil, PlusCircle, Trash2 } from "lucide-react";
import { fmtInt } from "./utils";
import { useFactorySheetsAndSacksState } from "./useFactorySheetsAndSacksState";
import { formatUsd } from "@/lib/moneyDisplay";
import { ActionsTableHead } from "../shared/ActionsTableHead";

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
  const renderItemsError = () =>
    itemsQuery.isError && (
      <ErrorState
        title="Could not load sheets and sacks"
        description={items.length > 0 ? "Showing the last loaded stock." : itemsQuery.error?.message}
        actionLabel="Retry"
        onAction={() => void itemsQuery.refetch()}
        actionPending={itemsQuery.isFetching}
      />
    );
  const renderItems = () =>
    itemsQuery.isSuccess && (
      <EmptyState
        icon={Layers}
        title={items.length === 0 ? "No items yet. Add your first sheet or sack." : "No items match your search."}
        actionLabel={items.length === 0 && canEdit ? "Add Item" : undefined}
        onAction={() => setShowAddDialog(true)}
      />
    );
  function renderStockHeader() {
    return (
      <TableHeader className="bg-muted dark:bg-muted">
        <TableRow className="border-border bg-muted hover:bg-muted dark:bg-muted dark:hover:bg-muted">
          <TableHead className="w-9 px-3">
            <Checkbox
              aria-label="Select all visible stock rows"
              checked={renderSelectionState(allVisibleSelected, someVisibleSelected)}
              onCheckedChange={(checked) => toggleVisibleSelection(checked === true)}
            />
          </TableHead>
          <ActionsTableHead className="w-7 px-1" label="Row Color" />
          <TableHead className="min-w-40 text-xs font-bold uppercase tracking-wide">Name</TableHead>
          {columnVisible("type") && <TableHead className="text-xs font-bold uppercase tracking-wide">Type</TableHead>}
          {columnVisible("size") && (
            <TableHead className="text-xs font-bold uppercase tracking-wide">Size / Weight</TableHead>
          )}
          {columnVisible("packs") && (
            <TableHead className="text-end text-xs font-bold uppercase tracking-wide">Qty (packs)</TableHead>
          )}
          {columnVisible("perPack") && (
            <TableHead className="text-end text-xs font-bold uppercase tracking-wide"># / Pack</TableHead>
          )}
          {columnVisible("pieces") && (
            <TableHead className="text-end text-xs font-bold uppercase tracking-wide">Total Pcs</TableHead>
          )}
          {columnVisible("price") && (
            <TableHead className="text-end text-xs font-bold uppercase tracking-wide">Price / Pc</TableHead>
          )}
          {columnVisible("value") && (
            <TableHead className="text-end text-xs font-bold uppercase tracking-wide">Total Value</TableHead>
          )}
          {columnVisible("notes") && <TableHead className="text-xs font-bold uppercase tracking-wide">Notes</TableHead>}
          {renderEditHeader(canEdit)}
        </TableRow>
      </TableHeader>
    );
  }
  return (
    <Card className="rounded-none border-0 bg-transparent shadow-none">
      <CardContent className="p-0">
        {renderItemsError()}
        {itemsQuery.isLoading ? (
          <LoadingState title="Loading sheets and sacks…" />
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
              {renderStockHeader()}
              <TableBody>
                {filtered.map((item) => {
                  const totalPcs = parseFloat(item.quantity || "0");
                  const totalVal = totalPcs * parseFloat(item.unitPrice || "0");
                  const bg = item.rowColor ? `${item.rowColor}18` : undefined;
                  const selected = selectedIds.includes(item.id);
                  function renderStockActions() {
                    return (
                      canEdit && (
                        <TableCell className="text-end">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setRestockItem(item)}
                              title="Add Stock"
                              aria-label={`Add Stock ${item.name}`}
                              className="h-8 w-8 rounded-lg hover:bg-success-soft"
                            >
                              <PlusCircle className="h-4 w-4 text-success-soft-foreground" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setDeductItem(item)}
                              title="Deduct"
                              aria-label={`Deduct ${item.name}`}
                              className="h-8 w-8 rounded-lg hover:bg-warning-soft"
                            >
                              <MinusCircle className="h-4 w-4 text-warning-soft-foreground" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setEditItem(item)}
                              title="Edit"
                              aria-label={`Edit ${item.name}`}
                              className="h-8 w-8 rounded-lg hover:bg-blue-500/10"
                            >
                              <Pencil className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setDeleteItem(item)}
                              title="Delete"
                              aria-label={`Delete ${item.name}`}
                              className="h-8 w-8 rounded-lg hover:bg-destructive-soft"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      )
                    );
                  }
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
                        <Checkbox
                          aria-label={`Select ${item.name}`}
                          checked={selected}
                          onCheckedChange={(checked) =>
                            setSelectedIds((ids) =>
                              checked ? [...new Set([...ids, item.id])] : ids.filter((id) => id !== item.id)
                            )
                          }
                        />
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
                      {renderStockActions()}
                    </TableRow>
                  );
                })}
              </TableBody>
              <tfoot className="border-t-2 border-indigo-200 bg-indigo-50/70 font-semibold dark:border-indigo-400/20 dark:bg-indigo-500/10">
                <tr>
                  <td className="px-3 py-3" />
                  <td className="px-1 py-3" />
                  <td className="px-4 py-3 text-sm">
                    Totals <span className="font-normal text-muted-foreground">({filtered.length} items)</span>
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
  return canEdit && <TableHead className="text-end text-xs font-bold uppercase tracking-wide">Actions</TableHead>;
}

function renderPackTotals(colTotals: { packQty: number; pcs: number; value: number }) {
  return colTotals.packQty > 0 ? colTotals.packQty.toLocaleString("en-US") : "—";
}

function cellClass(canEdit: boolean) {
  return canEdit && <td className="px-4 py-3" />;
}
