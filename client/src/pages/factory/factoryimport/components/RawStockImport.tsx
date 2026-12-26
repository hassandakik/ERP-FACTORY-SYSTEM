/**
 * RawStockImport — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import { useState, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { DataTable } from "@/components/ui/data-table";
import { TableCell } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import Papa from "papaparse";

import type { RawStockRow } from "../types";
import { EMPTY_RAW_STOCK } from "../utils";
import { ImportModeChooser } from "./ImportModeChooser";
import { ManualEntryCard } from "./ManualEntryCard";
import { ImportResult } from "./ImportResult";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

const entryColumns = () => [
  factoryContainersText("factory-containers.container3"),
  factoryContainersText("factory-containers.supplier"),
  factoryContainersText("factory-containers.receivedKg3"),
  factoryContainersText("factory-containers.usedKg"),
  factoryContainersText("factory-containers.costKg3"),
  factoryContainersText("factory-containers.arrivalDate"),
];

export function RawStockImport() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const [mode, setMode] = useState<"choose" | "csv" | "manual">("choose");
  const [rows, setRows] = useState<RawStockRow[]>([{ ...EMPTY_RAW_STOCK }]);
  const [csvData, setCsvData] = useState<RawStockRow[]>([]);
  const [result, setResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const { toast } = useToast();

  const importMutation = useMutation({
    mutationFn: async (items: RawStockRow[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/import/raw-stock", { items });
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      toast({
        title: t("factory-containers.importComplete"),
        description: t("factory-containers.rawStockRecordsImported", { imported: String(data.imported) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.importFailed") }),
  });

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();

    if (ext === "csv" || ext === "txt") {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const parsed: RawStockRow[] = results.data
            .map((row) => ({
              containerNumber: (row.containerNumber || row.container_number || "").trim(),
              supplierName: (row.supplierName || row.supplier_name || "").trim(),
              receivedKg: (row.receivedKg || row.received_kg || "").trim(),
              usedKg: (row.usedKg || row.used_kg || "0").trim(),
              costPerKg: (row.costPerKg || row.cost_per_kg || "").trim(),
              arrivalDate: (row.arrivalDate || row.arrival_date || "").trim(),
            }))
            .filter((r: RawStockRow) => r.containerNumber && r.receivedKg);
          setCsvData(parsed);
          setMode("csv");
        },
      });
    } else if (ext === "xlsx" || ext === "xls") {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        const XLSX = await import("@/lib/excelHelper");
        const wb = await XLSX.read(evt.target?.result, { type: "binary" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws);
        const parsed: RawStockRow[] = data
          .map((row) => ({
            containerNumber: String(readContainerNumber(row)).trim(),
            supplierName: String(row.supplierName || row.supplier_name || row["Supplier Name"] || "").trim(),
            receivedKg: String(row.receivedKg || row.received_kg || row["Received Kg"] || "").trim(),
            usedKg: String(row.usedKg || row.used_kg || row["Used Kg"] || "0").trim(),
            costPerKg: String(row.costPerKg || row.cost_per_kg || row["Cost Per Kg"] || "").trim(),
            arrivalDate: String(row.arrivalDate || row.arrival_date || row["Arrival Date"] || "").trim(),
          }))
          .filter((r) => r.containerNumber && r.receivedKg);
        setCsvData(parsed);
        setMode("csv");
      };
      reader.readAsBinaryString(file);
    }
    e.target.value = "";
  }, []);

  if (result) {
    return (
      <ImportResult
        result={result}
        onReset={() => {
          setResult(null);
          setMode("choose");
          setCsvData([]);
          setRows([{ ...EMPTY_RAW_STOCK }]);
        }}
      />
    );
  }

  if (mode === "choose") {
    return (
      <ImportModeChooser
        title={t("factory-containers.importRawStockBalances")}
        description={t("factory-containers.importOpeningRawMaterial")}
        templateType="raw-stock"
        onFileUpload={handleFileUpload}
        onManual={() => setMode("manual")}
      />
    );
  }

  if (mode === "csv") {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-lg">
              {tNode("factory-containers.previewRawStockData", { count: csvData.length })}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setMode("choose");
                  setCsvData([]);
                }}
                data-testid="button-back-csv-rawstock"
              >
                <X className="h-4 w-4 me-1" /> {t("factory-containers.cancel")}
              </Button>
              <Button
                onClick={() => importMutation.mutate(csvData)}
                disabled={importMutation.isPending}
                data-testid="button-confirm-import-rawstock"
              >
                {importMutation.isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
                {tNode("factory-containers.importRecords", { count: csvData.length })}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={[
              {
                id: "containerNumber",
                header: t("factory-containers.container"),
                className: "font-medium",
                cell: (row) => row.containerNumber,
              },
              { id: "supplier", header: t("factory-containers.supplier"), cell: (row) => row.supplierName },
              { id: "receivedKg", header: t("factory-containers.receivedKg"), cell: (row) => row.receivedKg },
              { id: "usedKg", header: t("factory-containers.usedKg"), cell: (row) => row.usedKg },
              { id: "costKg", header: t("factory-containers.costKg2"), cell: (row) => row.costPerKg },
              { id: "arrivalDate", header: t("factory-containers.arrivalDate"), cell: (row) => row.arrivalDate },
            ]}
            rows={csvData}
            rowKey={(_row, i) => i}
            maxHeight="24rem"
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <ManualEntryCard
      title={t("factory-containers.addRawStockRecords")}
      columns={entryColumns()}
      rows={rows}
      onAdd={() => setRows([...rows, { ...EMPTY_RAW_STOCK }])}
      onRemove={(i) => setRows(rows.filter((_, idx) => idx !== i))}
      onChange={(i, field, value) => {
        const updated = [...rows];
        updated[i][field] = value;
        setRows(updated);
      }}
      onSubmit={() => importMutation.mutate(rows.filter((r) => r.containerNumber && r.receivedKg))}
      isPending={importMutation.isPending}
      onBack={() => setMode("choose")}
      renderRow={(row, i, onChange) => (
        <>
          <TableCell>
            <Input
              value={row.containerNumber}
              onChange={(e) => onChange(i, "containerNumber", e.target.value)}
              placeholder={t("factory-containers.containerNumber3")}
              data-testid={`input-rawstock-container-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.supplierName}
              onChange={(e) => onChange(i, "supplierName", e.target.value)}
              placeholder={t("factory-containers.supplierName")}
              data-testid={`input-rawstock-supplier-${i}`}
            />
          </TableCell>
          <TableCell>
            <NumericInput
              value={row.receivedKg}
              onChange={(e) => onChange(i, "receivedKg", e.target.value)}
              placeholder="0"
              step="0.001"
              data-testid={`input-rawstock-received-${i}`}
            />
          </TableCell>
          <TableCell>
            <NumericInput
              value={row.usedKg}
              onChange={(e) => onChange(i, "usedKg", e.target.value)}
              placeholder="0"
              step="0.001"
              data-testid={`input-rawstock-used-${i}`}
            />
          </TableCell>
          <TableCell>
            <NumericInput
              value={row.costPerKg}
              onChange={(e) => onChange(i, "costPerKg", e.target.value)}
              placeholder="0"
              step="0.0001"
              data-testid={`input-rawstock-cost-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.arrivalDate}
              onChange={(e) => onChange(i, "arrivalDate", e.target.value)}
              placeholder="YYYY-MM-DD"
              type="date"
              data-testid={`input-rawstock-date-${i}`}
            />
          </TableCell>
        </>
      )}
    />
  );
}

function readContainerNumber(row: Record<string, unknown>) {
  return row.containerNumber || row.container_number || row["Container Number"] || "";
}
