import type { Dispatch, SetStateAction } from "react";
// Extracted from ./useFactoryProformasModel.ts to keep that module under the source-size cap.
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { getErrorDetails } from "@shared/errorUtils";
import { keyStartsWith } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";
import { useFactoryProformasDataModel } from "./useFactoryProformasDataModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFactoryProformasPricingImport({
  customerId,
  excelImportName,
  invalidateCustomerProformas,
  modeApiRequest,
  setExcelImportDestination,
  setExcelImportErrors,
  setExcelImportLines,
  setExcelImportLoading,
  setExcelImportName,
  setIsExcelImportOpen,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryProformasDataModel>>,
  | "customerId"
  | "excelImportName"
  | "invalidateCustomerProformas"
  | "modeApiRequest"
  | "setExcelImportDestination"
  | "setExcelImportErrors"
  | "setExcelImportLines"
  | "setExcelImportLoading"
  | "setExcelImportName"
  | "setIsExcelImportOpen"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const bulkImportMutation = useRecordChangeMutation({
    mutationFn: async (data: {
      customerId: number;
      name: string;
      destination: string;
      isActive: boolean;
      lines: unknown[];
    }) => {
      const res = await modeApiRequest("POST", "/api/factory/customer-proformas/bulk", data);
      return res.json();
    },
    onSuccess: () => {
      toast({
        title: t("factory-sales.proformaCreated"),
        description: t("factory-sales.excelDataImportedSuccessfully"),
      });
      void invalidateCustomerProformas();
      setIsExcelImportOpen(false);
      setExcelImportName("");
      setExcelImportDestination("");
      setExcelImportLines([]);
      setExcelImportErrors([]);
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.importFailed") }),
  });

  const downloadProformaTemplate = async () => {
    const { utils: excelUtils, writeFile: writeExcel } = await import("@/lib/excelHelper");
    const wb = excelUtils.book_new();
    const sampleData = [
      { "Article Code": "A001", "Product Name": "Mixed Cotton Bales", Quantity: 50, "Price Per Bale": 45.0 },
      { "Article Code": "A002", "Product Name": "White Cotton Bales", Quantity: 30, "Price Per Bale": 52.5 },
      { "Article Code": "B001", "Product Name": "Polyester Mix Bales", Quantity: 20, "Price Per Bale": 38.0 },
    ];
    const sheet = excelUtils.json_to_sheet(sampleData);
    excelUtils.book_append_sheet(wb, sheet, "Proforma");
    await writeExcel(wb, "proforma_template.xlsx");
  };

  const handleExcelFile = createHandleExcelFile({
    setExcelImportLoading,
    setExcelImportErrors,
    setExcelImportLines,
    excelImportName,
    setExcelImportName,
  });

  const saveAgreedPricesMutation = useRecordChangeMutation({
    mutationFn: async (proformaId: number) => {
      if (!customerId) throw new Error(t("factory-sales.noCustomerSelected"));
      const url = `/api/factory/customer-price-lists/${customerId}/from-proforma/${proformaId}`;
      const res = await modeApiRequest("POST", url, {});
      return res.json();
    },
    onSuccess: (result) => {
      void invalidateCustomerProformas();
      refreshLists([{ predicate: keyStartsWith("/api/factory/customer-price-lists") }]);
      toast({
        title: t("factory-sales.agreedPricesSaved"),
        description: t("factory-sales.pricesSavedForDestination", {
          count: Number(result.saved),
          saved: String(result.saved),
          destination: String(result.destination),
        }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.saveFailed") }),
  });

  const applyAgreedPricesMutation = useRecordChangeMutation({
    mutationFn: async (proformaId: number) => {
      const res = await modeApiRequest("POST", `/api/factory/customer-proformas/${proformaId}/apply-agreed-prices`, {});
      return res.json() as Promise<{
        updated: number;
        skipped: number;
        fixed: number;
        unchanged: number;
        destination: string;
      }>;
    },
    onSuccess: (result) => {
      void invalidateCustomerProformas();
      const matched = result.updated + result.unchanged;
      toast({
        title:
          result.updated > 0
            ? t("factory-sales.savedAgreedPricesApplied")
            : matched > 0
              ? t("factory-sales.savedAgreedPricesAlready")
              : t("factory-sales.noMatchingSavedAgreed"),
        description: t("factory-sales.matchedForUpdatedAlready", {
          matched: String(matched),
          destination: String(result.destination),
          updated: String(result.updated),
          unchanged: String(result.unchanged),
          skipped: String(result.skipped),
          fixed: String(result.fixed),
        }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const applyCatalogPricesMutation = useRecordChangeMutation({
    mutationFn: async (proformaId: number) => {
      const res = await modeApiRequest(
        "POST",
        `/api/factory/customer-proformas/${proformaId}/apply-catalog-prices`,
        {}
      );
      return res.json();
    },
    onSuccess: (result) => {
      void invalidateCustomerProformas();
      const msg =
        result.skipped > 0
          ? factorySalesText("factory-sales.lineSUpdatedSkippedNo", {
              updated: result.updated,
              skipped: result.skipped,
            })
          : factorySalesText("factory-sales.lineSUpdatedWithSelling", { updated: result.updated });
      toast({ title: t("factory-sales.sellingPricesApplied"), description: msg });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });

  const applyProductionPricesMutation = useRecordChangeMutation({
    mutationFn: async (proformaId: number) => {
      const res = await modeApiRequest(
        "POST",
        `/api/factory/customer-proformas/${proformaId}/apply-production-prices`,
        {}
      );
      return res.json();
    },
    onSuccess: (result) => {
      void invalidateCustomerProformas();
      const msg =
        result.skipped > 0
          ? factorySalesText("factory-sales.lineSUpdatedSkippedNo2", {
              updated: result.updated,
              skipped: result.skipped,
            })
          : factorySalesText("factory-sales.lineSUpdatedWithProduction", { updated: result.updated });
      toast({ title: t("factory-sales.productionPricesApplied"), description: msg });
    },
    onError: saveErrorToast(toast, { title: t("factory-sales.updateFailed") }),
  });
  return {
    applyAgreedPricesMutation,
    applyCatalogPricesMutation,
    applyProductionPricesMutation,
    bulkImportMutation,
    downloadProformaTemplate,
    handleExcelFile,
    saveAgreedPricesMutation,
  };
}

function createHandleExcelFile({
  setExcelImportLoading,
  setExcelImportErrors,
  setExcelImportLines,
  excelImportName,
  setExcelImportName,
}: {
  setExcelImportLoading: Dispatch<SetStateAction<boolean>>;
  setExcelImportErrors: Dispatch<SetStateAction<string[]>>;
  setExcelImportLines: Dispatch<
    SetStateAction<{ articleCode: string; productName: string; quantity: string; pricePerBale: string }[]>
  >;
  excelImportName: string;
  setExcelImportName: Dispatch<SetStateAction<string>>;
}) {
  return async (file: File) => {
    const { utils: excelUtils, read: readExcel } = await import("@/lib/excelHelper");
    setExcelImportLoading(true);
    setExcelImportErrors([]);
    setExcelImportLines([]);
    try {
      const workbook = await readExcel(file);
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) {
        setExcelImportErrors([factorySalesText("factory-sales.noSheetsFoundInThis")]);
        return;
      }
      const rows = excelUtils.sheet_to_json(firstSheet);
      if (rows.length === 0) {
        setExcelImportErrors([factorySalesText("factory-sales.theSheetAppearsToBe")]);
        return;
      }

      const { parsed, errors } = readPriceRows(rows);

      if (errors.length > 0) setExcelImportErrors(errors);
      if (parsed.length === 0) {
        setExcelImportErrors((prev) => [...prev, factorySalesText("factory-sales.noValidRowsFoundCheck")]);
        return;
      }
      setExcelImportLines(parsed);
      // Suggest a proforma name from the filename
      if (!excelImportName) {
        const base = file.name
          .replace(/\.(xlsx?|csv)$/i, "")
          .replace(/[_-]+/g, " ")
          .trim();
        setExcelImportName(base || factorySalesText("factory-sales.importedProforma"));
      }
    } catch (err) {
      setExcelImportErrors([
        factorySalesText("factory-sales.failedToReadFile2", {
          message: getErrorDetails(err).optionalMessage || factorySalesText("factory-sales.unknownError"),
        }),
      ]);
    } finally {
      setExcelImportLoading(false);
    }
  };
}

function readPriceRows(rows: Record<string, unknown>[]) {
  // Smart column detection — case-insensitive, multiple aliases
  const normalize = (s: string) =>
    String(s ?? "")
      .toLowerCase()
      .replace(/[\s_-]/g, "");
  const findCol = createFindCol({ normalize });

  const parsed: { articleCode: string; productName: string; quantity: string; pricePerBale: string }[] = [];
  const errors: string[] = [];

  rows.forEach((row, i) => {
    const articleCode = findCol(row, ["articlecode", "code", "article", "artcode", "sku", "ref"]);
    const productName = findCol(row, ["productname", "name", "product", "description", "item", "itemname"]);
    const quantity = findCol(row, ["quantity", "qty", "bales", "count"]);
    const pricePerBale = findCol(row, ["priceperbale", "price", "rate", "unitprice", "saleprice", "sellingprice"]);

    if (!articleCode && !productName) {
      errors.push(factorySalesText("factory-sales.rowMissingArticleCodeAnd", { row: i + 2 }));
      return;
    }
    if (!articleCode) {
      errors.push(factorySalesText("factory-sales.rowMissingArticleCodeSkipped", { row: i + 2 }));
      return;
    }
    if (!productName) {
      errors.push(factorySalesText("factory-sales.rowMissingProductNameSkipped", { row: i + 2 }));
      return;
    }
    const qty = parseInt(quantity);
    if (isNaN(qty) || qty <= 0) {
      errors.push(factorySalesText("factory-sales.rowInvalidQuantitySkipped", { row: i + 2, quantity }));
      return;
    }

    parsed.push({ articleCode, productName, quantity: String(qty), pricePerBale: pricePerBale || "0" });
  });
  return { parsed, errors };
}

function createFindCol({ normalize }: { normalize: (s: string) => string }) {
  return (row: Record<string, unknown>, aliases: string[]): string => {
    const keys = Object.keys(row);
    for (const alias of aliases) {
      const found = keys.find((k) => normalize(k) === alias);
      if (found) return String(row[found] ?? "").trim();
    }
    return "";
  };
}
