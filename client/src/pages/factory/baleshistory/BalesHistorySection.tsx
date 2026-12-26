// Extracted from ./BalesHistory.tsx to keep that module under the source-size cap.
import { ChevronDown, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SingleDateNavigation } from "@/components/ui/single-date-navigation";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LabelPrintSettings } from "@/components/LabelPrintSettings";
import { exportFileName } from "@/lib/exportFile";
import { useBalesHistoryState } from "./useBalesHistoryState";
import { SearchField } from "@/components/ui/search-field";
import {
  DATE_FILTER_INPUT,
  NAMES_FILE_INPUT,
  NEXT_DATE_BUTTON,
  PREV_DATE_BUTTON,
  REIMPORT_FILE_INPUT,
  STATUS_FILTER_TRIGGER,
} from "./balesHistoryA11y";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
export function BalesHistorySection({
  bulkUpdateNamesMutation,
  canChangeExistingRecords,
  dateFilter,
  scopeKey,
  downloadExport,
  importingNames,
  namesFileRef,
  reimportFileRef,
  reimportMutation,
  reimporting,
  searchTerm,
  setDateFilter,
  setImportingNames,
  setReimporting,
  setSearchTerm,
  setStatusFilter,
  statusFilter,
}: Pick<
  ReturnType<typeof useBalesHistoryState>,
  | "bulkUpdateNamesMutation"
  | "canChangeExistingRecords"
  | "dateFilter"
  | "downloadExport"
  | "importingNames"
  | "namesFileRef"
  | "reimportFileRef"
  | "reimportMutation"
  | "reimporting"
  | "searchTerm"
  | "setDateFilter"
  | "setImportingNames"
  | "setReimporting"
  | "setSearchTerm"
  | "setStatusFilter"
  | "statusFilter"
> & { scopeKey: string }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="bales-modern-toolbar">
      <SearchField
        value={searchTerm}
        onValueChange={setSearchTerm}
        placeholder={t("factory-stock.searchByItemName")}
        wrapperClassName="bales-modern-search flex-1 min-w-[180px]"
        className="text-sm"
        data-testid="input-bales-search"
      />
      <div className="flex max-w-full flex-wrap items-center gap-1">
        <SingleDateNavigation
          date={dateFilter}
          onChange={setDateFilter}
          scopeKey={scopeKey}
          previousTestId={PREV_DATE_BUTTON["data-testid"]}
          nextTestId={NEXT_DATE_BUTTON["data-testid"]}
        >
          <Input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="bales-modern-date-input w-[140px] h-8 text-sm"
            {...DATE_FILTER_INPUT}
          />
        </SingleDateNavigation>
        {dateFilter && (
          <Button variant="ghost" size="sm" onClick={() => setDateFilter("")} data-testid="button-clear-date">
            {t("factory-stock.clear")}
          </Button>
        )}
      </div>
      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger className="w-[150px] h-8 text-sm" {...STATUS_FILTER_TRIGGER}>
          <SelectValue placeholder={t("factory-stock.allStatus")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("factory-stock.allStatus")}</SelectItem>
          <SelectItem value="PENDING_PRESSING">{t("factory-stock.pendingPressing")}</SelectItem>
          <SelectItem value="LABEL_PRINTED">{t("factory-stock.labelPrinted")}</SelectItem>
          <SelectItem value="PRESSED">{t("factory-stock.pressed")}</SelectItem>
          <SelectItem value="FINALIZED">{t("factory-stock.finalized")}</SelectItem>
          <SelectItem value="IN_STOCK">{t("factory-stock.inStock")}</SelectItem>
          <SelectItem value="LOST">{t("factory-stock.lost")}</SelectItem>
          <SelectItem value="RESERVED">{t("factory-stock.reserved")}</SelectItem>
          <SelectItem value="SOLD">{t("factory-stock.sold")}</SelectItem>
          <SelectItem value="REPACKED">{t("factory-stock.repacked")}</SelectItem>
        </SelectContent>
      </Select>
      <LabelPrintSettings />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" data-testid="button-tools-menu">
            {t("factory-stock.tools")}
            <ChevronDown className="h-3.5 w-3.5 ms-1.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t("factory-stock.exportImport")}</DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => {
              const exportDate = dateFilter || toIsoLocalDate(new Date());
              void downloadExport(
                `/api/factory/bales/export-full.xlsx?date=${exportDate}`,
                exportFileName("bales", "xlsx", { date: exportDate })
              );
            }}
            data-testid="button-export-bales-full"
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {tNode("factory-stock.exportExcelBales", { dateFilter: dateFilter || t("factory-stock.today") })}
          </DropdownMenuItem>
          {canChangeExistingRecords && (
            <DropdownMenuItem
              onClick={() => reimportFileRef.current?.click()}
              disabled={reimportMutation.isPending || reimporting}
              data-testid="button-reimport-bales"
            >
              <Upload className="h-4 w-4 me-2" />
              {reimportMutation.isPending ? t("factory-stock.reimporting") : t("factory-stock.reimportBales")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <ExportExcelNamesSection downloadExport={downloadExport} />
          {canChangeExistingRecords && (
            <DropdownMenuItem
              onClick={() => namesFileRef.current?.click()}
              disabled={bulkUpdateNamesMutation.isPending || importingNames}
              data-testid="button-import-bale-names"
            >
              <Upload className="h-4 w-4 me-2" />
              {bulkUpdateNamesMutation.isPending ? t("factory-stock.importing") : t("factory-stock.importNames")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={reimportFileRef}
        type="file"
        accept=".xlsx"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setReimporting(true);
            reimportMutation.mutate(file);
            e.target.value = "";
          }
        }}
        {...REIMPORT_FILE_INPUT}
      />
      <input
        ref={namesFileRef}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setImportingNames(true);
            bulkUpdateNamesMutation.mutate(file);
            e.target.value = "";
          }
        }}
        {...NAMES_FILE_INPUT}
      />
    </div>
  );
}

