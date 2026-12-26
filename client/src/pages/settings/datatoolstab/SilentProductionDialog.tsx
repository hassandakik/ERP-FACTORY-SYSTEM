import type { SilentImportRow } from "./types";
import { useState, type RefObject, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Check, FileDown, FileSpreadsheet, Upload } from "lucide-react";
import { SilentProductionDialogSection } from "./SilentProductionDialogSection";
import { SilentProductionDialogContent } from "./SilentProductionDialogContent";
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

/** Manual entry or Excel import. */
function SilentProductionModeSwitch({
  silentImportMode,
  setSilentImportMode,
  setSilentImportPreview,
}: {
  silentImportMode: boolean;
  setSilentImportMode: Dispatch<SetStateAction<boolean>>;
  setSilentImportPreview: (rows: SilentImportRow[]) => void;
}) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="flex gap-2 border-b pb-3">
      <Button
        variant={!silentImportMode ? "default" : "outline"}
        size="sm"
        onClick={() => {
          setSilentImportMode(false);
          setSilentImportPreview([]);
        }}
        data-testid="button-mode-manual"
      >
        {t("settings-data-tools.manualEntry")}
      </Button>
      <Button
        variant={silentImportMode ? "default" : "outline"}
        size="sm"
        onClick={() => setSilentImportMode(true)}
        data-testid="button-mode-import"
      >
        <FileSpreadsheet className="h-3.5 w-3.5 me-1" />
        {t("settings-data-tools.importFromExcel")}
      </Button>
    </div>
  );
}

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
    apply: applySilentImport,
  } = silentImport;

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
    <Dialog
      open={silentProdOpen}
      onOpenChange={(open) => {
        if (!silentProdApplying) {
          if (!open) setSilentProdSearchTerm("");
          setSilentProdOpen(open);
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("settings-data-tools.silentProductionConsumption")}</DialogTitle>
          <DialogDescription>{t("settings-data-tools.adjustsInventoryDirectlyWithou")}</DialogDescription>
        </DialogHeader>

        {silentProdDone > 0 ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-success-soft-foreground">
              <Check className="h-5 w-5" />
              <p className="font-semibold">{tNode("settings-data-tools.appliedItemSSilently", { silentProdDone })}</p>
            </div>
            <Button variant="outline" onClick={() => setSilentProdOpen(false)} data-testid="button-silent-prod-close">
              {t("settings-data-tools.close")}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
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
                setSilentProdApplying={setSilentProdApplying}
                setSilentProdDone={setSilentProdDone}
                setSilentProdItems={setSilentProdItems}
                setSilentProdOpen={setSilentProdOpen}
                setSilentProdSearchTerm={setSilentProdSearchTerm}
                setSilentProdType={setSilentProdType}
                silentLocInventory={silentLocInventory}
                silentLocInventoryLoading={silentLocInventoryLoading}
                silentProdApplying={silentProdApplying}
                silentProdItems={silentProdItems}
                silentProdLocId={silentProdLocId}
                silentProdSearchTerm={silentProdSearchTerm}
                silentProdType={silentProdType}
              />
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {tNode("settings-data-tools.uploadAnExcelFile2", {
                    strong: <strong>{t("settings-data-tools.code")}</strong>,
                    strong2: <strong>{t("settings-data-tools.name")}</strong>,
                    strong3: <strong>{t("settings-data-tools.qtyChange")}</strong>,
                    strong4: <strong>{t("settings-data-tools.rate")}</strong>,
                  })}
                </p>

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
                    applySilentImport={applySilentImport}
                    exportSilentExcel={exportSilentExcel}
                    exportSilentPDF={exportSilentPDF}
                    setSilentImportPreview={setSilentImportPreview}
                    setSilentProdOpen={setSilentProdOpen}
                    silentImportFileRef={silentImportFileRef}
                    silentImportPreview={silentImportPreview}
                    silentProdApplying={silentProdApplying}
                    silentProdLocId={silentProdLocId}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Template download and the Excel drop zone; a file is taken only once a location is chosen. */
function SilentImportUpload({
  locationId,
  isLoading,
  fileRef,
  onDownloadTemplate,
  onFile,
}: {
  locationId: string;
  isLoading: boolean;
  fileRef: RefObject<HTMLInputElement | null>;
  onDownloadTemplate: () => void;
  onFile: (file: File) => void;
}) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" onClick={onDownloadTemplate} data-testid="button-download-silent-template">
        <FileDown className="h-4 w-4 me-1" />
        {t("settings-data-tools.downloadTemplate")}
      </Button>
      <label
        className="flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-md p-8 cursor-pointer hover-elevate text-muted-foreground"
        data-testid="label-silent-import-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!locationId) {
            toast({ title: t("settings-data-tools.selectALocationFirst"), variant: "destructive" });
            return;
          }
          const file = event.dataTransfer.files[0];
          if (file) onFile(file);
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          data-testid="input-silent-import-file"
          onChange={(event) => {
            if (!locationId) {
              toast({ title: t("settings-data-tools.selectALocationFirst"), variant: "destructive" });
              return;
            }
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = "";
          }}
        />
        <Upload className="h-8 w-8 opacity-40" />
        <span className="text-sm font-medium">
          {isLoading ? t("settings-data-tools.parsing") : t("settings-data-tools.clickOrDragDrop")}
        </span>
        <span className="text-xs">{t("settings-data-tools.xlsxXlsSelectA")}</span>
      </label>
    </div>
  );
}
