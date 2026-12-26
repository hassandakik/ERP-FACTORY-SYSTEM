import type { RelabelSession } from "@/pages/factory/factorybalerelabeling/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { Redirect } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import { RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import type { Step } from "./types";
import { EmptyState } from "@/components/ui/page-state";
import { useFactoryBaleRelabelingState2 } from "./useFactoryBaleRelabelingState2";
import { FactoryBaleRelabelingSection } from "./FactoryBaleRelabelingSection";
import { FactoryBaleRelabelingCardSection } from "./FactoryBaleRelabelingCardSection";
import { FactoryBaleRelabelingToolbar } from "./FactoryBaleRelabelingToolbar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

const FILE_TO_INVALID_COLUMNS: DataTableColumn<RelabelSession>[] = [
  {
    id: "file",
    header: <FactoryStockMessage k="factory-stock.file" />,
    className: "text-sm text-muted-foreground truncate max-w-40",
    cell: (s) => s.uploadedFilename || "—",
  },
  {
    id: "format",
    header: <FactoryStockMessage k="factory-stock.format" />,
    cell: (s) => (
      <Badge variant="secondary" className="text-xs">
        {s.printFormat}
      </Badge>
    ),
  },
  {
    id: "total",
    header: <FactoryStockMessage k="factory-stock.total2" />,
    className: "text-sm",
    cell: (s) => s.totalRows,
  },
  {
    id: "valid",
    header: <FactoryStockMessage k="factory-stock.valid" />,
    className: "text-sm text-success-soft-foreground",
    cell: (s) => s.validRows,
  },
  {
    id: "invalid",
    header: <FactoryStockMessage k="factory-stock.invalid" />,
    className: "text-sm text-destructive",
    cell: (s) => s.invalidRows,
  },
];

export default function FactoryBaleRelabeling() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    applyMutation,
    applyResult,
    colors,
    designColor,
    fileName,
    fileRef,
    formatDisplayDate,
    handleFileSelect,
    handlePrint,
    handleReset,
    invalidRows,
    navigate,
    parseError,
    parsedRows,
    printFormatLabel,
    printFormats,
    sessions,
    setDesignColor,
    setShowHistory,
    setShowLabelPreview,
    showHistory,
    showLabelPreview,
    showRelabeling,
    showWipersReEntry,
    step,
    toggleFormat,
    validRows,
    validateMutation,
    validationResults,
  } = useFactoryBaleRelabelingState2();

  if (!showRelabeling && showWipersReEntry) {
    return <Redirect replace to="/factory/bale-relabeling/wipers-re-entry" />;
  }
  if (!showRelabeling) {
    return <div className="p-6 text-sm text-muted-foreground">{t("factory-stock.noBaleRelabelingTabs")}</div>;
  }

  return (
    <div className="flex h-full min-w-0 flex-col" data-testid="factory-bale-relabeling-page">
      {/* Sub-nav tabs */}
      <TabsList aria-label={t("factory-stock.baleRelabelingSections")} className="shrink-0 px-3 pt-3 sm:px-6 sm:pt-4">
        <PillTabButton selected data-testid="tab-relabeling">
          {t("factory-stock.baleRelabeling")}
        </PillTabButton>
        {showWipersReEntry && (
          <PillTabButton
            selected={false}
            onClick={() => navigate("/factory/bale-relabeling/wipers-re-entry")}
            data-testid="tab-wipers-re-entry"
          >
            {t("factory-stock.wipersReEntryBy")}
          </PillTabButton>
        )}
      </TabsList>

      <div className="flex-1 min-w-0 space-y-4 overflow-y-auto p-3 sm:space-y-6 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <PageHeader title={t("factory-stock.baleRelabeling")} subtitle={t("factory-stock.importBalesFromExcel")} />
          </div>
          {step !== "upload" && (
            <Button
              variant="outline"
              onClick={handleReset}
              className="w-full sm:w-auto"
              data-testid="button-start-over"
            >
              <RefreshCw className="h-4 w-4 me-2" /> {t("factory-stock.startOver")}
            </Button>
          )}
        </div>

        {/* Progress indicator */}
        <div className="-mx-1 overflow-x-auto px-1 pb-1 overscroll-x-contain" data-testid="relabeling-progress-strip">
          <div className="flex min-w-max items-center gap-2 text-sm">
            {(["upload", "validate", "done"] as Step[]).map((s, i) => (
              <div key={s} className="flex shrink-0 items-center gap-2">
                <div
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${step === s ? "bg-primary text-primary-foreground border-primary" : step > s || (step === "done" && s !== "done") ? "bg-muted text-muted-foreground border-muted" : "text-muted-foreground border-muted"}`}
                >
                  <span>{i + 1}</span>
                  <span>
                    {s === "upload"
                      ? t("factory-stock.upload")
                      : s === "validate"
                        ? t("factory-stock.validate")
                        : t("factory-stock.applyPrint")}
                  </span>
                </div>
                {i < 2 && <div className="h-px w-4 bg-muted-foreground/30" />}
              </div>
            ))}
          </div>
        </div>

        {/* ── STEP 1: Upload ── */}
        {step === "upload" && (
          <FactoryBaleRelabelingCardSection
            fileName={fileName}
            fileRef={fileRef}
            handleFileSelect={handleFileSelect}
            parseError={parseError}
            parsedRows={parsedRows}
            validateMutation={validateMutation}
          />
        )}

        {/* ── STEP 2: Validate ── */}
        {step === "validate" && (
          <FactoryBaleRelabelingSection
            applyMutation={applyMutation}
            colors={colors}
            designColor={designColor}
            fileName={fileName}
            handleReset={handleReset}
            invalidRows={invalidRows}
            printFormats={printFormats}
            setDesignColor={setDesignColor}
            toggleFormat={toggleFormat}
            validRows={validRows}
            validationResults={validationResults}
          />
        )}

        {/* ── STEP 3: Done ── */}
        {step === "done" && applyResult && (
          <FactoryBaleRelabelingToolbar
            applyResult={applyResult}
            printFormatLabel={printFormatLabel}
            handlePrint={handlePrint}
            setShowLabelPreview={setShowLabelPreview}
            showLabelPreview={showLabelPreview}
            printFormats={printFormats}
            designColor={designColor}
          />
        )}

        {/* ── History panel ── */}
        <div className="overflow-hidden rounded-md border">
          <button
            type="button"
            className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover-elevate"
            onClick={() => setShowHistory((v) => !v)}
            data-testid="button-toggle-history"
          >
            <span>{t("factory-stock.recentRelabelingSessions")}</span>
            {showHistory ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showHistory && (
            <div className="border-t px-3 pb-4 pt-2 sm:px-4">
              {sessions.length === 0 ? (
                <EmptyState title={t("factory-stock.noSessionsYet")} className="min-h-0 py-6" />
              ) : (
                <div className="max-w-full overflow-x-auto">
                  <DataTable
                    columns={[
                      {
                        id: "date",
                        header: t("factory-stock.date"),
                        className: "text-sm",
                        cell: (s) => formatDisplayDate(s.createdAt?.split("T")[0] || ""),
                      },
                      ...FILE_TO_INVALID_COLUMNS,
                    ]}
                    rows={sessions}
                    rowKey={(s) => s.id}
                    rowProps={(s) => ({ "data-testid": `row-session-${s.id}` })}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
