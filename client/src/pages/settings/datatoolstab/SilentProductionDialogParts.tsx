// Small pieces of SilentProductionDialog: the entry-mode switch and the Excel drop zone.
import type { Dispatch, RefObject, SetStateAction } from "react";
import { FileDown, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { SilentImportRow } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

/** Manual entry or Excel import. */
export function SilentProductionModeSwitch({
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
        type="button"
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
        type="button"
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

/** Template download and the Excel drop zone; a file is taken only once a location is chosen. */
export function SilentImportUpload({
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

/** Which columns the Excel file must have. */
export function SilentImportHint() {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <p className="text-sm text-muted-foreground">
      {tNode("settings-data-tools.uploadAnExcelFile2", {
        strong: <strong>{t("settings-data-tools.code")}</strong>,
        strong2: <strong>{t("settings-data-tools.name")}</strong>,
        strong3: <strong>{t("settings-data-tools.qtyChange")}</strong>,
        strong4: <strong>{t("settings-data-tools.rate")}</strong>,
      })}
    </p>
  );
}
