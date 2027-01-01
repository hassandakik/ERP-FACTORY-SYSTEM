// Extracted from ./CombinedImportDialog.tsx
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Location } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { combinedImportCatalog } from "@/i18n/catalog/combined-import";
import { refreshGroups } from "@/lib/refreshGroups";
import { useSaveAction } from "@/hooks/use-save-action";

interface OpeningBalanceImportResult {
  message?: string;
}

export interface CombinedImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const combinedImportSchema = z.object({
  tab: z.enum(["opening", "prices", "items"]),
  pricesFile: z.custom<File | null>(),
  openingFile: z.custom<File | null>(),
  selectedLocation: z.string(),
});

export function useCombinedImportDialogState({ onOpenChange }: Pick<CombinedImportDialogProps, "onOpenChange">) {
  const { t } = useModuleTranslation(combinedImportCatalog);
  const form = useFormDialogForm(combinedImportSchema, {
    tab: "opening",
    pricesFile: null,
    openingFile: null,
    selectedLocation: "",
  });
  const [tab, setTab] = useFormDialogValue(form, "tab");
  const [pricesFile, setPricesFile] = useFormDialogValue(form, "pricesFile");
  const [openingFile, setOpeningFile] = useFormDialogValue(form, "openingFile");
  const [selectedLocation, setSelectedLocation] = useFormDialogValue(form, "selectedLocation");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isProcessingOpening, setIsProcessingOpening] = useState(false);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const newItemsImportHref =
    selectedCompany?.companyType === "properties" ? "/properties/import-stock-items" : "/import-stock-items";

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const importMutation = useSaveAction({
    mutationFn: async (data: Array<{ barcode: string; sellingPrice: string; locationId?: number }>) => {
      const res = await apiRequest("POST", "/api/stock-items/bulk-update-prices", { prices: data });
      return res.json() as Promise<{ message: string; updated: number; notFound: number }>;
    },
    invalidate: [...refreshGroups.stockItems, ["/api/stock-item-location-prices"]],
    success: (result) => ({
      title: result.updated === 0 ? t("combined-import.noItemsUpdated") : t("combined-import.importComplete"),
      description: result.message,
      variant: result.updated === 0 ? "destructive" : "default",
    }),
    onSaved: () => {
      setPricesFile(null);
      setIsProcessing(false);
    },
    errorTitle: t("combined-import.importFailed"),
    errorFallback: t("combined-import.failedImportPrices"),
    onFailed: () => setIsProcessing(false),
  });

  const openingBalanceMutation = useSaveAction({
    mutationFn: async (
      data: Array<{ barcode: string; openingQty: string; openingRate: string; openingValue: string }>
    ) => {
      const response = await apiRequest("POST", "/api/stock-items/import-opening-balances", { openingBalances: data });
      return response.json() as Promise<OpeningBalanceImportResult>;
    },
    invalidate: [...refreshGroups.stockItems, ["/api/reports/net-profit-statement"]],
    success: (result) => ({
      title: t("combined-import.imported"),
      description: result.message || t("combined-import.openingBalances"),
    }),
    onSaved: () => {
      setOpeningFile(null);
      setIsProcessingOpening(false);
      onOpenChange(false);
    },
    errorTitle: t("combined-import.importFailed"),
    errorFallback: t("combined-import.failedImportOpening"),
    onFailed: () => setIsProcessingOpening(false),
  });

  const downloadPricesTemplate = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const template = [
      { "Barcode (Item Code)": "ITEM-001", "Selling Price": 100.0 },
      { "Barcode (Item Code)": "ITEM-002", "Selling Price": 200.0 },
    ];

    const ws = utils.json_to_sheet(template);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Prices");
    await writeFile(wb, "selling_prices_template.xlsx");

    toast({ title: t("combined-import.templateDownloaded"), description: t("combined-import.useTemplatePrepare") });
  };

  const handlePricesFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setPricesFile(e.target.files[0]);
    }
  };

  const handleImportPrices = async () => {
    const { read, utils } = await import("@/lib/excelHelper");
    if (!pricesFile) {
      toast({
        title: t("combined-import.missingInformation"),
        description: t("combined-import.pleaseSelectFile"),
        variant: "destructive",
      });
      return;
    }

    if (!selectedLocation) {
      toast({
        title: t("combined-import.missingInformation"),
        description: t("combined-import.pleaseSelectLocation"),
        variant: "destructive",
      });
      return;
    }

    setIsProcessing(true);
    try {
      const arrayBuffer = await pricesFile.arrayBuffer();
      const workbook = await read(arrayBuffer);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const data = utils.sheet_to_json(worksheet) as Array<{
        Barcode?: string;
        "Barcode (Item Code)"?: string;
        "Selling Price"?: string | number;
      }>;

      if (data.length === 0) {
        toast({
          title: t("combined-import.importFailed"),
          description: t("combined-import.noDataFoundFile"),
          variant: "destructive",
        });
        setIsProcessing(false);
        return;
      }

      const prices = data
        .map((row) => ({
          barcode: String(row["Barcode (Item Code)"] || row.Barcode || "").trim(),
          sellingPrice: String(row["Selling Price"] ?? "").trim(),
          locationId: parseInt(selectedLocation),
        }))
        .filter((item) => item.barcode);

      if (prices.length === 0) {
        toast({
          title: t("combined-import.importFailed"),
          description: t("combined-import.noValidBarcode"),
          variant: "destructive",
        });
        setIsProcessing(false);
        return;
      }

      importMutation.mutate(prices);
    } catch (error) {
      toast({
        title: t("combined-import.importFailed"),
        description: getErrorDetails(error).message || t("combined-import.failedReadFile"),
        variant: "destructive",
      });
      setIsProcessing(false);
    }
  };

  const downloadOpeningTemplate = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const template = [
      { Barcode: "BAR001", Qty: 100, Rate: 10.5, "Total Value": 1050.0 },
      { Barcode: "BAR002", Qty: 50, Rate: 25.0, "Total Value": 1250.0 },
    ];

    const ws = utils.json_to_sheet(template);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Opening Balances");
    await writeFile(wb, "opening_balances_template.xlsx");

    toast({
      title: t("combined-import.templateDownloaded"),
      description: t("combined-import.useTemplatePrepareOpening"),
    });
  };

  const handleOpeningFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setOpeningFile(e.target.files[0]);
    }
  };

  const handleImportOpening = async () => {
    const { read, utils } = await import("@/lib/excelHelper");
    if (!openingFile) {
      toast({
        title: t("combined-import.missingInformation"),
        description: t("combined-import.pleaseSelectFile"),
        variant: "destructive",
      });
      return;
    }

    setIsProcessingOpening(true);
    try {
      const arrayBuffer = await openingFile.arrayBuffer();
      const workbook = await read(arrayBuffer);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const data = utils.sheet_to_json(worksheet) as Array<{
        Barcode?: string;
        Qty?: string | number;
        Rate?: string | number;
        "Total Value"?: string | number;
      }>;

      if (data.length === 0) {
        toast({
          title: t("combined-import.importFailed"),
          description: t("combined-import.noDataFoundFile"),
          variant: "destructive",
        });
        setIsProcessingOpening(false);
        return;
      }

      const openingBalances = data
        .map((row) => ({
          barcode: String(row.Barcode || "").trim(),
          openingQty: String(row.Qty || "0").trim(),
          openingRate: String(row.Rate || "0").trim(),
          openingValue: String(row["Total Value"] || "0").trim(),
        }))
        .filter((item) => item.barcode);

      if (openingBalances.length === 0) {
        toast({
          title: t("combined-import.importFailed"),
          description: t("combined-import.noValidBarcode"),
          variant: "destructive",
        });
        setIsProcessingOpening(false);
        return;
      }

      openingBalanceMutation.mutate(openingBalances);
    } catch (error) {
      toast({
        title: t("combined-import.importFailed"),
        description: getErrorDetails(error).message || t("combined-import.failedReadFile"),
        variant: "destructive",
      });
      setIsProcessingOpening(false);
    }
  };
  return {
    form,
    tab,
    setTab,
    pricesFile,
    openingFile,
    selectedLocation,
    setSelectedLocation,
    isProcessing,
    isProcessingOpening,
    newItemsImportHref,
    locations,
    downloadPricesTemplate,
    handlePricesFileChange,
    handleImportPrices,
    downloadOpeningTemplate,
    handleOpeningFileChange,
    handleImportOpening,
  };
}
