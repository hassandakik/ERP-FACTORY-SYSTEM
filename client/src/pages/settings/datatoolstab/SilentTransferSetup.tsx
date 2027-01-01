// First step of SilentTransferDialog: the two locations and the Excel file.
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";
import { downloadFromUrl } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import { AlertTriangle, Download } from "lucide-react";
import type { DataToolsLocation } from "./types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

/** File heading with the template download. */
function SilentTransferTemplateRow() {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const downloadTemplate = async () => {
    try {
      await downloadFromUrl(`${API.inventory.root.path}/silent-transfer/template`, {
        fileName: "silent_transfer_template.xlsx",
      });
    } catch (error) {
      toast({
        title: t("settings-data-tools.templateDownloadFailed"),
        description: error instanceof Error ? error.message : t("settings-data-tools.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex items-center justify-between">
      <Label htmlFor="silent-transfer-file">{t("settings-data-tools.excelFile")}</Label>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={voidAsync(downloadTemplate)}
        data-testid="button-silent-transfer-template"
      >
        <Download className="h-4 w-4 me-1" />
        {t("settings-data-tools.downloadTemplate")}
      </Button>
    </div>
  );
}

function SilentLocationField({
  id,
  label,
  placeholder,
  locations,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  locations: DataToolsLocation[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} data-testid={`select-${id}`}>
          <SelectValue placeholder={placeholder} />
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
  );
}

export function SilentTransferSetup({
  locations,
  sourceId,
  onSourceChange,
  destinationId,
  onDestinationChange,
  file,
  onFileChange,
  parseError,
}: {
  locations: DataToolsLocation[];
  sourceId: string;
  onSourceChange: (id: string) => void;
  destinationId: string;
  onDestinationChange: (id: string) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
  parseError: string;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SilentLocationField
          id="silent-source"
          label={t("settings-data-tools.sourceLocation")}
          placeholder={t("settings-data-tools.fromLocation")}
          locations={locations}
          value={sourceId}
          onChange={onSourceChange}
        />
        <SilentLocationField
          id="silent-destination"
          label={t("settings-data-tools.destinationLocation")}
          placeholder={t("settings-data-tools.toLocation")}
          locations={locations.filter((location) => String(location.id) !== sourceId)}
          value={destinationId}
          onChange={onDestinationChange}
        />
      </div>

      <div className="space-y-2">
        <SilentTransferTemplateRow />
        <Input
          id="silent-transfer-file"
          type="file"
          accept=".xlsx,.xls"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
          data-testid="input-silent-transfer-file"
        />
        {file && (
          <p className="text-sm text-muted-foreground">{tNode("settings-data-tools.selected", { name: file.name })}</p>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {tNode("settings-data-tools.templateColumnsItemCode", {
          strong: <strong>{t("settings-data-tools.barcode")}</strong>,
          strong2: <strong>{t("settings-data-tools.quantity")}</strong>,
        })}
      </p>

      {parseError && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
