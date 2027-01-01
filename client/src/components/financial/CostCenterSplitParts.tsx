import { ErrorText } from "@/components/error-help/ErrorText";
import Decimal from "decimal.js";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

export type DraftSplit = { costCenterId: string; amountNative: string };

function emptySplit(): DraftSplit {
  return { costCenterId: "", amountNative: "" };
}

/** Why the allocation cannot be saved yet. */
export function AllocationWarnings({
  duplicated,
  includesArchived,
  remainder,
}: {
  duplicated: boolean;
  includesArchived: boolean;
  remainder: Decimal;
}) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <>
      {duplicated && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("financial.selectEachCostCenter")}
        </ErrorText>
      )}
      {includesArchived && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("financial.archivedCenters")}
        </ErrorText>
      )}
      {remainder.lt(0) && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("financial.allocatedAmount")}
        </ErrorText>
      )}
    </>
  );
}

/** Adds a split, or gives the whole amount to the only one. */
export function AddSplitActions({
  canEdit,
  change,
  draft,
  nativeTotal,
  setDirty,
  setDraft,
}: {
  canEdit: boolean;
  change: (index: number, update: Partial<DraftSplit>) => void;
  draft: DraftSplit[];
  nativeTotal: Decimal;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setDraft: Dispatch<SetStateAction<DraftSplit[]>>;
}) {
  const { t } = useModuleTranslation(financialCatalog);
  if (!canEdit) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setDirty(true);
          setDraft((s) => [...s, emptySplit()]);
        }}
      >
        <Plus className="w-4 h-4 me-1" /> {t("financial.addSplitLabel")}
      </Button>
      {draft.length === 1 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => change(0, { amountNative: nativeTotal.toFixed(6) })}
        >
          {t("financial.assignFullAmount")}
        </Button>
      )}
    </div>
  );
}
