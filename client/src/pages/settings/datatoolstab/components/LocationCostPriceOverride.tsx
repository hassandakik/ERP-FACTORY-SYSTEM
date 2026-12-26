import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import type { ApplicationMessageKey } from "@/i18n/applicationTranslations";
import type { MessageParams } from "@shared/i18n/messageFormat";
import type { DataTableColumn } from "@/components/ui/data-table";
import { AlertTriangle, CheckCircle2, FileDown, FileSpreadsheet, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";

import { useLocationCostPriceOverrideState } from "./useLocationCostPriceOverrideState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

type LocationCostPriceOverrideRow = { barcode: string; costPrice: number };

export interface DataToolsLocationOption {
  id: number | string;
  name: string;
}

interface LocationCostPriceOverrideProps {
  locations: DataToolsLocationOption[];
}

function locationCostPriceOverrideColumns({
  t,
}: {
  t: (key: ApplicationMessageKey, params?: MessageParams) => string;
}): DataTableColumn<LocationCostPriceOverrideRow>[] {
  return [
    {
      id: "settingsDatatoolsCostoverrideBarcode",
      header: t("settings.dataTools.costOverride.barcode"),
      className: "font-mono",
      cell: (row) => row.barcode,
    },
    {
      id: "settingsDatatoolsCostoverrideNewcost",
      header: t("settings.dataTools.costOverride.newCost"),
      numeric: true,
      className: "font-mono",
      cell: (row) => row.costPrice.toFixed(2),
    },
  ];
}

/** What the tool changes. */
function CostOverrideHeading() {
  const { t } = useApplicationLanguage();
  return (
    <div className="space-y-1">
      <CardTitle className="text-base tracking-tight">{t("settings.dataTools.costOverride.title")}</CardTitle>
      <CardDescription className="text-sm leading-5">
        {t("settings.dataTools.costOverride.description")}
      </CardDescription>
    </div>
  );
}

export function LocationCostPriceOverride({ locations }: LocationCostPriceOverrideProps) {
  const { t: mt } = useModuleTranslation(settingsDataToolsCatalog);
  const {
    t,
    locationId,
    setLocationId,
    setOpen,
    open,
    file,
    preview,
    errors,
    isImporting,
    isComplete,
    resetDialog,
    downloadTemplate,
    handleFileChange,
    applyImport,
  } = useLocationCostPriceOverrideState();

  return (
    <>
      <Card className="group flex h-full flex-col overflow-hidden border-warning-soft-border bg-card/80 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-warning-soft-border hover:shadow-md">
        <CardHeader className="space-y-3 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-warning-soft-border bg-warning-soft text-warning-soft-foreground">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <Badge variant="warning" className="border">
              {mt("settings-data-tools.developer")}
            </Badge>
          </div>
          <CostOverrideHeading />
        </CardHeader>
        <CardContent className="mt-auto space-y-4 pt-1">
          <div className="space-y-2">
            <Label htmlFor="cost-price-location">{t("settings.dataTools.costOverride.selectLocation")}</Label>
            <Select value={locationId} onValueChange={setLocationId}>
              <SelectTrigger id="cost-price-location" data-testid="select-location-cost-price-import">
                <SelectValue placeholder={t("settings.dataTools.costOverride.chooseLocation")} />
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
          <Button
            variant="outline"
            className="h-10 w-full"
            onClick={() => {
              resetDialog();
              setOpen(true);
            }}
            disabled={!locationId}
            data-testid="button-open-cost-price-import"
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {t("settings.dataTools.costOverride.openButton")}
          </Button>
        </CardContent>
      </Card>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!isImporting) {
            if (!nextOpen) resetDialog();
            setOpen(nextOpen);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("settings.dataTools.costOverride.title")}</DialogTitle>
            <DialogDescription>{t("settings.dataTools.costOverride.dialogDescription")}</DialogDescription>
          </DialogHeader>
          {isComplete ? (
            <div className="space-y-4">
              <Alert>
                <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
                <AlertDescription>{t("settings.dataTools.costOverride.success")}</AlertDescription>
              </Alert>
              <Button
                variant="outline"
                onClick={() => {
                  resetDialog();
                  setOpen(false);
                }}
                data-testid="button-cost-price-import-close"
              >
                {t("settings.dataTools.costOverride.close")}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <Alert className="border-warning-soft-border">
                <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />
                <AlertDescription>{t("settings.dataTools.costOverride.warning")}</AlertDescription>
              </Alert>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={voidAsync(downloadTemplate)}
                  data-testid="button-download-cost-price-template"
                >
                  <FileDown className="h-4 w-4 me-1" />
                  {t("settings.dataTools.costOverride.downloadTemplate")}
                </Button>
                {file && <span className="text-sm text-muted-foreground truncate">{file.name}</span>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="cost-price-import-file">{t("settings.dataTools.costOverride.excelFile")}</Label>
                <Input
                  id="cost-price-import-file"
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={voidAsync(handleFileChange)}
                  data-testid="input-cost-price-import-file"
                />
                <p className="text-xs text-muted-foreground">{t("settings.dataTools.costOverride.fileHint")}</p>
              </div>
              {errors.length > 0 && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    <ul className="list-disc ps-4 space-y-1">
                      {errors.map((error, index) => (
                        <li key={index}>{error}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              {preview.length > 0 && (
                <div className="border rounded-md overflow-hidden">
                  <div className="max-h-[280px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
                    <DataTable
                      columns={locationCostPriceOverrideColumns({ t })}
                      rows={preview}
                      rowKey={(row, index) => `${row.barcode}-${index}`}
                    />
                  </div>
                  <div className="border-t px-3 py-2 text-xs text-muted-foreground">
                    {preview.length} {t("settings.dataTools.costOverride.updatesReady")}
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    resetDialog();
                    setOpen(false);
                  }}
                  disabled={isImporting}
                >
                  {t("settings.dataTools.costOverride.cancel")}
                </Button>
                <Button
                  onClick={voidAsync(applyImport)}
                  disabled={isImporting || preview.length === 0 || errors.length > 0}
                  data-testid="button-apply-cost-price-import"
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="h-4 w-4 me-2 animate-spin" />
                      {t("settings.dataTools.costOverride.updating")}
                    </>
                  ) : (
                    t("settings.dataTools.costOverride.apply")
                  )}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
