// Extracted from ./WipersReEntry.tsx to keep that module under the source-size cap.
import { CodeLabel } from "@/components/CodeLabel";
import { AlertTriangle, CalendarDays, CheckSquare, ChevronDown, ChevronUp, Square, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatLabelNum } from "@/lib/labelHtml";
import { useWipersReEntryState } from "./useWipersReEntryState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

export function WipersReEntryCleanupCard({
  balesLoading,
  cleanupMutation,
  cleanupOpen,
  cleanupSelectedIds,
  cleanupTotalKg,
  currentWipersBales,
  setCleanupOpen,
  setSupervisorPassword,
  setSupervisorUsername,
  supervisorPassword,
  supervisorUsername,
  toggleCleanupSelect,
  toggleSelectAll,
}: Pick<
  ReturnType<typeof useWipersReEntryState>,
  | "balesLoading"
  | "cleanupMutation"
  | "cleanupOpen"
  | "cleanupSelectedIds"
  | "cleanupTotalKg"
  | "currentWipersBales"
  | "setCleanupOpen"
  | "setSupervisorPassword"
  | "setSupervisorUsername"
  | "supervisorPassword"
  | "supervisorUsername"
  | "toggleCleanupSelect"
  | "toggleSelectAll"
>) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const renderAlertTriangle = () =>
    cleanupSelectedIds.size > 0 && (
      <div className="border rounded-md p-4 space-y-3 bg-destructive/5">
        <p className="text-sm font-medium text-destructive flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" />
          {tNode("factory-raw.removingBalesSupervisorAuthori", { count: cleanupSelectedIds.size })}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="sup-user">{t("factory-raw.supervisorUsername")}</Label>
            <Input
              id="sup-user"
              value={supervisorUsername}
              onChange={(e) => setSupervisorUsername(e.target.value)}
              placeholder={t("factory-raw.username")}
              data-testid="input-supervisor-username"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sup-pass">{t("factory-raw.supervisorPassword")}</Label>
            <Input
              id="sup-pass"
              type="password"
              value={supervisorPassword}
              onChange={(e) => setSupervisorPassword(e.target.value)}
              placeholder={t("factory-raw.password")}
              data-testid="input-supervisor-password"
            />
          </div>
        </div>
        <Button
          variant="destructive"
          disabled={!supervisorUsername || !supervisorPassword || cleanupMutation.isPending}
          onClick={() => cleanupMutation.mutate()}
          data-testid="button-remove-selected"
        >
          <Trash2 className="h-4 w-4 me-2" />
          {cleanupMutation.isPending
            ? t("factory-raw.removing")
            : t("factory-raw.removeBales", { count: cleanupSelectedIds.size, size: String(cleanupSelectedIds.size) })}
        </Button>
      </div>
    );
  return (
    <Card>
      <CardHeader className="pb-3 cursor-pointer" onClick={() => setCleanupOpen((o) => !o)}>
        <CardTitle className="text-base flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-destructive" />
            {t("factory-raw.currentWipersStockCleanup")}
            {currentWipersBales.length > 0 && (
              <Badge variant="secondary">{tNode("factory-raw.bales2", { count: currentWipersBales.length })}</Badge>
            )}
          </span>
          {cleanupOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </CardTitle>
      </CardHeader>
      {cleanupOpen && (
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("factory-raw.useThisPanelTo")}</p>
          {balesLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : currentWipersBales.length === 0 ? (
            <div className="py-6 text-center text-muted-foreground text-sm">
              {t("factory-raw.noWipersGarbageBales")}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex gap-3">
                  <span>{tNode("factory-raw.bales2", { count: currentWipersBales.length })}</span>
                  <span>{tNode("factory-raw.kgTotal", { cleanupTotalKg: formatLabelNum(cleanupTotalKg) })}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={toggleSelectAll} data-testid="button-select-all-cleanup">
                  {cleanupSelectedIds.size === currentWipersBales.length ? (
                    <>
                      <CheckSquare className="h-4 w-4 me-1" />
                      {t("factory-raw.deselectAll")}
                    </>
                  ) : (
                    <>
                      <Square className="h-4 w-4 me-1" />
                      {t("factory-raw.selectAll2")}
                    </>
                  )}
                </Button>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <DataTable
                  rows={currentWipersBales}
                  rowKey={(bale) => bale.id}
                  onRowClick={(bale) => toggleCleanupSelect(bale.id)}
                  rowProps={(bale) => ({ "data-testid": `row-cleanup-bale-${bale.id}` })}
                  columns={cleanupColumns(cleanupSelectedIds)}
                />
              </div>
              {renderAlertTriangle()}
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}

export function WipersReEntryEntrySettings({
  activeLocations,
  entryDate,
  selectedLocationId,
  setCart,
  setEntryDate,
  setSelectedLocationId,
  workers,
}: Pick<
  ReturnType<typeof useWipersReEntryState>,
  | "activeLocations"
  | "entryDate"
  | "selectedLocationId"
  | "setCart"
  | "setEntryDate"
  | "setSelectedLocationId"
  | "workers"
>) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Card>
      <EntrySettingsHeader />
      <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="space-y-1">
          <Label htmlFor="entry-date">
            {t("factory-raw.entryDate")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id="entry-date"
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            data-testid="input-entry-date"
          />
          <p className="text-xs text-muted-foreground">{t("factory-raw.balesWillBeRecorded2")}</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="location">
            {t("factory-raw.warehouseLocation")} <span className="text-destructive">*</span>
          </Label>
          <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
            <SelectTrigger id="location" data-testid="select-location">
              <SelectValue placeholder={t("factory-raw.selectLocation")} />
            </SelectTrigger>
            <SelectContent>
              {activeLocations.map((l) => (
                <SelectItem key={l.id} value={l.id.toString()} data-testid={`option-location-${l.id}`}>
                  {l.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>{t("factory-raw.defaultWorkerOptional")}</Label>
          <Select
            value=""
            onValueChange={(workerId) => {
              const id = workerId === "none" ? null : parseInt(workerId);
              setCart((prev) => prev.map((i) => ({ ...i, finalizedBy: id })));
            }}
          >
            <SelectTrigger aria-label={t("factory-raw.defaultWorkerOptional")} data-testid="select-default-worker">
              <SelectValue placeholder={t("factory-raw.applyWorkerToAll")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("factory-raw.none2")}</SelectItem>
              {workers.map((w) => (
                <SelectItem key={w.id} value={w.id.toString()}>
                  {w.fullName || w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}

type CleanupState = ReturnType<typeof useWipersReEntryState>;

function cleanupColumns(
  cleanupSelectedIds: CleanupState["cleanupSelectedIds"]
): DataTableColumn<CleanupState["currentWipersBales"][number]>[] {
  return [
    {
      id: "select",
      header: "",
      label: factoryRawText("factory-raw.select"),
      headerClassName: "w-10",
      cell: (bale) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={cleanupSelectedIds.has(bale.id)}
            aria-label={factoryRawText("factory-raw.select5", { referenceNumber: String(bale.referenceNumber) })}
          />
        </div>
      ),
    },
    {
      id: "reference",
      header: factoryRawText("factory-raw.reference"),
      className: "font-mono text-sm",
      phone: "title",
      cell: (bale) => bale.referenceNumber,
    },
    {
      id: "product",
      header: factoryRawText("factory-raw.product"),
      className: "text-sm",
      cell: (bale) => bale.productName || bale.category || "-",
    },
    {
      id: "status",
      header: factoryRawText("factory-raw.status"),
      className: "text-sm text-muted-foreground",
      cell: (bale) => <CodeLabel code={bale.status} />,
    },
    {
      id: "weight",
      header: factoryRawText("factory-raw.weightKg"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (bale) => formatLabelNum(parseFloat(bale.weightKg || "0")),
    },
  ];
}

function EntrySettingsHeader() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <CalendarDays className="h-4 w-4" />
        {t("factory-raw.entrySettings")}
      </CardTitle>
    </CardHeader>
  );
}
