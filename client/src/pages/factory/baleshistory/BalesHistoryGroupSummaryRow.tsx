// Extracted from ./BalesHistoryTableBodySection.tsx
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatLabelNum } from "@/lib/labelHtml";
import { StatusBadge } from "@/components/StatusBadge";
import { useBalesHistoryState } from "./useBalesHistoryState";
import type { BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { groupCheckboxProps } from "./balesHistoryA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function BalesHistoryGroupSummaryRow({
  group,
  allGroupSelected,
  someGroupSelected,
  setSelectedIds,
  toggleGroup,
  isExpanded,
  mhd,
  uniqueStatuses,
}: {
  group: {
    key: string;
    productName: string;
    articleCode: string;
    sellingPrice: string | null;
    totalQty: number;
    totalWeightKg: number;
    rows: BaleRow[];
  };
  allGroupSelected: boolean;
  someGroupSelected: boolean;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  toggleGroup: (key: string) => void;
  isExpanded: boolean;
  mhd: Pick<
    ReturnType<typeof useBalesHistoryState>,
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
  >["mhd"];
  uniqueStatuses: string[];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <TableRow className="cursor-pointer" data-testid={`row-group-${group.key}`}>
      <TableCell>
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
      </TableCell>
      <TableCell className="text-xs text-muted-foreground font-mono">
        <Badge variant="outline" className="text-xs font-mono">
          {tNode("factory-stock.bales3", { count: group.rows.length })}
        </Badge>
      </TableCell>
      <TableCell>
        <ToggleGroupButton toggleGroup={toggleGroup} group={group} isExpanded={isExpanded} mhd={mhd} />
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">{group.articleCode}</TableCell>
      <TableCell className="text-end font-semibold">{group.totalQty}</TableCell>
      <TableCell className="text-end font-mono font-semibold">{formatLabelNum(group.totalWeightKg)}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          {uniqueStatuses.map((s) => (
            <StatusBadge key={s} status={s} label={s.replace(/_/g, " ")} showIcon={false} className="text-xs" />
          ))}
        </div>
      </TableCell>
      <TableCell />
      <TableCell />
    </TableRow>
  );
}

function ToggleGroupButton({
  toggleGroup,
  group,
  isExpanded,
  mhd,
}: {
  toggleGroup: (key: string) => void;
  group: {
    key: string;
    productName: string;
    articleCode: string;
    sellingPrice: string | null;
    totalQty: number;
    totalWeightKg: number;
    rows: BaleRow[];
  };
  isExpanded: boolean;
  mhd: Pick<
    ReturnType<typeof useBalesHistoryState>,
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
  >["mhd"];
}) {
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
