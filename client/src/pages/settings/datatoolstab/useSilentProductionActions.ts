import { toast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { clientLog } from "@/lib/clientLog";
import { apiRequest } from "@/lib/queryClient";
import { getErrorDetails } from "@shared/errorUtils";
import type { SilentImportRow, SilentProdItemRow, SilentProdType } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

interface ManualEntry {
  locationId: string;
  type: SilentProdType;
  items: SilentProdItemRow[];
  setApplying: (applying: boolean) => void;
  onApplied: (appliedCount: number) => void;
}

/** Applies the typed lines to the location's stock. */
function useSilentManualApply({ locationId, type, items, setApplying, onApplied }: ManualEntry) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const validItems = items.filter((row) => row.stockItemId && row.quantity);
  const canApply = !!locationId && validItems.length > 0;
  const apply = async () => {
    if (!canApply) return;
    setApplying(true);
    try {
      const res = await apiRequest("POST", `${API.inventory.root.path}/silent-production`, {
        locationId,
        type,
        items: validItems.map((row) => ({
          stockItemId: row.stockItemId,
          quantity: row.quantity,
          rate: row.rate || "0",
        })),
      });
      const data = await res.json();
      onApplied(data.applied || validItems.length);
    } catch (error: unknown) {
      clientLog.error("Silent production error:", error);
      toast({
        title: t("settings-data-tools.saveFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    } finally {
      setApplying(false);
    }
  };
  return { canApply, apply };
}

/** The dialog's buttons: apply the typed lines, apply the imported file, or close once applied. */
export function useSilentProductionActions({
  applied,
  importMode,
  importPreview,
  applyImport,
  manual,
}: {
  applied: boolean;
  importMode: boolean;
  importPreview: SilentImportRow[];
  applyImport: () => Promise<void>;
  manual: ManualEntry;
}) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const manualApply = useSilentManualApply(manual);
  if (applied) {
    return {
      onSubmit: () => undefined,
      submit: { hidden: true },
      cancel: { label: t("settings-data-tools.close"), testId: "button-silent-prod-close" },
    };
  }
  if (importMode) {
    // Nothing to apply until a file has been read.
    const noFile = importPreview.length === 0;
    return {
      onSubmit: applyImport,
      submit: {
        disabled: importPreview.every((row) => row.status === "not_found") || !manual.locationId,
        label: t("settings-data-tools.applyAdjustments"),
        pendingLabel: t("settings-data-tools.applying"),
        testId: "button-silent-import-apply",
        hidden: noFile,
      },
      cancel: { label: t("settings-data-tools.cancel"), testId: "button-silent-import-cancel", hidden: noFile },
    };
  }
  return {
    onSubmit: manualApply.apply,
    submit: {
      disabled: !manualApply.canApply,
      label: t("settings-data-tools.apply", { silentProdType: String(manual.type) }),
      pendingLabel: t("settings-data-tools.applying2"),
      testId: "button-silent-prod-apply",
    },
    cancel: { label: t("settings-data-tools.cancel"), testId: "button-silent-prod-cancel" },
  };
}
