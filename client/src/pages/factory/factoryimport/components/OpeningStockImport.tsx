/**
 * OpeningStockImport — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import Papa from "papaparse";

import type { OpeningStockRow } from "../types";
import { ImportModeChooser } from "./ImportModeChooser";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

const MONO = { className: "font-mono" };

export function OpeningStockImport() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const [mode, setMode] = useState<"choose" | "csv">("choose");
  const [csvData, setCsvData] = useState<OpeningStockRow[]>([]);
  const [result, setResult] = useState<{
    imported: number;
    errors: string[];
    recalcStats?: { totalAllocatedKg: number };
  } | null>(null);
  const { toast } = useToast();

  const importMutation = useMutation({
    mutationFn: async (items: OpeningStockRow[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/import/opening-raw-stock", { items });
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      toast({
        title: t("factory-containers.importComplete"),
        description: t("factory-containers.openingStockRecordsImported", { imported: String(data.imported) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.importFailed") }),
  });

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();

    const parse = (rows: Record<string, unknown>[]) => {
      const parsed: OpeningStockRow[] = buildParsed(rows);
      setCsvData(parsed);
      setMode("csv");
    };

    if (ext === "csv" || ext === "txt") {
      Papa.parse<Record<string, unknown>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => parse(results.data),
      });
    } else if (ext === "xlsx" || ext === "xls") {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        const XLSX = await import("@/lib/excelHelper");
        const wb = await XLSX.read(evt.target?.result, { type: "binary" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        parse(XLSX.utils.sheet_to_json(ws));
      };
      reader.readAsBinaryString(file);
    }
    e.target.value = "";
  }, []);

  if (result) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col items-center gap-4">
            {result.imported > 0 ? (
              <div className="h-14 w-14 rounded-full bg-success-soft flex items-center justify-center">
                <CheckCircle2 className="h-7 w-7 text-success-soft-foreground" />
              </div>
            ) : (
              <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="h-7 w-7 text-destructive" />
              </div>
            )}
            <div className="text-center">
              <h3 className="text-lg font-semibold">{t("factory-containers.importComplete2")}</h3>
              <div className="flex items-center gap-3 mt-2 justify-center flex-wrap">
                {result.imported > 0 && (
                  <Badge variant="secondary">
                    {tNode("factory-containers.recordsCreated", { imported: result.imported })}
                  </Badge>
                )}
                {result.errors.length > 0 && (
                  <Badge variant="destructive">
                    {tNode("factory-containers.errors", { count: result.errors.length })}
                  </Badge>
                )}
                {result.recalcStats && result.recalcStats.totalAllocatedKg > 0 && (
                  <Badge variant="outline">
                    {tNode("factory-containers.kgAllocated", {
                      totalAllocatedKg: result.recalcStats.totalAllocatedKg.toFixed(1),
                    })}
                  </Badge>
                )}
              </div>
            </div>
            {result.errors.length > 0 && (
              <div className="w-full max-w-lg border rounded-md p-3 bg-destructive/5 max-h-48 overflow-auto">
                <p className="text-sm font-medium text-destructive mb-2">{t("factory-containers.errors2")}</p>
                <AlertCircleSection result={result} />
              </div>
            )}
            <Button
              onClick={() => {
                setResult(null);
                setMode("choose");
                setCsvData([]);
              }}
              data-testid="button-import-again-opening"
            >
              {t("factory-containers.importMore")}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (mode === "choose") {
    return (
      <ImportModeChooser
        title={t("factory-containers.importOpeningRawStock")}
        description={t("factory-containers.importOpeningStockBy")}
        templateType="opening-raw-stock"
        onFileUpload={handleFileUpload}
        onManual={() => {
          // Opening stock has no manual-entry mode; only file import is supported.
        }}
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-lg">
            {tNode("factory-containers.previewOpeningRawStock", { count: csvData.length })}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setMode("choose");
                setCsvData([]);
              }}
              data-testid="button-back-opening"
            >
              <X className="h-4 w-4 me-1" /> {t("factory-containers.cancel")}
            </Button>
            <Button
              onClick={() => importMutation.mutate(csvData)}
              disabled={importMutation.isPending}
              data-testid="button-confirm-import-opening"
            >
              {importMutation.isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
              {tNode("factory-containers.importRecords", { count: csvData.length })}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <SupplierSection csvData={csvData} />
      </CardContent>
    </Card>
  );
}

function SupplierSection({ csvData }: { csvData: OpeningStockRow[] }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "supplier",
          header: t("factory-containers.supplier"),
          className: "font-medium",
          cell: (row) => row.supplier,
        },
        { ...MONO, id: "kg", header: "KG", cell: (row) => row.kg },
        { ...MONO, id: "costKg", header: t("factory-containers.costKg4"), cell: (row) => row.costPerKg },
        { id: "currency", header: t("factory-containers.currency"), cell: (row) => row.currency },
        { ...MONO, id: "fxRate", header: t("factory-containers.fxRate"), cell: (row) => row.fxRateToUsd },
        { id: "openingDate", header: t("factory-containers.openingDate"), cell: (row) => row.openingDate },
        {
          id: "notes",
          header: t("factory-containers.notes"),
          className: "text-muted-foreground max-w-[150px] truncate",
          cell: (row) => row.notes || "—",
        },
      ]}
      rows={csvData}
      rowKey={(_row, i) => i}
      maxHeight="24rem"
    />
  );
}

function buildParsed(rows: Record<string, unknown>[]) {
  return rows
    .map((row) => ({
      supplier: String(readSupplierName(row)).trim(),
      kg: String(row.kg || row.Kg || row.KG || "").trim(),
      costPerKg: String(row.costPerKg || row.cost_per_kg || row["Cost Per Kg"] || row["costperkg"] || "").trim(),
      currency: String(row.currency || row.Currency || "USD").trim(),
      fxRateToUsd: String(row.fxRateToUsd || row.fx_rate_to_usd || row["FX Rate"] || row["fxratetousd"] || "1").trim(),
      openingDate: getOpeningDate(row),
      notes: String(row.notes || row.Notes || "").trim(),
    }))
    .filter((r: OpeningStockRow) => r.supplier);
}

function getOpeningDate(row: Record<string, unknown>) {
  return String(row.openingDate || row.opening_date || row["Opening Date"] || row["openingdate"] || "").trim();
}

function readSupplierName(row: Record<string, unknown>) {
  return row.supplier || row.Supplier || "";
}

function AlertCircleSection({
  result,
}: {
  result: { imported: number; errors: string[]; recalcStats?: { totalAllocatedKg: number } | undefined };
}) {
  return (
    <ul className="text-sm space-y-1">
      {result.errors.map((err, i) => (
        <li key={i} className="text-muted-foreground flex items-start gap-2">
          <AlertCircle className="h-3.5 w-3.5 mt-0.5 text-destructive shrink-0" />
          {err}
        </li>
      ))}
    </ul>
  );
}
