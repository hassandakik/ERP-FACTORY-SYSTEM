import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";

import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

import { ExportButton } from "@/components/export/ReportExportMenu";
import { accountKey, useExportAccountsSectionState } from "./useExportAccountsSectionState";
import { formatNumber } from "@/lib/format/numbers";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

type ExportAccountsState = ReturnType<typeof useExportAccountsSectionState>;

export function ExportAccountsSection() {
  const {
    selectedIds,
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    exporting,
    search,
    setSearch,
    typeLabels,
    grouped,
    sortedGroupKeys,
    toggleAccount,
    selectAll,
    clearAll,
    handleExport,
  } = useExportAccountsSectionState();

  return (
    <div className="space-y-6">
      <ExportAccountsHeading />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <AccountPicker
          selectedIds={selectedIds}
          selectAll={selectAll}
          clearAll={clearAll}
          search={search}
          setSearch={setSearch}
          sortedGroupKeys={sortedGroupKeys}
          typeLabels={typeLabels}
          grouped={grouped}
          toggleAccount={toggleAccount}
        />

        <div className="space-y-4">
          <ExportPeriodCard fromDate={fromDate} setFromDate={setFromDate} toDate={toDate} setToDate={setToDate} />

          <ExportSummaryCard
            selectedIds={selectedIds}
            fromDate={fromDate}
            toDate={toDate}
            exporting={exporting}
            handleExport={handleExport}
          />
        </div>
      </div>
    </div>
  );
}

function ExportAccountsHeading() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div>
      <SectionHeading>{t("settings-exports.exportAccounts")}</SectionHeading>
      <p className="text-sm text-muted-foreground mt-1">{t("settings-exports.selectAccountsAndAn")}</p>
    </div>
  );
}

function AccountPicker({
  selectedIds,
  selectAll,
  clearAll,
  search,
  setSearch,
  sortedGroupKeys,
  typeLabels,
  grouped,
  toggleAccount,
}: Pick<
  ExportAccountsState,
  | "selectedIds"
  | "selectAll"
  | "clearAll"
  | "search"
  | "setSearch"
  | "sortedGroupKeys"
  | "typeLabels"
  | "grouped"
  | "toggleAccount"
>) {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between flex-wrap gap-2">
          <span>{t("settings-exports.selectAccounts")}</span>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" data-testid="badge-selected-count">
              {tNode("settings-exports.selected", { size: selectedIds.size })}
            </Badge>
            <Button variant="ghost" size="sm" onClick={selectAll} data-testid="button-select-all-accounts">
              {t("settings-exports.selectAll")}
            </Button>
            <Button variant="ghost" size="sm" onClick={clearAll} data-testid="button-clear-accounts">
              {t("settings-exports.clear")}
            </Button>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <SearchField
          placeholder={t("settings-exports.searchAccounts")}
          value={search}
          onValueChange={setSearch}
          data-testid="input-account-search"
        />
        <div className="border rounded-md overflow-y-auto max-h-80 divide-y">
          {sortedGroupKeys.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">{t("settings-exports.noAccountsFound")}</p>
          )}
          {sortedGroupKeys.map((type) => (
            <div key={type}>
              <div className="text-xs font-semibold text-muted-foreground px-3 py-2 bg-muted/40 uppercase tracking-wide sticky top-0">
                {typeLabels[type] || type}
              </div>
              {grouped[type].map((acc) => (
                <label
                  key={accountKey(acc)}
                  className="flex items-center gap-3 px-3 py-2 cursor-pointer hover-elevate"
                  data-testid={`label-account-${acc.accountId}`}
                >
                  <Checkbox
                    checked={selectedIds.has(accountKey(acc))}
                    onCheckedChange={() => toggleAccount(accountKey(acc))}
                    data-testid={`checkbox-account-${acc.accountId}`}
                  />
                  <span className="text-sm flex-1">{acc.name}</span>
                  {acc.balance !== undefined && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {acc.balanceSide} {formatNumber(Math.abs(Number(acc.balance ?? 0)), { maximumFractionDigits: 2 })}
                    </span>
                  )}
                </label>
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function ExportPeriodCard({
  fromDate,
  setFromDate,
  toDate,
  setToDate,
}: Pick<ExportAccountsState, "fromDate" | "setFromDate" | "toDate" | "setToDate">) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t("settings-exports.dateRange")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <BrowseRangeNavigation
          from={fromDate}
          to={toDate}
          onChange={(from, to) => {
            setFromDate(from);
            setToDate(to);
          }}
          scopeKey="accounts-export"
          className="sm:col-span-2"
        >
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="export-from-date">{t("settings-exports.from")}</Label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                id="export-from-date"
                data-testid="input-export-from-date"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="export-to-date">{t("settings-exports.to")}</Label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                id="export-to-date"
                data-testid="input-export-to-date"
              />
            </div>
          </div>
        </BrowseRangeNavigation>
        <p className="text-xs text-muted-foreground">{t("settings-exports.leaveBlankToInclude")}</p>
      </CardContent>
    </Card>
  );
}

function ExportSummaryCard({
  selectedIds,
  fromDate,
  toDate,
  exporting,
  handleExport,
}: Pick<ExportAccountsState, "selectedIds" | "fromDate" | "toDate" | "exporting" | "handleExport">) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Card>
      <CardContent className="pt-5 space-y-3">
        <div className="space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("settings-exports.accounts")}</span>
            <span className="font-medium">{selectedIds.size}</span>
          </div>
          {fromDate && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("settings-exports.from")}</span>
              <span className="font-medium">{fromDate}</span>
            </div>
          )}
          {toDate && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("settings-exports.to")}</span>
              <span className="font-medium">{toDate}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t("settings-exports.format")}</span>
            <span className="font-medium">{t("settings-exports.excelXlsx")}</span>
          </div>
        </div>
        <ExportButton
          kind="excel"
          busy={exporting}
          className="w-full"
          onClick={voidAsync(handleExport)}
          disabled={exporting || selectedIds.size === 0}
          data-testid="button-export-accounts"
        />
      </CardContent>
    </Card>
  );
}
