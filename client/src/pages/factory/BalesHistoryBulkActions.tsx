// Extracted from ./BalesHistory.tsx
import { CheckSquare, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { BULK_STATUS_TRIGGER } from "./baleshistory/balesHistoryA11y";

export function BalesHistoryBulkActions({
  selectedIds,
  canChangeExistingRecords,
  bulkStatus,
  setBulkStatus,
  bulkUpdateStatus,
  wrapAdminAction,
  inStockSelectedCount,
  setRemoveDialogOpen,
  setSupervisorUsername,
  setSupervisorPassword,
  setRemovalReason,
  setAuthError,
  setSelectedIds,
}: {
  selectedIds: Set<number>;
  canChangeExistingRecords: boolean;
  bulkStatus: string;
  setBulkStatus: Dispatch<SetStateAction<string>>;
  bulkUpdateStatus: UseMutationResult<Response, ClientErrorLike, { ids: number[]; status: string }, unknown>;
  wrapAdminAction: (fn: () => void, label?: string) => void;
  inStockSelectedCount: number;
  setRemoveDialogOpen: Dispatch<SetStateAction<boolean>>;
  setSupervisorUsername: Dispatch<SetStateAction<string>>;
  setSupervisorPassword: Dispatch<SetStateAction<string>>;
  setRemovalReason: Dispatch<SetStateAction<string>>;
  setAuthError: Dispatch<SetStateAction<string>>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
}) {
  return (
    <div className="bales-modern-selection flex items-center gap-3 px-3 py-2 flex-wrap">
      <CheckSquare className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-sm font-medium">{selectedIds.size} selected</span>
      {canChangeExistingRecords && (
        <>
          <Select value={bulkStatus} onValueChange={setBulkStatus}>
            <SelectTrigger className="h-11 w-full text-sm sm:h-7 sm:w-[170px] sm:text-xs" {...BULK_STATUS_TRIGGER}>
              <SelectValue placeholder="Change status to..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PENDING_PRESSING">Pending Pressing</SelectItem>
              <SelectItem value="LABEL_PRINTED">Label Printed</SelectItem>
              <SelectItem value="PRESSED">Pressed</SelectItem>
              <SelectItem value="FINALIZED">Finalized</SelectItem>
              <SelectItem value="IN_STOCK">In Stock</SelectItem>
              <SelectItem value="RESERVED">Reserved</SelectItem>
              <SelectItem value="SOLD">Sold</SelectItem>
              <SelectItem value="REPACKED">Repacked</SelectItem>
            </SelectContent>
          </Select>
          <Button
            size="sm"
            disabled={!bulkStatus || bulkUpdateStatus.isPending}
            onClick={() =>
              wrapAdminAction(
                () => bulkUpdateStatus.mutate({ ids: Array.from(selectedIds), status: bulkStatus }),
                "Bulk Update Status"
              )
            }
            data-testid="button-bulk-update"
          >
            {bulkUpdateStatus.isPending ? "Updating..." : "Apply"}
          </Button>
          {inStockSelectedCount > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setRemoveDialogOpen(true);
                setSupervisorUsername("");
                setSupervisorPassword("");
                setRemovalReason("");
                setAuthError("");
              }}
              data-testid="button-remove-bales"
            >
              <ShieldAlert className="h-3.5 w-3.5 mr-1.5" />
              Remove ({inStockSelectedCount})
            </Button>
          )}
        </>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setSelectedIds(new Set());
          setBulkStatus("");
        }}
        data-testid="button-clear-selection"
      >
        Clear
      </Button>
    </div>
  );
}
