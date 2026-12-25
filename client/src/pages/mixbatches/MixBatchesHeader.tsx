// Extracted from ./MixBatches.tsx
import { Plus, Link2 } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

export function MixBatchesHeader({
  handleExportReport,
  recordChanges,
  setSourceBatchId,
  setSelectedBaleIds,
  setAssignDialogOpen,
  canCreateBatch,
  setCreateDialogOpen,
}: {
  handleExportReport: () => Promise<void>;
  recordChanges: ExistingRecordChangeAccess;
  setSourceBatchId: Dispatch<SetStateAction<string>>;
  setSelectedBaleIds: Dispatch<SetStateAction<Set<number>>>;
  setAssignDialogOpen: Dispatch<SetStateAction<boolean>>;
  canCreateBatch: boolean;
  setCreateDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <PageHeader
          title={t("mixbatches.mixBatches")}
          subtitle="Combine raw stock containers and existing batches for bale production"
        />
      </div>
      <div className="flex items-center gap-2">
        <ExportButton onClick={voidAsync(handleExportReport)} data-testid="button-report" />
        {recordChanges.allowed && (
          <Button
            variant="outline"
            onClick={() => {
              setSourceBatchId("");
              setSelectedBaleIds(new Set());
              setAssignDialogOpen(true);
            }}
            data-testid="button-assign-to-bales"
          >
            <Link2 className="h-4 w-4 me-2" />
            {t("mixbatches.assignToBales")}
          </Button>
        )}
        {canCreateBatch && (
          <Button onClick={() => setCreateDialogOpen(true)} data-testid="button-create-mix-batch">
            <Plus className="h-4 w-4 me-2" />
            {t("mixbatches.createBatch")}
          </Button>
        )}
      </div>
    </div>
  );
}
