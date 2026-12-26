// Extracted from ./MixBatchListMixBatchList.tsx
import { TableCell } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2 } from "lucide-react";
import type { MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function MixBatchRowActions({
  onEdit,
  batch,
  recordChanges,
  recordChangeReason,
  onDelete,
}: {
  onEdit: (batch: MixBatchRow) => void;
  batch: MixBatchRow;
  recordChanges: ExistingRecordChangeAccess;
  recordChangeReason: string | undefined;
  onDelete: (id: number) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <TableCell onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onEdit(batch)}
          disabled={!recordChanges.allowed}
          title={recordChangeReason}
          aria-label={recordChangeReason ?? t("factory-raw.edit", { batchCode: String(batch.batchCode) })}
          data-testid={`button-edit-mix-batch-${batch.id}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onDelete(batch.id)}
          disabled={!recordChanges.allowed}
          title={recordChangeReason}
          aria-label={recordChangeReason ?? t("factory-raw.delete", { batchCode: String(batch.batchCode) })}
          data-testid={`button-delete-mix-batch-${batch.id}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>
    </TableCell>
  );
}
