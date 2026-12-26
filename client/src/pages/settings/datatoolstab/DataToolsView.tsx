import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowLeftRight,
  Boxes,
  Database,
  Edit,
  FileSpreadsheet,
  Package,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { Link } from "wouter";
import { MergeStockItemsLauncher } from "./components/MergeStockItemsLauncher";
import { ReconcileOTWNamesCard } from "./components/ReconcileOTWNamesCard";
import { OffloadChargeRepairCard } from "./components/OffloadChargeRepairCard";
import { LocationCostPriceOverride } from "./components/LocationCostPriceOverride";
import type { ReactNode } from "react";
import { SectionHeading, ToolCard } from "./DataToolsViewParts";
import type { DataToolsLocation } from "./types";
import type { DataToolsAppMode } from "./useDataToolsReferenceData";
import { SectionHeading as SharedSectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsCatalog } from "@/i18n/catalog/settings";

export interface DataToolsViewProps {
  selectedCompany: { name: string } | null;
  appMode: DataToolsAppMode;
  canManageData: boolean;
  isDeveloperWorkspace: boolean;
  locations: DataToolsLocation[];
  stockLocationId: string;
  onStockLocationChange: (locationId: string) => void;
  onOpenStockImport: () => void;
  onOpenSilentTransfer: () => void;
  onOpenSilentProduction: () => void;
  onOpenBulkRename: () => void;
  /** The tool dialogs, rendered at the end of the page. */
  children?: ReactNode;
}

