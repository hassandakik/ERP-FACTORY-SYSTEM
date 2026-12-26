import type { DataTableColumn } from "@/components/ui/data-table";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useRef } from "react";
import { useFactoryOperationalLocations } from "@/hooks/useFactoryOperationalLocations";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Upload, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { Location } from "@shared/schema";
import { IMPORT_FILE_INPUT, IMPORT_LOCATION_TRIGGER } from "./stockEntryA11y";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { type ImportBaleRow } from "./ImportBaleRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
import { saveErrorToast } from "@/lib/saveErrorToast";

const IMPORT_BALES_TAB_COLUMNS: DataTableColumn<ImportBaleRow>[] = [
  {
    id: "number",
    header: "#",
    className: "text-muted-foreground",
    phone: "hidden",
    cell: (_row, idx) => idx + 1,
  },
  {
    id: "itemName",
    header: <FactoryProductionMessage k="factory-production.itemName" />,
    className: "font-medium",
    cellProps: (_row, idx) => ({ "data-testid": `text-import-name-${idx}` }),
    cell: (row) => row.itemName,
  },
  {
    id: "weight",
    header: <FactoryProductionMessage k="factory-production.weight" />,
    align: "end",
    cellProps: (_row, idx) => ({ "data-testid": `text-import-weight-${idx}` }),
    cell: (row) => row.weight,
  },
  {
    id: "barcode",
    header: <FactoryProductionMessage k="factory-production.barcode" />,
    className: "font-mono text-sm",
    cellProps: (_row, idx) => ({ "data-testid": `text-import-barcode-${idx}` }),
    cell: (row) => row.barcode,
  },
  {
    id: "refNumber",
    header: <FactoryProductionMessage k="factory-production.refNumber" />,
    className: "font-mono text-sm",
    cellProps: (_row, idx) => ({ "data-testid": `text-import-ref-${idx}` }),
    cell: (row) =>
      row.refNumber || (
        <span className="text-muted-foreground text-xs">
          <FactoryProductionMessage k="factory-production.auto" />
        </span>
      ),
  },
  {
    id: "qty",
    header: <FactoryProductionMessage k="factory-production.qty" />,
    align: "center",
    cellProps: (_row, idx) => ({ "data-testid": `text-import-qty-${idx}` }),
    cell: (row) => row.quantity,
  },
  {
    id: "productionDate",
    header: <FactoryProductionMessage k="factory-production.productionDate" />,
    cellProps: (_row, idx) => ({ "data-testid": `text-import-date-${idx}` }),
    cell: (row) => row.productionDate,
  },
];

