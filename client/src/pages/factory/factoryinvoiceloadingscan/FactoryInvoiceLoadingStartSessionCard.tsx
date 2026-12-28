import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryInvoiceLoadingScan.tsx to keep that module under the source-size cap.
import type { LineSummary } from "@/pages/factory/factoryinvoiceloadingscan/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable } from "@/components/ui/data-table";

import { CheckCircle, Play } from "lucide-react";
import { useFactoryInvoiceLoadingScanState } from "./useFactoryInvoiceLoadingScanState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
import { formatCount } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

const ARTICLE_CODE_COLUMN: DataTableColumn<LineSummary> = {
  id: "articleCode",
  header: <FactoryLoadingMessage k="factory-loading.articleCode" />,
  className: "font-mono text-xs",
  cell: (line) => line.articleCode,
};

const INVOICE_QTY_TO_LOADED_COLUMNS: DataTableColumn<LineSummary>[] = [
  {
    id: "invoiceQty",
    header: <FactoryLoadingMessage k="factory-loading.invoiceQty" />,
    align: "end",
    className: "text-sm",
    cell: (line) => line.invoiceQty,
    total: (rows) => formatCount(sumRows(rows, (line) => line.invoiceQty)),
  },
  {
    id: "loaded",
    header: <FactoryLoadingMessage k="factory-loading.loaded" />,
    align: "end",
    className: "text-sm text-success-soft-foreground",
    cell: (line) => line.alreadyLoaded,
    total: (rows) => formatCount(sumRows(rows, (line) => line.alreadyLoaded)),
  },
];

const REMAINING_COLUMN: DataTableColumn<LineSummary> = {
  id: "remaining",
  header: <FactoryLoadingMessage k="factory-loading.remaining" />,
  align: "end",
  className: "text-sm font-bold text-warning-soft-foreground",
  cell: (line) => line.remaining,
  total: (rows) => formatCount(sumRows(rows, (line) => line.remaining)),
};

export function FactoryInvoiceLoadingScanCardSection({
  activeSessionId,
  doneLineCount,
  pendingLines,
  setBaleRefLine,
}: Pick<
  ReturnType<typeof useFactoryInvoiceLoadingScanState>,
  "activeSessionId" | "doneLineCount" | "pendingLines" | "setBaleRefLine"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium">{t("factory-loading.remainingLines")}</CardTitle>
          {doneLineCount > 0 && (
            <span className="flex items-center gap-1 text-xs text-success-soft-foreground font-medium">
              <CheckCircle className="h-3.5 w-3.5" />
              {tNode("factory-loading.linesFullyLoaded", { count: Number(doneLineCount), doneLineCount })}
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {pendingLines.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-6 text-success-soft-foreground">
            <CheckCircle className="h-5 w-5" />
            <span className="font-medium text-sm">{t("factory-loading.allLinesFullyLoaded")}</span>
          </div>
        ) : (
          <div className="table-responsive">
            <DataTable
              columns={[
                ARTICLE_CODE_COLUMN,
                {
                  id: "product",
                  header: t("factory-loading.product"),
                  className: "text-sm",
                  cell: (line) => (
                    <button
                      className="text-start hover-elevate rounded-md px-1 -mx-1 py-0.5 font-medium underline-offset-2 hover:underline"
                      onClick={() => setBaleRefLine({ code: line.articleCode, name: line.productName })}
                      data-testid={`button-scan-bale-refs-${line.lineId}`}
                      title={t("factory-loading.clickToSeeAll")}
                    >
                      {line.productName}
                    </button>
                  ),
                },
                ...INVOICE_QTY_TO_LOADED_COLUMNS,
                Boolean(activeSessionId) && {
                  id: "thisSession",
                  header: t("factory-loading.thisSession"),
                  align: "end",
                  className: "text-sm text-blue-700 dark:text-blue-400",
                  cell: (line) => line.currentSessionLoaded,
                  total: (rows) => formatCount(sumRows(rows, (line) => line.currentSessionLoaded)),
                },
                REMAINING_COLUMN,
              ]}
              rows={pendingLines}
              rowKey={(line) => line.lineId}
              rowProps={(line) => ({ "data-testid": `row-line-${line.lineId}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function FactoryInvoiceLoadingStartSessionCard({
  autosaveForm,
  createSessionMutation,
  driverName,
  notes,
  setDriverName,
  setNotes,
  setShowStartForm,
  setTruckNo,
  showStartForm,
  truckNo,
}: Pick<
  ReturnType<typeof useFactoryInvoiceLoadingScanState>,
  | "autosaveForm"
  | "createSessionMutation"
  | "driverName"
  | "notes"
  | "setDriverName"
  | "setNotes"
  | "setShowStartForm"
  | "setTruckNo"
  | "showStartForm"
  | "truckNo"
>) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Card>
      <CardHeader className="pb-2">
        <StartNewLoadingSessionSection showStartForm={showStartForm} setShowStartForm={setShowStartForm} />
      </CardHeader>
      {showStartForm && (
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="input-truck-no">{t("factory-loading.truckNo")}</Label>
              <Input
                id="input-truck-no"
                placeholder={t("factory-loading.eGAbc1234")}
                value={truckNo}
                onChange={(e) => {
                  setTruckNo(e.target.value);
                  autosaveForm({ truckNo: e.target.value });
                }}
                data-testid="input-truck-no"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="input-driver-name">{t("factory-loading.driverName2")}</Label>
              <Input
                id="input-driver-name"
                placeholder={t("factory-loading.driverSName")}
                value={driverName}
                onChange={(e) => {
                  setDriverName(e.target.value);
                  autosaveForm({ driverName: e.target.value });
                }}
                data-testid="input-driver-name"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="input-notes">{t("factory-loading.notes")}</Label>
            <Textarea
              id="input-notes"
              placeholder={t("factory-loading.optionalNotes")}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                autosaveForm({ notes: e.target.value });
              }}
              data-testid="input-notes"
              className="resize-none"
              rows={2}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => createSessionMutation.mutate()}
              disabled={createSessionMutation.isPending}
              data-testid="button-create-session"
            >
              <Play className="h-4 w-4 me-1" />
              {createSessionMutation.isPending ? t("factory-loading.starting") : t("factory-loading.startSession")}
            </Button>
            <Button variant="ghost" onClick={() => setShowStartForm(false)} data-testid="button-cancel-start-form">
              {t("factory-loading.cancel")}
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}

function StartNewLoadingSessionSection({
  showStartForm,
  setShowStartForm,
}: {
  showStartForm: boolean;
  setShowStartForm: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-center justify-between gap-2">
      <CardTitle className="text-sm font-medium">{t("factory-loading.startNewLoadingSession")}</CardTitle>
      {!showStartForm && (
        <Button size="sm" onClick={() => setShowStartForm(true)} data-testid="button-show-start-form">
          <Play className="h-4 w-4 me-1" />
          {t("factory-loading.startLoading")}
        </Button>
      )}
    </div>
  );
}
