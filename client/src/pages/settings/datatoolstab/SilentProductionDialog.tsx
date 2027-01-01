import { useState } from "react";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { ignoreEnterInFields } from "@/components/form-dialog/enterKeys";
import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check } from "lucide-react";
import { SilentProductionDialogSection } from "./SilentProductionDialogSection";
import { SilentProductionDialogContent } from "./SilentProductionDialogContent";
import { SilentImportHint, SilentImportUpload, SilentProductionModeSwitch } from "./SilentProductionDialogParts";
import { useSilentProductionActions } from "./useSilentProductionActions";
import { useOpenOnRequest } from "./useOpenOnRequest";
import { useSilentAdjustmentImport } from "./useSilentAdjustmentImport";
import type {
  DataToolsLocation,
  DataToolsStockItem,
  LocationInventoryRow,
  SilentProdItemRow,
  SilentProdType,
} from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

export interface SilentProductionDialogProps {
  /** Bump to open the dialog with a fresh form. */
  openRequest: number;
  locations: DataToolsLocation[];
  allStockItems: DataToolsStockItem[];
}

const emptyItemRow = (): SilentProdItemRow => ({
  stockItemId: "",
  stockItemName: "",
  quantity: "",
  rate: "",
  currentQty: 0,
});

/** Developer-only silent production / consumption tool. Owns all of its form state. */
export function SilentProductionDialog({ openRequest, locations, allStockItems }: SilentProductionDialogProps) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { open: silentProdOpen, setOpen: setSilentProdOpen, opening } = useOpenOnRequest(openRequest);
  const [silentProdType, setSilentProdType] = useState<SilentProdType>("Production");
  const [silentProdLocId, setSilentProdLocId] = useState("");
  const [silentProdItems, setSilentProdItems] = useState<SilentProdItemRow[]>([emptyItemRow()]);
  const [silentProdSearchTerm, setSilentProdSearchTerm] = useState("");
  const [silentProdApplying, setSilentProdApplying] = useState(false);
  const [silentProdDone, setSilentProdDone] = useState(0);
  const [silentImportMode, setSilentImportMode] = useState(false);

  const { data: silentLocInventory = [], isLoading: silentLocInventoryLoading } = useQuery<LocationInventoryRow[]>({
    queryKey: ["/api/inventory-by-location", silentProdLocId],
    queryFn: async () => {
      if (!silentProdLocId) return [];
      const res = await fetch(`/api/inventory-by-location/${silentProdLocId}`, { credentials: "include" });
      if (!res.ok) throw new Error(settingsDataToolsText("settings-data-tools.failed"));
      return res.json();
    },
    enabled: !!silentProdLocId && silentProdOpen,
  });

  const silentImport = useSilentAdjustmentImport({
    locationId: silentProdLocId,
    locations,
    stockItems: allStockItems,
    locationInventory: silentLocInventory,
    setApplying: setSilentProdApplying,
    onApplied: (appliedCount) => {
      setSilentProdDone(appliedCount);
      setSilentImportMode(false);
    },
  });
  const {
    preview: silentImportPreview,
    setPreview: setSilentImportPreview,
    isLoading: silentImportLoading,
    fileRef: silentImportFileRef,
    downloadTemplate: downloadSilentTemplate,
    handleFile: handleSilentImportFile,
    exportExcel: exportSilentExcel,
    exportPdf: exportSilentPDF,
  } = silentImport;

  const applied = silentProdDone > 0;
  const actions = useSilentProductionActions({
    applied,
    importMode: silentImportMode,
    importPreview: silentImportPreview,
    applyImport: silentImport.apply,
    manual: {
      locationId: silentProdLocId,
      type: silentProdType,
      items: silentProdItems,
      setApplying: setSilentProdApplying,
      onApplied: setSilentProdDone,
    },
  });
  const form = useForm();

  if (opening) {
    setSilentProdType("Production");
    setSilentProdLocId("");
    setSilentProdItems([emptyItemRow()]);
    setSilentProdSearchTerm("");
    setSilentProdDone(0);
    setSilentImportMode(false);
    setSilentImportPreview([]);
  }

  return (
    <FormDialog
      open={silentProdOpen}
      onOpenChange={(open) => {
        if (!open) setSilentProdSearchTerm("");
        setSilentProdOpen(open);
      }}
      form={form}
      confirmDiscard={false}
      pending={silentProdApplying}
      title={t("settings-data-tools.silentProductionConsumption")}
      description={t("settings-data-tools.adjustsInventoryDirectlyWithou")}
      contentClassName="max-w-2xl max-h-[85vh] overflow-y-auto"
      {...actions}
    >
      {applied ? (
        <div className="flex items-center gap-2 text-success-soft-foreground">
          <Check className="h-5 w-5" />
          <p className="font-semibold">{tNode("settings-data-tools.appliedItemSSilently", { silentProdDone })}</p>
        </div>
      ) : (
        <div className="space-y-4" onKeyDown={ignoreEnterInFields}>
          <SilentProductionModeSwitch
            silentImportMode={silentImportMode}
            setSilentImportMode={setSilentImportMode}
            setSilentImportPreview={setSilentImportPreview}
          />

          <div className="space-y-1">
            <Label htmlFor="silent-prod-location">{t("settings-data-tools.location")}</Label>
            <Select value={silentProdLocId} onValueChange={setSilentProdLocId}>
              <SelectTrigger id="silent-prod-location" data-testid="select-silent-prod-location">
                <SelectValue placeholder={t("settings-data-tools.selectLocation")} />
              </SelectTrigger>
              <SelectContent>
                {locations.map((location) => (
                  <SelectItem key={location.id} value={String(location.id)}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!silentImportMode ? (
            <SilentProductionDialogSection
              allStockItems={allStockItems}
              setSilentProdItems={setSilentProdItems}
              setSilentProdSearchTerm={setSilentProdSearchTerm}
              setSilentProdType={setSilentProdType}
              silentLocInventory={silentLocInventory}
              silentLocInventoryLoading={silentLocInventoryLoading}
              silentProdItems={silentProdItems}
              silentProdLocId={silentProdLocId}
              silentProdSearchTerm={silentProdSearchTerm}
              silentProdType={silentProdType}
            />
          ) : (
            <div className="space-y-3">
              <SilentImportHint />

              {silentImportPreview.length === 0 ? (
                <SilentImportUpload
                  locationId={silentProdLocId}
                  isLoading={silentImportLoading}
                  fileRef={silentImportFileRef}
                  onDownloadTemplate={() => void downloadSilentTemplate()}
                  onFile={(file) => void handleSilentImportFile(file)}
                />
              ) : (
                <SilentProductionDialogContent
                  exportSilentExcel={exportSilentExcel}
                  exportSilentPDF={exportSilentPDF}
                  setSilentImportPreview={setSilentImportPreview}
                  silentImportFileRef={silentImportFileRef}
                  silentImportPreview={silentImportPreview}
                />
              )}
            </div>
          )}
        </div>
      )}
    </FormDialog>
  );
}
