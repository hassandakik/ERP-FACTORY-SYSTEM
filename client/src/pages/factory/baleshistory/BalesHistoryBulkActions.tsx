// Extracted from ./BalesHistory.tsx
import { CheckSquare, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ClientErrorLike } from "@/lib/clientError";
import { BULK_STATUS_TRIGGER } from "./balesHistoryA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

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
  setAuthError: Dispatch<SetStateAction<string>>;
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="bales-modern-selection flex items-center gap-3 px-3 py-2 flex-wrap">
      <CheckSquare className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-sm font-medium">{tNode("factory-stock.selected", { size: selectedIds.size })}</span>
      {canChangeExistingRecords && (
        <>
          <Select value={bulkStatus} onValueChange={setBulkStatus}>
            <SelectTrigger className="h-11 w-full text-sm sm:h-7 sm:w-[170px] sm:text-xs" {...BULK_STATUS_TRIGGER}>
              <SelectValue placeholder={t("factory-stock.changeStatusTo")} />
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
          <Button
            size="sm"
            disabled={!bulkStatus || bulkUpdateStatus.isPending}
            onClick={() =>
              wrapAdminAction(
                () => bulkUpdateStatus.mutate({ ids: Array.from(selectedIds), status: bulkStatus }),
                t("factory-stock.bulkUpdateStatus")
              )
            }
            data-testid="button-bulk-update"
          >
            {bulkUpdateStatus.isPending ? t("factory-stock.updating") : t("factory-stock.apply")}
          </Button>
          {inStockSelectedCount > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setRemoveDialogOpen(true);
                setSupervisorUsername("");
                setSupervisorPassword("");
                setAuthError("");
              }}
              data-testid="button-remove-bales"
            >
              <ShieldAlert className="h-3.5 w-3.5 me-1.5" />
              {tNode("factory-stock.remove2", { inStockSelectedCount })}
            </Button>
          )}
        </>
      )}
      <ClearButton setSelectedIds={setSelectedIds} setBulkStatus={setBulkStatus} />
    </div>
  );
}

function ClearButton({
  setSelectedIds,
  setBulkStatus,
}: {
  setSelectedIds: Dispatch<SetStateAction<Set<number>>>;
  setBulkStatus: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        setSelectedIds(new Set());
        setBulkStatus("");
      }}
      data-testid="button-clear-selection"
    >
      {t("factory-stock.clear")}
    </Button>
  );
}
