/**
 * BaleImport — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import { X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { TableCell } from "@/components/ui/table";
import { DataTable } from "@/components/ui/data-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import type { BaleRow } from "../types";
import { EMPTY_BALE } from "../utils";
import { ImportModeChooser } from "./ImportModeChooser";
import { ManualEntryCard } from "./ManualEntryCard";
import { ImportResult } from "./ImportResult";
import { useBaleImportState } from "./useBaleImportState";
import { labelled } from "../../shared/factoryA11yProps";

export function BaleImport() {
  const {
    setMode,
    mode,
    setRows,
    rows,
    setCsvData,
    csvData,
    result,
    setResult,
    productByArticleCode,
    importMutation,
    handleFileUpload,
  } = useBaleImportState();

  if (result) {
    return (
      <ImportResult
        result={result}
        onReset={() => {
          setResult(null);
          setMode("choose");
          setCsvData([]);
          setRows([{ ...EMPTY_BALE }]);
        }}
      />
    );
  }

  if (mode === "choose") {
    return (
      <ImportModeChooser
        title="Import Bales Inventory"
        description="Import existing bales into the system. Reference numbers will be generated automatically."
        templateType="bales"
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
            <CardTitle className="text-lg">Preview Bale Data ({csvData.length} rows)</CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setMode("choose");
                  setCsvData([]);
                }}
                data-testid="button-back-csv-bales"
              >
                <X className="h-4 w-4 me-1" /> Cancel
              </Button>
              <Button
                onClick={() => importMutation.mutate(csvData)}
                disabled={importMutation.isPending}
                data-testid="button-confirm-import-bales"
              >
                {importMutation.isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
                Import {csvData.length} Bales
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            maxHeight="24rem"
            emptyMessage=""
            rows={csvData.map((row) => ({
              row,
              matched: row.articleCode ? productByArticleCode.get(row.articleCode.toLowerCase()) : undefined,
            }))}
            rowKey={(_line, i) => i}
            columns={[
              {
                id: "bale",
                header: "Bale Code",
                phone: "title",
                className: "font-medium",
                cell: ({ row }) => row.baleCode,
              },
              { id: "article", header: "Article Code", cell: ({ row }) => row.articleCode },
              { id: "product", header: "Product", cell: ({ row, matched }) => row.productName || matched?.name || "-" },
              { id: "category", header: "Category", cell: ({ row }) => row.category },
              { id: "grade", header: "Grade", cell: ({ row }) => row.grade },
              { id: "weight", header: "Weight (kg)", cell: ({ row }) => row.weightKg },
              { id: "cost", header: "Cost/Kg", cell: ({ row }) => row.costPerKg },
              {
                id: "production",
                header: "Prod. Price",
                align: "end",
                className: "font-mono",
                cell: ({ matched }) =>
                  matched?.productionPrice && parseFloat(matched.productionPrice) > 0 ? (
                    parseFloat(matched.productionPrice).toLocaleString()
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  ),
              },
              {
                id: "selling",
                header: "Sell Price",
                align: "end",
                className: "font-mono",
                cell: ({ matched }) =>
                  matched?.sellingPrice && parseFloat(matched.sellingPrice) > 0 ? (
                    parseFloat(matched.sellingPrice).toLocaleString()
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  ),
              },
              { id: "status", header: "Status", cell: ({ row }) => <Badge variant="secondary">{row.status}</Badge> },
            ]}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <ManualEntryCard
      title="Add Bales"
      columns={["Bale Code *", "Article Code", "Product", "Category", "Grade", "Weight (kg) *", "Cost/Kg", "Status"]}
      rows={rows}
      onAdd={() => setRows([...rows, { ...EMPTY_BALE }])}
      onRemove={(i) => setRows(rows.filter((_, idx) => idx !== i))}
      onChange={(i, field, value) => {
        const updated = [...rows];
        (updated[i] as unknown as BaleRow & { [key: string]: string })[field] = value;
        setRows(updated);
      }}
      onSubmit={() => importMutation.mutate(rows.filter((r) => r.baleCode && r.weightKg))}
      isPending={importMutation.isPending}
      onBack={() => setMode("choose")}
      renderRow={(row, i, onChange) => (
        <>
          <TableCell>
            <Input
              value={row.baleCode}
              onChange={(e) => onChange(i, "baleCode", e.target.value)}
              placeholder="Bale code"
              data-testid={`input-bale-code-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.articleCode}
              onChange={(e) => onChange(i, "articleCode", e.target.value)}
              placeholder="Article code"
              data-testid={`input-bale-article-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.productName}
              onChange={(e) => onChange(i, "productName", e.target.value)}
              placeholder="Product name"
              data-testid={`input-bale-product-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.category}
              onChange={(e) => onChange(i, "category", e.target.value)}
              placeholder="Category"
              data-testid={`input-bale-category-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.grade}
              onChange={(e) => onChange(i, "grade", e.target.value)}
              placeholder="Grade"
              data-testid={`input-bale-grade-${i}`}
            />
          </TableCell>
          <TableCell>
            <NumericInput
              value={row.weightKg}
              onChange={(e) => onChange(i, "weightKg", e.target.value)}
              placeholder="0"
              step="0.001"
              data-testid={`input-bale-weight-${i}`}
            />
          </TableCell>
          <TableCell>
            <NumericInput
              value={row.costPerKg}
              onChange={(e) => onChange(i, "costPerKg", e.target.value)}
              placeholder="0"
              step="0.01"
              data-testid={`input-bale-costperkg-${i}`}
            />
          </TableCell>
          <TableCell>
            <Select value={row.status} onValueChange={(v) => onChange(i, "status", v)}>
              <SelectTrigger {...labelled("Status", `select-bale-status-${i}`)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FINALIZED">Finalized</SelectItem>
                <SelectItem value="PENDING_PRESSING">Pending</SelectItem>
              </SelectContent>
            </Select>
          </TableCell>
        </>
      )}
    />
  );
}
