import { getErrorDetails } from "@shared/errorUtils";
/**
 * BulkMergeStockItemsCard — extracted sub-component.
 *
 * Extracted from DataToolsTab.tsx during the Phase 4 god-file split.
 */
import { useState, useRef } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable } from "@/components/ui/data-table";

import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Loader2, AlertTriangle, Upload, Check, X, FileSpreadsheet, FileDown } from "lucide-react";
import type { BulkMergePairRow, BulkMergeResult } from "../types";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

async function downloadTemplate() {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const wb = utils.book_new();
  const ws = utils.aoa_to_sheet([
    ["old_code", "keep_code"],
    ["ITEM-OLD-001", "ITEM-KEEP-001"],
  ]);
  ws["!cols"] = [{ wch: 24 }, { wch: 24 }];
  utils.book_append_sheet(wb, ws, "Merge Pairs");
  await writeFile(wb, "bulk_merge_template.xlsx");
}

/** Old/keep code pairs from the uploaded sheet; rows missing either code are ignored. */
function mergePairsFromRows(rows: Array<Record<string, unknown>>): BulkMergePairRow[] {
  const parsed: BulkMergePairRow[] = [];
  for (const row of rows) {
    const oldCode = String(row.old_code ?? row.Old_Code ?? row.OLD_CODE ?? "").trim();
    const keepCode = String(row.keep_code ?? row.Keep_Code ?? row.KEEP_CODE ?? "").trim();
    if (oldCode && keepCode) parsed.push({ oldCode, keepCode });
  }
  return parsed;
}

/** Code pairs read from the file. */
function ParsedMergeRows({ parsedRows }: { parsedRows: BulkMergePairRow[] }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "number",
          header: "#",
          headerClassName: "w-8",
          className: "text-muted-foreground tabular-nums",
          phone: "hidden",
          cell: (_row, i) => i + 1,
        },
        {
          id: "oldCodeToRemove",
          header: t("settings-data-tools.oldCodeToRemove"),
          className: "font-mono text-sm",
          cell: (row) => row.oldCode,
        },
        {
          id: "keepCode",
          header: t("settings-data-tools.keepCode"),
          className: "font-mono text-sm",
          cell: (row) => row.keepCode,
        },
      ]}
      rows={parsedRows.slice(0, 20)}
      rowKey={(_row, i) => i}
    />
  );
}

