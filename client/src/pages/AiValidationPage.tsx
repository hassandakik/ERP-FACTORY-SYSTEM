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

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AiValidationPage() {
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

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader title="AI Validation Center" />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 sm:p-4 lg:flex-row lg:overflow-hidden">
        {/* ── Left column: config ─────────────────────────────────────── */}
        <div className="flex w-full flex-none flex-col gap-4 lg:w-72">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">Validation Setup</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {/* Validation type */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Validation Type
                </label>
                <Select value={validationType} onValueChange={setValidationType} data-testid="select-validation-type">
                  <SelectTrigger data-testid="select-validation-type-trigger">
                    <SelectValue placeholder="Select type…" />
                  </SelectTrigger>
                  <SelectContent>
                    {VALIDATION_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value} data-testid={`option-${t.value}`}>
                        <span>{t.label}</span>
                        {!t.implemented && <span className="ml-2 text-xs text-muted-foreground">(soon)</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* File 1 */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  {needsTwoFiles ? "File 1" : "File"}
                </label>
                <FileDropZone label="Drop or click to upload" file={file1} onFile={setFile1} testId="dropzone-file1" />
              </div>

              {/* File 2 — only for two-file types */}
              {needsTwoFiles && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">File 2</label>
                  <FileDropZone
                    label="Drop or click to upload"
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
                {runMutation.isPending ? "Validating…" : "Run Validation"}
              </Button>
            </CardContent>
          </Card>

          {/* Info card */}
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Upload an Excel or CSV file and select a validation type. Results will appear on the right. A cleaned
                Excel file can be downloaded after validation.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* ── Right column: results ───────────────────────────────────── */}
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-visible lg:overflow-y-auto">
          {!result && !runMutation.isPending && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <BarChart3 className="w-12 h-12 opacity-30" />
              <p className="text-sm">Upload a file and run a validation to see results here.</p>
            </div>
          )}

          {runMutation.isPending && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm">Validating…</p>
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
                      Code column: <span className="font-mono">{result.summary.codeColumn}</span>
                    </p>
                  )}
                  {result.summary.nameColumn && (
                    <p className="text-xs text-muted-foreground">
                      Name column: <span className="font-mono">{result.summary.nameColumn}</span>
                    </p>
                  )}
                </div>
                {result.cleanedExcel && (
                  <ExportButton
                    kind="excel"
                    label="Export Excel (Cleaned)"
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
                      Errors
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
                      Warnings
                      <Badge
                        className="bg-warning-soft text-warning-soft-foreground"
                        data-testid="badge-warning-count"
                      >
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
              {result.suggestedFixes.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Lightbulb className="w-4 h-4 text-primary" />
                      Suggested Fixes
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
                          header: "Original",
                          phone: "title",
                          className: "font-mono text-xs",
                          cell: (f) => f.original,
                        },
                        {
                          id: "suggested",
                          header: "Suggested",
                          className: "font-mono text-xs text-primary",
                          cell: (f) => f.suggested,
                        },
                        {
                          id: "reason",
                          header: "Reason",
                          className: "text-xs text-muted-foreground",
                          cell: (f) => f.reason,
                        },
                      ]}
                    />
                  </CardContent>
                </Card>
              )}

              {/* All clear */}
              {result.errors.length === 0 && result.warnings.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-2 py-8 text-muted-foreground">
                  <CheckCircle2 className="w-10 h-10 text-success-soft-foreground" />
                  <p className="text-sm font-medium">No issues found</p>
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
  { id: "row", header: "Row", headerClassName: "w-16", className: "text-muted-foreground", value: (e) => e.row },
  { id: "value", header: "Value", headerClassName: "w-36", className: "font-mono text-xs", value: (e) => e.value },
  { id: "message", header: "Message", phone: "title", className: "text-sm", cell: (e) => e.message },
  { id: "detail", header: "Detail", className: "text-xs text-muted-foreground", value: (e) => e.detail },
];