export function ImportBalesTab() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const [fileName, setFileName] = useState("");
  const [importRows, setImportRows] = useState<ImportBaleRow[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);

  const { data: locations } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });
  const { options: activeLocations } = useFactoryOperationalLocations(
    locations,
    selectedLocationId,
    setSelectedLocationId
  );

  const downloadTemplate = async () => {
    const XLSX = await import("@/lib/excelHelper");
    const headers = ["ITEM NAME", "WEIGHT", "ITEM BARCODE", "QUANTITY", "PRODUCTION DATE", "REF NUMBER"];
    const sampleRows = [
      ["Cotton Bale B1", 25, "ART001", 1, "2026-03-14", "MYREF-001"],
      ["Cotton Bale B2", 30, "ART002", 1, "2026-03-14", "MYREF-002"],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    ws["!cols"] = headers.map(() => ({ wch: 20 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Bale Import Template");
    await XLSX.writeFile(wb, "bale_import_template.xlsx");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.currentTarget.value = "";
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const XLSX = await import("@/lib/excelHelper");
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = await XLSX.read(data, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });

        let headerRowIdx = -1;
        for (let i = 0; i < Math.min(jsonData.length, 10); i++) {
          const row = jsonData[i];
          if (row && row.some((cell) => String(cell).toUpperCase().includes("ITEM NAME"))) {
            headerRowIdx = i;
            break;
          }
        }

        if (headerRowIdx === -1) {
          toast({
            title: t("factory-production.importFailed"),
            description: t("factory-production.couldNotFindHeader"),
            variant: "destructive",
          });
          return;
        }

        const headers = jsonData[headerRowIdx].map((h) => String(h).toUpperCase().trim());
        const nameIdx = headers.findIndex((h) => h.includes("ITEM NAME"));
        const weightIdx = headers.findIndex((h) => h.includes("WEIGHT"));
        const barcodeIdx = headers.findIndex((h) => h.includes("BARCODE"));
        const qtyIdx = headers.findIndex((h) => h.includes("QUANTITY"));
        const dateIdx = headers.findIndex((h) => h.includes("PRODUCTION DATE"));
        const refIdx = headers.findIndex(
          (h) => h.includes("REF NUMBER") || h === "REF" || h === "REF CODE" || h === "REFERENCE"
        );

        const parseExcelDate = (val: unknown): string => {
          if (!val && val !== 0) return "";
          const raw = String(val).trim();
          if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
          if (/^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(raw)) {
            const parts = raw.split(/[/-]/);
            return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
          }
          const serial = parseFloat(raw);
          if (!isNaN(serial) && serial > 0) {
            const ms = (serial - 25569) * 86400000;
            const d = new Date(ms);
            if (!isNaN(d.getTime())) {
              const y = d.getUTCFullYear();
              const m = String(d.getUTCMonth() + 1).padStart(2, "0");
              const day = String(d.getUTCDate()).padStart(2, "0");
              return `${y}-${m}-${day}`;
            }
          }
          return raw;
        };
        const rows: ImportBaleRow[] = [];
        for (let i = headerRowIdx + 1; i < jsonData.length; i++) {
          const row = jsonData[i];
          if (!row || !row[nameIdx]) continue;
          const itemName = String(row[nameIdx] || "").trim();
          if (!itemName) continue;
          const buildRowsEntry = () => ({
            itemName,
            weight: String(row[weightIdx] || "").trim(),
            barcode: String(row[barcodeIdx] || "").trim(),
            quantity: parseInt(String(row[qtyIdx] || "1")) || 1,
            productionDate: dateIdx >= 0 ? parseExcelDate(row[dateIdx]) : "",
            refNumber: refIdx >= 0 ? String(row[refIdx] || "").trim() : undefined,
          });
          rows.push(buildRowsEntry());
        }

        if (rows.length === 0) {
          toast({
            title: t("factory-production.warning"),
            description: t("factory-production.noDataRowsFound"),
            variant: "destructive",
          });
          return;
        }

        setImportRows(rows);
        toast({
          title: t("factory-production.fileParsed"),
          description: t("factory-production.foundBaleSTo", { count: String(rows.length) }),
        });
      } catch (err) {
        toast({
          title: t("factory-production.parseError"),
          description: getErrorDetails(err).message || t("factory-production.failedToParseExcel"),
          variant: "destructive",
        });
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const importMutation = useMutation({
    mutationFn: async () => {
      const response = await modeApiRequest("POST", "/api/factory/bales/import", {
        erpLocationId: parseInt(selectedLocationId),
        bales: importRows,
      });
      return await response.json();
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path], refetchType: "active" });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      toast({
        title: t("factory-production.importComplete"),
        description: t("factory-production.baleSImportedSuccessfully", {
          imported: String(result.imported || importRows.length),
        }),
      });
      setImportRows([]);
      setFileName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: saveErrorToast(toast, { title: t("factory-production.importError") }),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <p className="text-sm text-muted-foreground mb-1.5">{t("factory-production.warehouseLocation")}</p>
          <Select
            value={selectedLocationId}
            onValueChange={setSelectedLocationId}
            disabled={activeLocations.length <= 1}
          >
            <SelectTrigger {...IMPORT_LOCATION_TRIGGER}>
              <SelectValue placeholder={t("factory-production.selectLocation")} />
            </SelectTrigger>
            <SelectContent>
              {activeLocations?.map((loc) => (
                <SelectItem key={loc.id} value={loc.id.toString()}>
                  {loc.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <p className="text-sm text-muted-foreground mb-1.5">{t("factory-production.uploadExcelFile")}</p>
          <div className="flex items-center gap-2 flex-wrap">
            <input ref={fileInputRef} onChange={handleFileUpload} {...IMPORT_FILE_INPUT} />
            <Button variant="outline" onClick={() => fileInputRef.current?.click()} data-testid="button-upload-excel">
              <Upload className="h-4 w-4 me-2" />
              {fileName || t("factory-production.chooseFile2")}
            </Button>
            <Button variant="outline" onClick={voidAsync(downloadTemplate)} data-testid="button-download-template">
              <Download className="h-4 w-4 me-2" />
              {t("factory-production.downloadTemplate")}
            </Button>
            {fileName && (
              <Badge variant="secondary" data-testid="badge-file-name">
                <FileSpreadsheet className="h-3 w-3 me-1" />
                {fileName}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {importRows.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-lg">
                {tNode("factory-production.previewRows", { count: importRows.length })}
              </CardTitle>
              <Button
                onClick={() => importMutation.mutate()}
                disabled={!selectedLocationId || importMutation.isPending}
                data-testid="button-import-submit"
              >
                {importMutation.isPending
                  ? t("factory-production.importing")
                  : t("factory-production.importBales", { count: String(importRows.length) })}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-h-96 overflow-y-auto">
              <DataTable
                columns={IMPORT_BALES_TAB_COLUMNS}
                rows={importRows}
                rowKey={(_row, idx) => idx}
                rowProps={(_row, idx) => ({ "data-testid": `row-import-${idx}` })}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {importRows.length === 0 && (
        <Card>
          <CardContent className="py-12">
            <div className="text-center text-muted-foreground">
              <FileSpreadsheet className="h-10 w-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium" data-testid="text-import-empty">
                {t("factory-production.uploadAnExcelFile")}
              </p>
              <p className="text-sm mt-1">{t("factory-production.expectedColumnsItemName")}</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
