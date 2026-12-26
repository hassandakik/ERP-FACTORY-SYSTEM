// Extracted from ./BaleImport.tsx
import { useState, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { FactoryBaleProduct } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import Papa from "papaparse";
import type { BaleRow } from "../types";
import { EMPTY_BALE } from "../utils";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { saveErrorToast } from "@/lib/saveErrorToast";

function baleRowFromCsv(row: Record<string, string>): BaleRow {
  return {
    baleCode: (row.baleCode || row.bale_code || "").trim(),
    articleCode: (row.articleCode || row.article_code || "").trim(),
    productName: (row.productName || row.product_name || "").trim(),
    category: (row.category || "").trim(),
    grade: (row.grade || "").trim(),
    weightKg: (row.weightKg || row.weight_kg || "").trim(),
    costPerKg: (row.costPerKg || row.cost_per_kg || "0").trim(),
    status: (row.status || "FINALIZED").trim().toUpperCase(),
  };
}

export function useBaleImportState() {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const [mode, setMode] = useState<"choose" | "csv" | "manual">("choose");
  const [rows, setRows] = useState<BaleRow[]>([{ ...EMPTY_BALE }]);
  const [csvData, setCsvData] = useState<BaleRow[]>([]);
  const [result, setResult] = useState<{ imported: number; errors: string[] } | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>("import.xlsx");
  const { toast } = useToast();

  const { data: baleProducts } = useQuery<FactoryBaleProduct[]>({
    queryKey: [API.factory.baleProducts.path],
  });

  const productByArticleCode = new Map<string, FactoryBaleProduct>();
  if (baleProducts) {
    for (const p of baleProducts) {
      if (p.articleCode) productByArticleCode.set(p.articleCode.toLowerCase(), p);
    }
  }

  const importMutation = useMutation({
    mutationFn: async (bales: BaleRow[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/import/bales", { bales, fileName: uploadedFileName });
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      toast({
        title: t("factory-containers.importComplete"),
        description: t("factory-containers.balesImported", { imported: String(data.imported) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-containers.importFailed") }),
  });

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    setUploadedFileName(file.name);

    if (ext === "csv" || ext === "txt") {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const parsed: BaleRow[] = results.data.map(baleRowFromCsv).filter((r: BaleRow) => r.baleCode && r.weightKg);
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
        const parsed: BaleRow[] = data
          .map((row) => ({
            baleCode: String(readBaleCode(row)).trim(),
            articleCode: getArticleCode(row),
            productName: String(row.productName || row.product_name || row["Product Name"] || "").trim(),
            category: String(row.category || row.Category || "").trim(),
            grade: String(row.grade || row.Grade || "").trim(),
            weightKg: String(row.weightKg || row.weight_kg || row["Weight Kg"] || "").trim(),
            costPerKg: String(row.costPerKg || row.cost_per_kg || row["Cost Per Kg"] || "0").trim(),
            status: String(row.status || row.Status || "FINALIZED")
              .trim()
              .toUpperCase(),
          }))
          .filter((r) => r.baleCode && r.weightKg);
        setCsvData(parsed);
        setMode("csv");
      };
      reader.readAsBinaryString(file);
    }
    e.target.value = "";
  }, []);
  return {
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
  };
}

function getArticleCode(row: Record<string, unknown>) {
  return String(row.articleCode || row.article_code || row["Article Code"] || "").trim();
}

function readBaleCode(row: Record<string, unknown>) {
  return row.baleCode || row.bale_code || row["Bale Code"] || "";
}
