// Extracted from ./BalesHistory.tsx to keep that module under the source-size cap.
import { formatDateTime } from "@/lib/format";
import { useMemo } from "react";
import { Check, Pencil, Printer, RefreshCw, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { formatLabelNum } from "@/lib/labelHtml";
import { StatusBadge } from "@/components/StatusBadge";
import { useBalesHistoryState } from "./useBalesHistoryState";
import { BalesHistoryGroupSummaryRow } from "./BalesHistoryGroupSummaryRow";
import {
  baleCheckboxProps,
  baleStatusProps,
  cancelNameProps,
  deleteProps,
  reprintProps,
  saveNameProps,
} from "./balesHistoryA11y";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type BaleTableState = ReturnType<typeof useBalesHistoryState>;

function orderBaleGroups(groups: BaleTableState["groupedFiltered"], mhd: BaleTableState["mhd"]) {
  return mhd
    .sortRows(groups, (group) => group.articleCode)
    .map((group) => ({
      group,
      uniqueStatuses: [...new Set(group.rows.map(({ bale }) => bale.status))],
    }));
}

type BalesHistoryTableBodySectionProps = Pick<
  BaleTableState,
  | "canChangeExistingRecords"
  | "editingNameId"
  | "editingNameValue"
  | "expandedGroups"
  | "groupedFiltered"
  | "handleReprint"
  | "mhd"
  | "myAccess"
  | "nameInputRef"
  | "saveEditName"
  | "selectedIds"
  | "setDeleteConfirm"
  | "setEditingNameId"
  | "setEditingNameValue"
  | "setRepackConfirm"
  | "setReturnToStockBale"
  | "setSelectedIds"
  | "setWeightEditBale"
  | "startEditName"
  | "toggleGroup"
  | "toggleSelect"
  | "updateStatus"
  | "wrapAdminAction"
>;

export function BalesHistoryTableBodySection({
  canChangeExistingRecords,
  editingNameId,
  editingNameValue,
  expandedGroups,
  groupedFiltered,
  handleReprint,
  mhd,
  myAccess,
  nameInputRef,
  saveEditName,
  selectedIds,
  setDeleteConfirm,
  setEditingNameId,
  setEditingNameValue,
  setRepackConfirm,
  setReturnToStockBale,
  setSelectedIds,
  setWeightEditBale,
  startEditName,
  toggleGroup,
  toggleSelect,
  updateStatus,
  wrapAdminAction,
}: BalesHistoryTableBodySectionProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const orderedGroups = useMemo(() => orderBaleGroups(groupedFiltered, mhd), [groupedFiltered, mhd]);
  return (
    <TableBody>
      {orderedGroups
        // Each product header stays adjacent to its expanded bale rows.
        .map(({ group, uniqueStatuses }) => {
          const isExpanded = expandedGroups.has(group.key);
          const allGroupSelected = group.rows.every((r) => selectedIds.has(r.bale.id));
          const someGroupSelected = group.rows.some((r) => selectedIds.has(r.bale.id));

          return [
            <BalesHistoryGroupSummaryRow
              key={`group-${group.key}`}
              group={group}
              allGroupSelected={allGroupSelected}
              someGroupSelected={someGroupSelected}
              setSelectedIds={setSelectedIds}
              toggleGroup={toggleGroup}
              isExpanded={isExpanded}
              mhd={mhd}
              uniqueStatuses={uniqueStatuses}
            />,
            // ── Expanded individual bale rows ──
            ...(isExpanded
              ? group.rows.map((row) => {
                  const bale = row.bale;
                  const product = row.product;
                  const renderEditableName = () =>
                    editingNameId === bale.id ? (
                      <div className="flex items-center gap-1">
                        <Input
                          ref={nameInputRef}
                          value={editingNameValue}
                          onChange={(e) => setEditingNameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEditName(bale.id);
                            if (e.key === "Escape") setEditingNameId(null);
                          }}
                          className="h-7 text-xs w-[160px]"
                          data-testid={`input-edit-name-${bale.id}`}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => saveEditName(bale.id)}
                          {...saveNameProps(bale.id)}
                        >
                          <Check className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setEditingNameId(null)}
                          {...cancelNameProps(bale.id)}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-1 group cursor-pointer text-sm text-muted-foreground"
                        {...activationProps(() => {
                          if (canChangeExistingRecords) startEditName(bale.id, product?.name || bale.productName || "");
                        })}
                        data-testid={`text-product-name-${bale.id}`}
                      >
                        <span>{mhd.nameFor(product?.articleCode || "", product?.name || bale.productName || "-")}</span>
                        {canChangeExistingRecords && (
                          <Pencil className="h-3 w-3 text-muted-foreground visible md:invisible md:group-hover:visible touch:visible" />
                        )}
                      </div>
                    );
                  const renderTableCell = () => (
                    <TableCell className="font-mono text-xs ps-6">
                      {bale.referenceNumber || bale.baleCode || "-"}
                    </TableCell>
                  );
                  return (
                    <TableRow key={bale.id} className="bg-background" data-testid={`row-bale-${bale.id}`}>
                      <TableCell className="ps-6">
                        <Checkbox
                          checked={selectedIds.has(bale.id)}
                          onCheckedChange={() => toggleSelect(bale.id)}
                          {...baleCheckboxProps(bale.id)}
                        />
                      </TableCell>
                      {renderTableCell()}
                      <TableCell className="ps-8">{renderEditableName()}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {product?.articleCode || bale.category || "-"}
                      </TableCell>
                      <TableCell className="text-end">{bale.quantity}</TableCell>
                      <TableCell className="text-end font-mono">
                        <button
                          className="group flex items-center gap-1 ms-auto hover:text-foreground"
                          disabled={!canChangeExistingRecords}
                          onClick={(e) => {
                            e.stopPropagation();
                            setWeightEditBale({
                              id: bale.id,
                              referenceNumber: bale.referenceNumber,
                              weightKg: bale.weightKg,
                            });
                          }}
                          title={canChangeExistingRecords ? t("factory-stock.correctWeight") : undefined}
                        >
                          {formatLabelNum(bale.weightKg)}
                          {canChangeExistingRecords && (
                            <Pencil className="h-3 w-3 opacity-0 group-hover:opacity-60 touch:opacity-60 shrink-0" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={bale.status}
                          disabled={!canChangeExistingRecords}
                          onValueChange={(val) =>
                            wrapAdminAction(
                              () => updateStatus.mutate({ id: bale.id, status: val }),
                              t("factory-stock.updateBaleStatus")
                            )
                          }
                        >
                          <SelectTrigger className="w-[140px] h-8 text-xs" {...baleStatusProps(bale.id)}>
                            <StatusBadge
                              status={bale.status}
                              label={bale.status.replace(/_/g, " ")}
                              showIcon={false}
                              className="text-xs"
                            />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="PENDING_PRESSING">{t("factory-stock.pendingPressing")}</SelectItem>
                            <SelectItem value="LABEL_PRINTED">{t("factory-stock.labelPrinted")}</SelectItem>
                            <SelectItem value="PRESSED">{t("factory-stock.pressed")}</SelectItem>
                            <SelectItem value="FINALIZED">{t("factory-stock.finalized")}</SelectItem>
                            <SelectItem value="IN_STOCK">{t("factory-stock.inStock")}</SelectItem>
                            <SelectItem value="RESERVED">{t("factory-stock.reserved")}</SelectItem>
                            <SelectItem value="SOLD">{t("factory-stock.sold")}</SelectItem>
                            <SelectItem value="REPACKED">{t("factory-stock.repacked")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground" data-testid={`text-last-printed-${bale.id}`}>
                        {row.lastPrintedAt ? formatDateTime(row.lastPrintedAt) : t("factory-stock.never")}
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex items-center justify-end gap-1">
                          {canChangeExistingRecords &&
                            (bale.status === "RESERVED_FOR_ORDER" ||
                              bale.status === "RESERVED" ||
                              bale.status === "SOLD") && (
                              <Button
                                size="icon"
                                variant="ghost"
                                onClick={() => setReturnToStockBale(row)}
                                title={t("factory-stock.returnBaleToStock")}
                                data-testid={`button-return-to-stock-${bale.id}`}
                              >
                                <Undo2 className="h-4 w-4 text-blue-500" />
                              </Button>
                            )}
                          {canChangeExistingRecords && myAccess?.fullAccess && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setRepackConfirm(row)}
                              disabled={bale.status === "REPACKED" || bale.status === "SOLD"}
                              title={t("factory-stock.repackBale")}
                              data-testid={`button-repack-${bale.id}`}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                          )}
                          {canChangeExistingRecords && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={voidAsync(() => handleReprint(row))}
                              {...reprintProps(bale.id)}
                            >
                              <Printer className="h-4 w-4" />
                            </Button>
                          )}
                          {canChangeExistingRecords && myAccess?.fullAccess && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => setDeleteConfirm(bale.id)}
                              {...deleteProps(bale.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              : []),
          ];
        })}
    </TableBody>
  );
}
