import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { AlertTriangle, CheckCircle2, XCircle, Lightbulb, BarChart3 } from "lucide-react";
import { FileDropZone, VALIDATION_TYPES, useAiValidationPageState } from "./useAiValidationPageState";
import { SummaryCard } from "./AiValidationPageSummaryCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { aiValidationPageCatalog, aiValidationPageText } from "@/i18n/catalog/ai-validation-page";

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AiValidationPage() {
  const { t: mt, tNode: mtNode } = useModuleTranslation(aiValidationPageCatalog);
  const {
    downloadCleaned,
    file1,
    file2,
    needsTwoFiles,
    result,
    runMutation,
    setFile1,
    setFile2,
    setValidationType,
    summaryCards,
    validationType,
  } = useAiValidationPageState();

  const renderSelectTrigger = () => (
    <CardContent className="flex flex-col gap-4">
      {/* Validation type */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {mt("ai-validation-page.validationType")}
        </label>
        <Select value={validationType} onValueChange={setValidationType} data-testid="select-validation-type">
          <SelectTrigger data-testid="select-validation-type-trigger">
            <SelectValue placeholder={mt("ai-validation-page.selectType")} />
          </SelectTrigger>
          <SelectContent>
            {VALIDATION_TYPES.map((t) => (
              <SelectItem key={t.value} value={t.value} data-testid={`option-${t.value}`}>
                <span>{t.label}</span>
                {!t.implemented && (
                  <span className="ms-2 text-xs text-muted-foreground">{mt("ai-validation-page.soon")}</span>
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* File 1 */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {needsTwoFiles ? mt("ai-validation-page.file1") : mt("ai-validation-page.file")}
        </label>
        <FileDropZone
          label={mt("ai-validation-page.dropOrClickTo")}
          file={file1}
          onFile={setFile1}
          testId="dropzone-file1"
        />
      </div>

      {/* File 2 — only for two-file types */}
      {needsTwoFiles && (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {mt("ai-validation-page.file2")}
          </label>
          <FileDropZone
            label={mt("ai-validation-page.dropOrClickTo")}
            file={file2}
            onFile={setFile2}
            testId="dropzone-file2"
          />
        </div>
      )}

      <Button
        onClick={() => runMutation.mutate()}
        disabled={!file1 || !validationType || runMutation.isPending}
        data-testid="button-run-validation"
        className="w-full"
      >
        {runMutation.isPending ? mt("ai-validation-page.validating") : mt("ai-validation-page.runValidation")}
      </Button>
    </CardContent>
  );
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader title={mt("ai-validation-page.aiValidationCenter")} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 sm:p-4 lg:flex-row lg:overflow-hidden">
        {/* ── Left column: config ─────────────────────────────────────── */}
        <div className="flex w-full flex-none flex-col gap-4 lg:w-72">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">{mt("ai-validation-page.validationSetup")}</CardTitle>
            </CardHeader>
            {renderSelectTrigger()}
          </Card>

          {/* Info card */}
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                {mt("ai-validation-page.uploadAnExcelOr")}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* ── Right column: results ───────────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-visible lg:overflow-y-auto">
          {!result && !runMutation.isPending && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <BarChart3 className="w-12 h-12 opacity-30" />
              <p className="text-sm">{mt("ai-validation-page.uploadAFileAnd")}</p>
            </div>
          )}

          {runMutation.isPending && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm">{mt("ai-validation-page.validating")}</p>
            </div>
          )}

          {result && !runMutation.isPending && (
            <>
              {/* Summary bar */}
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="text-sm font-semibold">{result.summary.message}</p>
                  {result.summary.codeColumn && (
                    <p className="text-xs text-muted-foreground">
                      {mtNode("ai-validation-page.codeColumn", {
                        codeColumn: <span className="font-mono">{result.summary.codeColumn}</span>,
                      })}
                    </p>
                  )}
                  {result.summary.nameColumn && (
                    <p className="text-xs text-muted-foreground">
                      {mtNode("ai-validation-page.nameColumn", {
                        nameColumn: <span className="font-mono">{result.summary.nameColumn}</span>,
                      })}
                    </p>
                  )}
                </div>
                {result.cleanedExcel && (
                  <ExportButton
                    kind="excel"
                    label={mt("ai-validation-page.exportExcelCleaned")}
                    size="sm"
                    onClick={downloadCleaned}
                    data-testid="button-download-cleaned"
                  />
                )}
              </div>

              {/* Summary cards */}
              {summaryCards().length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {summaryCards().map((card) => (
                    <SummaryCard key={card.label} {...card} />
                  ))}
                </div>
              )}

              {/* Errors */}
              {result.errors.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-destructive" />
                      {mt("ai-validation-page.errors")}
                      <Badge variant="destructive" data-testid="badge-error-count">
                        {result.errors.length}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <DataTable
                      wrapperClassName="rounded-none border-0"
                      emptyMessage=""
                      rows={result.errors}
                      rowKey={(_issue, i) => i}
                      rowProps={(_issue, i) => ({ "data-testid": `row-error-${i}` })}
                      columns={ISSUE_COLUMNS}
                    />
                  </CardContent>
                </Card>
              )}

              {/* Warnings */}
              {result.warnings.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-warning-soft-foreground" />
                      {mt("ai-validation-page.warnings")}
                      <Badge variant="warning" data-testid="badge-warning-count">
                        {result.warnings.length}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <DataTable
                      wrapperClassName="rounded-none border-0"
                      emptyMessage=""
                      rows={result.warnings}
                      rowKey={(_issue, i) => i}
                      rowProps={(_issue, i) => ({ "data-testid": `row-warning-${i}` })}
                      columns={ISSUE_COLUMNS}
                    />
                  </CardContent>
                </Card>
              )}

              {/* Suggested fixes */}
              {result.suggestedFixes.length > 0 && <SuggestedFixesCard result={result} />}

              {/* All clear */}
              {result.errors.length === 0 && result.warnings.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground">
                  <CheckCircle2 className="w-10 h-10 text-success-soft-foreground" />
                  <p className="text-sm font-medium">{mt("ai-validation-page.noIssuesFound")}</p>
                  <p className="text-xs">{result.summary.message}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type ValidationIssue = { row?: number | null; value?: string | null; message: string; detail?: string | null };

const ISSUE_COLUMNS: DataTableColumn<ValidationIssue>[] = [
  {
    id: "row",
    get header() {
      return aiValidationPageText("ai-validation-page.row");
    },
    headerClassName: "w-16",
    className: "text-muted-foreground",
    value: (e) => e.row,
  },
  {
    id: "value",
    get header() {
      return aiValidationPageText("ai-validation-page.value");
    },
    headerClassName: "w-36",
    className: "font-mono text-xs",
    value: (e) => e.value,
  },
  {
    id: "message",
    get header() {
      return aiValidationPageText("ai-validation-page.message");
    },
    phone: "title",
    className: "text-sm",
    cell: (e) => e.message,
  },
  {
    id: "detail",
    get header() {
      return aiValidationPageText("ai-validation-page.detail");
    },
    className: "text-xs text-muted-foreground",
    value: (e) => e.detail,
  },
];

function SuggestedFixesCard({
  result,
}: {
  result: NonNullable<ReturnType<typeof useAiValidationPageState>["result"]>;
}) {
  const mt = useModuleTranslation(aiValidationPageCatalog).t;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-primary" />
          {mt("ai-validation-page.suggestedFixes")}
          <Badge variant="outline" data-testid="badge-fix-count">
            {result.suggestedFixes.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          wrapperClassName="rounded-none border-0"
          emptyMessage=""
          rows={result.suggestedFixes}
          rowKey={(_fix, i) => i}
          rowProps={(_fix, i) => ({ "data-testid": `row-fix-${i}` })}
          columns={[
            {
              id: "original",
              header: mt("ai-validation-page.original"),
              phone: "title",
              className: "font-mono text-xs",
              cell: (f) => f.original,
            },
            {
              id: "suggested",
              header: mt("ai-validation-page.suggested"),
              className: "font-mono text-xs text-primary",
              cell: (f) => f.suggested,
            },
            {
              id: "reason",
              header: mt("ai-validation-page.reason"),
              className: "text-xs text-muted-foreground",
              cell: (f) => f.reason,
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
