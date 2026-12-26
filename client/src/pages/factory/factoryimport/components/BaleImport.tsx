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

import { EMPTY_BALE } from "../utils";
import { ImportModeChooser } from "./ImportModeChooser";
import { ManualEntryCard } from "./ManualEntryCard";
import { ImportResult } from "./ImportResult";
import { useBaleImportState } from "./useBaleImportState";
import { labelled } from "../../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

const entryColumns = () => [
  factoryContainersText("factory-containers.baleCode3"),
  factoryContainersText("factory-containers.articleCode"),
  factoryContainersText("factory-containers.product"),
  factoryContainersText("factory-containers.category"),
  factoryContainersText("factory-containers.grade"),
  factoryContainersText("factory-containers.weightKg2"),
  factoryContainersText("factory-containers.costKg2"),
  factoryContainersText("factory-containers.status"),
];

export function BaleImport() {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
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
        title={t("factory-containers.importBalesInventory")}
        description={t("factory-containers.importExistingBalesInto")}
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
            <CardTitle className="text-lg">
              {tNode("factory-containers.previewBaleDataRows", { count: csvData.length })}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setMode("choose");
                  setCsvData([]);
                }}
                data-testid="button-back-csv-bales"
              >
                <X className="h-4 w-4 me-1" /> {t("factory-containers.cancel")}
              </Button>
              <Button
                onClick={() => importMutation.mutate(csvData)}
                disabled={importMutation.isPending}
                data-testid="button-confirm-import-bales"
              >
                {importMutation.isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
                {tNode("factory-containers.importBales", { count: csvData.length })}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <BaleCodeSection csvData={csvData} productByArticleCode={productByArticleCode} />
        </CardContent>
      </Card>
    );
  }

  return (
    <ManualEntryCard
      title={t("factory-containers.addBales")}
      columns={entryColumns()}
      rows={rows}
      onAdd={() => setRows([...rows, { ...EMPTY_BALE }])}
      onRemove={(i) => setRows(rows.filter((_, idx) => idx !== i))}
      onChange={(i, field, value) => {
        const updated = [...rows];
        updated[i][field] = value;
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
              placeholder={t("factory-containers.baleCode2")}
              data-testid={`input-bale-code-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.articleCode}
              onChange={(e) => onChange(i, "articleCode", e.target.value)}
              placeholder={t("factory-containers.articleCode2")}
              data-testid={`input-bale-article-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.productName}
              onChange={(e) => onChange(i, "productName", e.target.value)}
              placeholder={t("factory-containers.productName")}
              data-testid={`input-bale-product-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.category}
              onChange={(e) => onChange(i, "category", e.target.value)}
              placeholder={t("factory-containers.category")}
              data-testid={`input-bale-category-${i}`}
            />
          </TableCell>
          <TableCell>
            <Input
              value={row.grade}
              onChange={(e) => onChange(i, "grade", e.target.value)}
              placeholder={t("factory-containers.grade")}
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
              <SelectTrigger {...labelled(t("factory-containers.status"), `select-bale-status-${i}`)}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FINALIZED">{t("factory-containers.finalized")}</SelectItem>
                <SelectItem value="PENDING_PRESSING">{t("factory-containers.pending")}</SelectItem>
              </SelectContent>
            </Select>
          </TableCell>
        </>
      )}
    />
  );
}

function BaleCodeSection({
  csvData,
  productByArticleCode,
}: {
  csvData: ReturnType<typeof useBaleImportState>["csvData"];
  productByArticleCode: ReturnType<typeof useBaleImportState>["productByArticleCode"];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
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
          header: t("factory-containers.baleCode"),
          phone: "title",
          className: "font-medium",
          cell: ({ row }) => row.baleCode,
        },
        { id: "article", header: t("factory-containers.articleCode"), cell: ({ row }) => row.articleCode },
        {
          id: "product",
          header: t("factory-containers.product"),
          cell: ({ row, matched }) => row.productName || matched?.name || "-",
        },
        { id: "category", header: t("factory-containers.category"), cell: ({ row }) => row.category },
        { id: "grade", header: t("factory-containers.grade"), cell: ({ row }) => row.grade },
        { id: "weight", header: t("factory-containers.weightKg"), cell: ({ row }) => row.weightKg },
        { id: "cost", header: t("factory-containers.costKg2"), cell: ({ row }) => row.costPerKg },
        {
          id: "selling",
          header: t("factory-containers.sellPrice"),
          align: "end",
          className: "font-mono",
          cell: ({ matched }) =>
            matched?.sellingPrice && parseFloat(matched.sellingPrice) > 0 ? (
              parseFloat(matched.sellingPrice).toLocaleString()
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
        },
        {
          id: "status",
          header: t("factory-containers.status"),
          cell: ({ row }) => <Badge variant="secondary">{row.status}</Badge>,
        },
      ]}
    />
  );
}
