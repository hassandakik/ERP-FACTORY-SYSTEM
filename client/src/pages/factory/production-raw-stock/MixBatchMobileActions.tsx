// Extracted from ./MixBatchListMixBatchList.tsx
import { Button } from "@/components/ui/button";
import { Pencil, Trash2 } from "lucide-react";
import type { MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function MixBatchMobileActions({
  onViewDetail,
  batch,
  formatDisplayDate,
  onEdit,
  recordChanges,
  recordChangeReason,
  onDelete,
}: {
  onViewDetail: (batch: MixBatchRow) => void;
  batch: MixBatchRow;
  formatDisplayDate: (date: string) => string;
  onEdit: (batch: MixBatchRow) => void;
  recordChanges: ExistingRecordChangeAccess;
  recordChangeReason: string | undefined;
  onDelete: (id: number) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-start justify-between gap-3">
      <button
        type="button"
        className="min-w-0 text-start"
        onClick={() => onViewDetail(batch)}
        data-testid={`link-mix-batch-mobile-${batch.id}`}
      >
        <div className="break-all font-mono text-sm font-semibold text-primary">{batch.batchCode}</div>
        <div className="mt-0.5 wrap-break-word text-xs text-muted-foreground">
          {batch.name || t("factory-raw.unnamedBatch")}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {batch.batchDate ? formatDisplayDate(batch.batchDate) : formatDisplayDate(batch.createdAt)}
        </div>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onEdit(batch)}
          disabled={!recordChanges.allowed}
          title={recordChangeReason}
          aria-label={recordChanges.reason ?? t("factory-raw.edit", { batchCode: String(batch.batchCode) })}
          data-testid={`button-edit-mix-batch-mobile-${batch.id}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onDelete(batch.id)}
          disabled={!recordChanges.allowed}
          title={recordChangeReason}
          aria-label={recordChanges.reason ?? t("factory-raw.delete", { batchCode: String(batch.batchCode) })}
          data-testid={`button-delete-mix-batch-mobile-${batch.id}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>
    </div>
  );
}