export function DataToolsView({
  selectedCompany,
  appMode,
  canManageData,
  isDeveloperWorkspace,
  locations,
  stockLocationId,
  onStockLocationChange,
  onOpenStockImport,
  onOpenSilentTransfer,
  onOpenSilentProduction,
  onOpenBulkRename,
  children,
}: DataToolsViewProps) {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  if (!selectedCompany) {
    return (
      <Card className="border-dashed bg-muted/20">
        <CardContent className="flex items-center gap-4 p-8">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t("settings.selectCompany")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("settings.chooseCompanyAccess")}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const workspaceLabel = appMode === "factory" ? t("settings.factoryWorkspace") : t("settings.erpWorkspace");

  const renderLocations = () => (
    <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3 sm:min-w-[330px]">
      <div className="rounded-xl border border-border/60 bg-background/70 p-3">
        <p className="text-2xl font-semibold tabular-nums">{locations.length}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("settings.locations")}</p>
      </div>
      <div className="rounded-xl border border-border/60 bg-background/70 p-3">
        <p className="text-2xl font-semibold tabular-nums">
          {canManageData ? t("settings.full") : t("settings.standard")}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{t("settings.accessLevel")}</p>
      </div>
      <div className="rounded-xl border border-border/60 bg-background/70 p-3">
        <p className="text-2xl font-semibold tabular-nums">{appMode === "factory" ? t("settings.factory") : "ERP"}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("settings.mode")}</p>
      </div>
    </div>
  );
  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-2xl border border-primary/15 bg-card p-5 shadow-xs sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-20 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                <Database className="h-5 w-5" />
              </div>
              <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
                {workspaceLabel}
              </Badge>
            </div>
            <div>
              <SharedSectionHeading>{t("settings.dataTools")}</SharedSectionHeading>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                {tNode("settings.practicalTools", {
                  name: <span className="font-medium text-foreground">{selectedCompany.name}</span>,
                })}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />
              {t("settings.accessActions")}
            </div>
          </div>
          {renderLocations()}
        </div>
      </header>

      {appMode === "factory" && <DataToolsIntro />}

      <section className="space-y-4">
        <SectionHeading
          icon={Boxes}
          title={t("settings.importInventory")}
          description={t("settings.bringInventoryMove")}
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ToolCard
            icon={FileSpreadsheet}
            title={t("settings.importStock")}
            description={t("settings.bulkImportInventory")}
            action={
              <Button
                className="h-10 w-full"
                onClick={onOpenStockImport}
                disabled={!stockLocationId}
                data-testid="button-open-stock-import"
              >
                <Upload className="me-2 h-4 w-4" />
                {t("settings.importStockLabel")}
              </Button>
            }
          >
            <div className="space-y-2">
              <Label htmlFor="stock-import-location">{t("settings.selectLocation")}</Label>
              <Select value={stockLocationId} onValueChange={onStockLocationChange}>
                <SelectTrigger id="stock-import-location" data-testid="select-location-stock-import">
                  <SelectValue placeholder={t("settings.chooseLocation")} />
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
          </ToolCard>

          <ToolCard
            icon={ArrowLeftRight}
            title={t("settings.silentStockTransfer")}
            description={t("settings.moveStockBetween")}
            action={
              <Button
                variant="outline"
                className="h-10 w-full"
                onClick={onOpenSilentTransfer}
                data-testid="button-open-silent-transfer"
              >
                <ArrowLeftRight className="me-2 h-4 w-4" />
                {t("settings.openSilentTransfer")}
              </Button>
            }
          />

          {isDeveloperWorkspace && <LocationCostPriceOverride locations={locations} />}
        </div>
      </section>

      <section className="space-y-4">
        <SectionHeading icon={Sparkles} title={t("settings.operations")} description={t("settings.useFocusedTools")} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {isDeveloperWorkspace && (
            <ToolCard
              icon={Package}
              title={t("settings.silentProduction")}
              description={t("settings.directlyAdjust")}
              accent="blue"
              action={
                <Button
                  variant="outline"
                  className="h-10 w-full"
                  onClick={onOpenSilentProduction}
                  data-testid="button-open-silent-production"
                >
                  <Package className="me-2 h-4 w-4" />
                  {t("settings.openAdjustmentTool")}
                </Button>
              }
            />
          )}

          {appMode !== "factory" && canManageData && (
            <ToolCard
              icon={Edit}
              title={t("settings.bulkRenameStockItems")}
              description={t("settings.findReplaceText")}
              action={
                <Button
                  variant="outline"
                  className="h-10 w-full"
                  onClick={onOpenBulkRename}
                  data-testid="button-open-bulk-rename"
                >
                  <Edit className="me-2 h-4 w-4" />
                  {t("settings.openBulkRename")}
                </Button>
              }
            />
          )}

          {appMode !== "factory" && canManageData && <MergeStockItemsLauncher />}

          {appMode !== "factory" && canManageData && <ReconcileOTWNamesCard />}

          {appMode !== "factory" && canManageData && <OffloadChargeRepairCard />}

          {appMode === "factory" && canManageData && (
            <ToolCard
              icon={ArrowLeftRight}
              title={t("settings.mergeBaleProducts")}
              description={t("settings.combineDuplicateBale")}
              action={
                <Link href="/factory/merge-bale-products">
                  <Button variant="outline" className="h-10 w-full" data-testid="button-open-merge-products">
                    <ArrowLeftRight className="me-2 h-4 w-4" />
                    {t("settings.openMergeTool")}
                  </Button>
                </Link>
              }
            />
          )}
        </div>
      </section>

      {children}
    </div>
  );
}

function DataToolsIntro() {
  const { t } = useModuleTranslation(settingsCatalog);
  return (
    <Card className="overflow-hidden border-primary/20 bg-primary/3 shadow-xs">
      <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Upload className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{t("settings.factorySetup")}</p>
            <h3 className="mt-1 text-base font-semibold tracking-tight">{t("settings.importFactoryData")}</h3>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t("settings.importBalesRawStock")}</p>
          </div>
        </div>
        <Link href="/factory/import">
          <Button data-testid="button-go-to-import" className="w-full shrink-0 sm:w-auto">
            <Upload className="me-2 h-4 w-4" />
            {t("settings.openImportTool")}
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}