export function BulkMergeStockItemsCard({ embedded }: { embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsedRows, setParsedRows] = useState<BulkMergePairRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [results, setResults] = useState<BulkMergeResult[] | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { readFile, utils } = await import("@/lib/excelHelper");
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParsedRows([]);
    setParseError(null);
    setResults(null);
    try {
      const wb = await readFile(file);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error(settingsDataToolsText("settings-data-tools.noWorksheetFoundIn"));
      const rows = utils.sheet_to_json(ws);
      const parsed = mergePairsFromRows(rows);
      if (parsed.length === 0) throw new Error(settingsDataToolsText("settings-data-tools.noValidRowsFound"));
      setParsedRows(parsed);
    } catch (err) {
      setParseError(getErrorDetails(err).message);
    }
  }

  async function handleRun() {
    if (parsedRows.length === 0) return;
    setIsRunning(true);
    setResults(null);
    try {
      const res = await apiRequest("POST", "/api/stock-items/bulk-merge", { pairs: parsedRows });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || settingsDataToolsText("settings-data-tools.bulkMergeFailed"));
      setResults(data.results ?? []);
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      const succeeded = (data.results as BulkMergeResult[]).filter((r) => r.status === "success").length;
      toast({
        title: t("settings-data-tools.bulkMergeDoneOf", {
          succeeded: String(succeeded),
          count: String(data.results.length),
        }),
      });
    } catch (err) {
      toast({
        title: t("settings-data-tools.bulkMergeFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsRunning(false);
    }
  }

  function reset() {
    setParsedRows([]);
    setParseError(null);
    setFileName(null);
    setResults(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const succeeded = results?.filter((r) => r.status === "success").length ?? 0;
  const skipped = results?.filter((r) => r.status === "skipped").length ?? 0;
  const errored = results?.filter((r) => r.status === "error").length ?? 0;

  const renderTableHeader = () => (
    <div className="space-y-3">
      <p className="text-sm font-medium">
        {tNode("settings-data-tools.pairsReadyToMerge", { count: parsedRows.length })}
      </p>
      <ParsedMergeRows parsedRows={parsedRows} />
      {parsedRows.length > 20 && (
        <p className="px-3 py-2 text-center text-xs text-muted-foreground">
          {tNode("settings-data-tools.andMoreRows", { value: parsedRows.length - 20 })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={voidAsync(handleRun)} disabled={isRunning} data-testid="button-bulk-merge-run">
          {isRunning && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
          {isRunning
            ? t("settings-data-tools.merging")
            : t("settings-data-tools.mergePairs", { count: parsedRows.length, count2: String(parsedRows.length) })}
        </Button>
        <Button variant="outline" onClick={reset} disabled={isRunning} data-testid="button-bulk-merge-reset">
          {t("settings-data-tools.clear")}
        </Button>
      </div>
    </div>
  );
  const bulkContent = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={voidAsync(downloadTemplate)}
          data-testid="button-bulk-merge-template"
        >
          <FileDown className="h-4 w-4 me-2" />
          {t("settings-data-tools.downloadTemplate")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          data-testid="button-bulk-merge-upload"
        >
          <Upload className="h-4 w-4 me-2" />
          {t("settings-data-tools.uploadExcelFile")}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          aria-label={t("settings-data-tools.excelFile")}
          accept=".xlsx,.xls"
          className="hidden"
          onChange={voidAsync(handleFileChange)}
          data-testid="input-bulk-merge-file"
        />
      </div>

      {fileName && <p className="text-sm text-muted-foreground">{tNode("settings-data-tools.file", { fileName })}</p>}

      {parseError && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      )}
      {parsedRows.length > 0 && !results && renderTableHeader()}

      {results && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="flex items-center gap-1.5">
              <Check className="h-4 w-4 text-success-soft-foreground" />
              <span>{tNode("settings-data-tools.merged", { succeeded: <strong>{succeeded}</strong> })}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <X className="h-4 w-4 text-warning-soft-foreground" />
              <span>{tNode("settings-data-tools.skipped", { skipped: <strong>{skipped}</strong> })}</span>
            </span>
            {errored > 0 && (
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <span>
                  {tNode("settings-data-tools.errors", { count: Number(errored), errored: <strong>{errored}</strong> })}
                </span>
              </span>
            )}
          </div>

          {(skipped > 0 || errored > 0) && (
            <DataTable
              columns={[
                {
                  id: "oldCode",
                  header: t("settings-data-tools.oldCode"),
                  className: "font-mono text-sm",
                  cell: (r) => r.oldCode,
                },
                {
                  id: "keepCode",
                  header: t("settings-data-tools.keepCode"),
                  className: "font-mono text-sm",
                  cell: (r) => r.keepCode,
                },
                {
                  id: "status",
                  header: t("settings-data-tools.status"),
                  cell: (r) => <Badge variant={r.status === "error" ? "destructive" : "secondary"}>{r.status}</Badge>,
                },
                {
                  id: "reason",
                  header: t("settings-data-tools.reason"),
                  className: "text-sm text-muted-foreground",
                  cell: (r) => r.reason ?? "—",
                },
              ]}
              rows={results.filter((r) => r.status !== "success")}
              rowKey={(_r, i) => i}
            />
          )}

          <Button variant="outline" size="sm" onClick={reset} data-testid="button-bulk-merge-done">
            {t("settings-data-tools.startAnotherBatch")}
          </Button>
        </div>
      )}
    </div>
  );

  if (embedded) return bulkContent;

  return (
    <Card className="col-span-1 md:col-span-2">
      <BulkMergeHeader />
      <CardContent className="space-y-4">{bulkContent}</CardContent>
    </Card>
  );
}

// ── Merge History / Unmerge Card ─────────────────────────────────────────────

function BulkMergeHeader() {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <FileSpreadsheet className="h-4 w-4" />
        {t("settings-data-tools.bulkMergeViaExcel")}
      </CardTitle>
      <CardDescription>{t("settings-data-tools.uploadATwoColumn")}</CardDescription>
    </CardHeader>
  );
}
