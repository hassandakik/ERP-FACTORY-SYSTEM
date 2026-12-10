// Extracted from ./BalesHistory.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BalesHistoryTableBodySection } from "./BalesHistoryTableBodySection";
import type { BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import type { useBalesHistoryState } from "./useBalesHistoryState";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";

export function BalesHistoryTable({
  filtered,
  selectedIds,
  toggleSelectAll,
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
}: {
  filtered: BaleRow[];
  selectedIds: Set<number>;
  toggleSelectAll: (filteredItems: BaleRow[]) => void;
  canChangeExistingRecords: boolean;
  editingNameId: number | null;
  editingNameValue: string;
  expandedGroups: Set<string>;
  groupedFiltered: {
    key: string;
    productName: string;
    articleCode: string;
    sellingPrice: string | null;
    totalQty: number;
    totalWeightKg: number;
    rows: BaleRow[];
  }[];
  handleReprint: (baleRow: BaleRow) => Promise<void>;
  mhd: ReturnType<typeof useBalesHistoryState>["mhd"];
  myAccess: FactoryMyAccess | undefined;
  nameInputRef: RefObject<HTMLInputElement | null>;
  saveEditName: (baleId: number) => void;
  setDeleteConfirm: Dispatch<SetStateAction<number | null>>;
  setEditingNameId: Dispatch<SetStateAction<number | null>>;
  setEditingNameValue: Dispatch<SetStateAction<string>>;
  setRepackConfirm: Dispatch<SetStateAction<BaleRow | null>>;
  setReturnToStockBale: Dispatch<SetStateAction<BaleRow | null>>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  setWeightEditBale: (bale: WeightEditBale | null) => void;
  startEditName: (baleId: number, currentName: string) => void;
  toggleGroup: (key: string) => void;
  toggleSelect: (id: number) => void;
  updateStatus: UseMutationResult<Response, ClientErrorLike, { id: number; status: string }, unknown>;
  wrapAdminAction: (fn: () => void, label?: string) => void;
}) {
  return (
    <div>
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 border-b border-border/60">
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                checked={filtered.length > 0 && filtered.every((r) => selectedIds.has(r.bale.id))}
                onCheckedChange={() => toggleSelectAll(filtered)}
                aria-label="Select all"
                data-testid="checkbox-select-all"
              />
            </TableHead>
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Ref #</TableHead>
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Product
            </TableHead>
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Article
            </TableHead>
            <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Qty
            </TableHead>
            <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Weight (kg)
            </TableHead>
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Status
            </TableHead>
            <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Last Printed
            </TableHead>
            <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <BalesHistoryTableBodySection
          canChangeExistingRecords={canChangeExistingRecords}
          editingNameId={editingNameId}
          editingNameValue={editingNameValue}
          expandedGroups={expandedGroups}
          groupedFiltered={groupedFiltered}
          handleReprint={handleReprint}
          mhd={mhd}
          myAccess={myAccess}
          nameInputRef={nameInputRef}
          saveEditName={saveEditName}
          selectedIds={selectedIds}
          setDeleteConfirm={setDeleteConfirm}
          setEditingNameId={setEditingNameId}
          setEditingNameValue={setEditingNameValue}
          setRepackConfirm={setRepackConfirm}
          setReturnToStockBale={setReturnToStockBale}
          setSelectedIds={setSelectedIds}
          setWeightEditBale={setWeightEditBale}
          startEditName={startEditName}
          toggleGroup={toggleGroup}
          toggleSelect={toggleSelect}
          updateStatus={updateStatus}
          wrapAdminAction={wrapAdminAction}
        />
      </Table>
    </div>
  );
}
