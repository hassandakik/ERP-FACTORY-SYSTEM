// Extracted from ./BalesHistory.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import type { BaleRow } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import type { useBalesHistoryState } from "./useBalesHistoryState";
import type { FactoryMyAccess } from "@shared/apiTypes";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { UseMutationResult } from "@tanstack/react-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { DataTable } from "@/components/ui/data-table";
import { useMemo } from "react";
import { balesHistoryColumns, type BalesHistoryRow } from "./balesHistoryColumns";

export interface BalesHistoryTableProps {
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
}

export function BalesHistoryTable(props: BalesHistoryTableProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { expandedGroups, groupedFiltered, mhd } = props;
  const orderedGroups = useMemo(
    () => mhd.sortRows(groupedFiltered, (group) => group.articleCode),
    [groupedFiltered, mhd]
  );
  // Each product header stays adjacent to its expanded bale rows.
  const rows = orderedGroups.flatMap((group): BalesHistoryRow[] => [
    { kind: "group", group },
    ...(expandedGroups.has(group.key) ? group.rows.map((row): BalesHistoryRow => ({ kind: "bale", row })) : []),
  ]);
  return (
    <DataTable
      columns={balesHistoryColumns(props, t)}
      rows={rows}
      rowKey={(row) => (row.kind === "group" ? `group-${row.group.key}` : row.row.bale.id)}
      rowProps={(row) =>
        row.kind === "group"
          ? { "data-testid": `row-group-${row.group.key}` }
          : { className: "bg-background", "data-testid": `row-bale-${row.row.bale.id}` }
      }
      wrapperClassName="rounded-none border-0"
    />
  );
}
