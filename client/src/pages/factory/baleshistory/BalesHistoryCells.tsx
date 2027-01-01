// Cells of the bales history table (./balesHistoryColumns.tsx).
import { Check, Pencil, Printer, RefreshCw, Trash2, Undo2, X, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { formatLabelNum } from "@/lib/labelHtml";
import { StatusBadge } from "@/components/StatusBadge";
import {
  baleStatusProps,
  cancelNameProps,
  deleteProps,
  reprintProps,
  saveNameProps,
  groupCheckboxProps,
} from "./balesHistoryA11y";
import { activationProps } from "@/lib/keyboardActivation";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { type BalesHistoryTableProps } from "./BalesHistoryTable";
import { type BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";

export type BaleGroup = BalesHistoryTableProps["groupedFiltered"][number];

export function SelectAllBales({
  filtered,
  selectedIds,
  toggleSelectAll,
}: {
  filtered: BaleRow[];
  selectedIds: Set<number>;
  toggleSelectAll: (filteredItems: BaleRow[]) => void;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Checkbox
      checked={filtered.length > 0 && filtered.every((r) => selectedIds.has(r.bale.id))}
      onCheckedChange={() => toggleSelectAll(filtered)}
      aria-label={t("factory-stock.selectAll")}
      data-testid="checkbox-select-all"
    />
  );
}

export function GroupCheckbox({
  group,
  selectedIds,
  setSelectedIds,
}: { group: BaleGroup } & Pick<BalesHistoryTableProps, "selectedIds" | "setSelectedIds">) {
  const allGroupSelected = group.rows.every((r) => selectedIds.has(r.bale.id));
  const someGroupSelected = group.rows.some((r) => selectedIds.has(r.bale.id));
  return (
    <Checkbox
      checked={allGroupSelected}
      data-state={someGroupSelected && !allGroupSelected ? "indeterminate" : undefined}
      onCheckedChange={() => {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (allGroupSelected) group.rows.forEach((r) => next.delete(r.bale.id));
          else group.rows.forEach((r) => next.add(r.bale.id));
          return next;
        });
      }}
      {...groupCheckboxProps(group.key)}
    />
  );
}

export function GroupToggle({
  group,
  expandedGroups,
  mhd,
  toggleGroup,
}: { group: BaleGroup } & Pick<BalesHistoryTableProps, "expandedGroups" | "mhd" | "toggleGroup">) {
  const isExpanded = expandedGroups.has(group.key);
  return (
    <button
      className="flex items-center gap-1.5 text-start font-medium hover:underline"
      onClick={() => toggleGroup(group.key)}
      data-testid={`button-toggle-group-${group.key}`}
    >
      {isExpanded ? (
        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
      ) : (
        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 rtl:-scale-x-100" />
      )}
      {mhd.nameFor(group.articleCode, group.productName)}
    </button>
  );
}

export function GroupStatuses({ group }: { group: BaleGroup }) {
  return (
    <div className="flex flex-wrap gap-1">
      {[...new Set(group.rows.map(({ bale }) => bale.status))].map((s) => (
        <StatusBadge key={s} status={s} showIcon={false} className="text-xs" />
      ))}
    </div>
  );
}

export function BaleName({
  row: { bale, product },
  canChangeExistingRecords,
  editingNameId,
  editingNameValue,
  mhd,
  nameInputRef,
  saveEditName,
  setEditingNameId,
  setEditingNameValue,
  startEditName,
}: { row: BaleRow } & BalesHistoryTableProps) {
  return editingNameId === bale.id ? (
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
      <Button size="icon" variant="ghost" onClick={() => saveEditName(bale.id)} {...saveNameProps(bale.id)}>
        <Check className="h-3 w-3" />
      </Button>
      <Button size="icon" variant="ghost" onClick={() => setEditingNameId(null)} {...cancelNameProps(bale.id)}>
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
}

export function BaleWeight({
  bale,
  canChangeExistingRecords,
  setWeightEditBale,
}: { bale: BaleRow["bale"] } & Pick<BalesHistoryTableProps, "canChangeExistingRecords" | "setWeightEditBale">) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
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
  );
}

export function BaleStatus({
  bale,
  canChangeExistingRecords,
  updateStatus,
  wrapAdminAction,
}: { bale: BaleRow["bale"] } & Pick<
  BalesHistoryTableProps,
  "canChangeExistingRecords" | "updateStatus" | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Select
      value={bale.status}
      disabled={!canChangeExistingRecords}
      onValueChange={(val) =>
        wrapAdminAction(() => updateStatus.mutate({ id: bale.id, status: val }), t("factory-stock.updateBaleStatus"))
      }
    >
      <SelectTrigger className="w-[140px] h-8 text-xs" {...baleStatusProps(bale.id)}>
        <StatusBadge status={bale.status} showIcon={false} className="text-xs" />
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
  );
}

const RETURNABLE_STATUSES: readonly string[] = ["RESERVED_FOR_ORDER", "RESERVED", "SOLD"];

export function BaleActions({
  row,
  canChangeExistingRecords,
  handleReprint,
  myAccess,
  setDeleteConfirm,
  setRepackConfirm,
  setReturnToStockBale,
}: { row: BaleRow } & BalesHistoryTableProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { bale } = row;
  return (
    <div className="flex items-center justify-end gap-1">
      {canChangeExistingRecords && RETURNABLE_STATUSES.includes(bale.status) && (
        <Button
          size="icon"
          variant="ghost"
          onClick={() => setReturnToStockBale(row)}
          title={t("factory-stock.returnBaleToStock")}
          data-testid={`button-return-to-stock-${bale.id}`}
        >
          <Undo2 className="h-4 w-4 text-brand-soft-foreground" />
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
        <Button size="icon" variant="ghost" onClick={voidAsync(() => handleReprint(row))} {...reprintProps(bale.id)}>
          <Printer className="h-4 w-4" />
        </Button>
      )}
      {canChangeExistingRecords && myAccess?.fullAccess && (
        <Button size="icon" variant="ghost" onClick={() => setDeleteConfirm(bale.id)} {...deleteProps(bale.id)}>
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