export function BalesHistoryRemovalAuthFields({
  authError,
  setAuthError,
  setSupervisorPassword,
  setSupervisorUsername,
  supervisorPassword,
  supervisorUsername,
}: Pick<
  ReturnType<typeof useBalesHistoryState>,
  | "authError"
  | "setAuthError"
  | "setSupervisorPassword"
  | "setSupervisorUsername"
  | "supervisorPassword"
  | "supervisorUsername"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm text-muted-foreground mb-1">{t("factory-stock.supervisorUsername")}</p>
        <Input
          value={supervisorUsername}
          onChange={(e) => {
            setSupervisorUsername(e.target.value);
            setAuthError("");
          }}
          placeholder={t("factory-stock.enterSupervisorUsername")}
          data-testid="input-supervisor-username"
        />
      </div>
      <div>
        <p className="text-sm text-muted-foreground mb-1">{t("factory-stock.supervisorPassword")}</p>
        <Input
          type="password"
          value={supervisorPassword}
          onChange={(e) => {
            setSupervisorPassword(e.target.value);
            setAuthError("");
          }}
          placeholder={t("factory-stock.enterSupervisorPassword")}
          data-testid="input-supervisor-password"
        />
      </div>
      {authError && (
        <div className="flex items-center gap-2 text-destructive text-sm">
          <XCircle className="h-4 w-4" />
          {authError}
        </div>
      )}
    </div>
  );
}

function ExportExcelNamesSection({
  downloadExport,
}: {
  downloadExport: (url: string, fileName: string) => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <DropdownMenuItem
      onClick={() => void downloadExport("/api/factory/bales/export-names.xlsx", exportFileName("bale names", "xlsx"))}
      data-testid="button-export-bale-names"
    >
      <FileSpreadsheet className="h-4 w-4 me-2" />
      {t("factory-stock.exportExcelNames")}
    </DropdownMenuItem>
  );
}
