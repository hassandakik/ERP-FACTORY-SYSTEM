// Extracted from ./useDataToolsModel.ts to keep that module under the source-size cap.
import { queryClient } from "@/lib/queryClient";
import { utils, writeFile } from "@/lib/excelHelper";
import { useDataToolsModelPart1Part1 } from "./useDataToolsModelPart1Part1";
export type {
  SilentTransferItem,
  SilentTransferWarnItem,
  SilentTransferErrorLine,
} from "./useDataToolsModelPart1Part1";

export function useDataToolsModelPart1() {
  const step1Result = useDataToolsModelPart1Part1();
  const {
    toast,
    selectedCompany,
    appMode,
    modeApiRequest,
    costPriceLocationId,
    setCostPriceLocationId,
    stockLocationId,
    setStockLocationId,
    costPriceImportOpen,
    setCostPriceImportOpen,
    costPriceFile,
    setCostPriceFile,
    costPricePreview,
    setCostPricePreview,
    costPriceErrors,
    setCostPriceErrors,
    isImportingCostPrice,
    setIsImportingCostPrice,
    costPriceImportComplete,
    setCostPriceImportComplete,
    stockImportOpen,
    setStockImportOpen,
    stockFile,
    setStockFile,
    stockPreview,
    setStockPreview,
    stockErrors,
    setStockErrors,
    isImportingStock,
    setIsImportingStock,
    stockImportComplete,
    setStockImportComplete,
    dtCurrentUser,
    silentProdOpen,
    setSilentProdOpen,
    silentProdType,
    setSilentProdType,
    silentProdLocId,
    setSilentProdLocId,
    silentProdItems,
    setSilentProdItems,
    silentProdSearchTerm,
    setSilentProdSearchTerm,
    silentProdApplying,
    setSilentProdApplying,
    silentProdDone,
    setSilentProdDone,
    silentImportMode,
    setSilentImportMode,
    silentImportPreview,
    setSilentImportPreview,
    silentImportLoading,
    setSilentImportLoading,
    silentImportFileRef,
    silentTransferOpen,
    setSilentTransferOpen,
    silentSrcId,
    setSilentSrcId,
    silentDstId,
    setSilentDstId,
    silentFile,
    setSilentFile,
    silentValidItems,
    setSilentValidItems,
    silentWarnItems,
    setSilentWarnItems,
    silentErrorLines,
    setSilentErrorLines,
    silentIncludeWarnings,
    setSilentIncludeWarnings,
    silentParseError,
    setSilentParseError,
    silentStep,
    setSilentStep,
    isSilentParsing,
    setIsSilentParsing,
    isSilentApplying,
    setIsSilentApplying,
    silentAppliedCount,
    setSilentAppliedCount,
    bulkRenameOpen,
    setBulkRenameOpen,
    locations,
    allStockItems,
    silentLocInventory,
    silentLocInventoryLoading,
    downloadCostPriceTemplate,
    handleCostPriceFileChange,
  } = step1Result;

  const handleCostPriceImport = async () => {
    if (!costPriceLocationId) {
      toast({ title: "No Location Selected", description: "Please select a location first", variant: "destructive" });
      return;
    }
    if (costPriceErrors.length > 0) {
      toast({ title: "Cannot Import", description: "Please fix validation errors first", variant: "destructive" });
      return;
    }

    setIsImportingCostPrice(true);
    try {
      const res = await modeApiRequest("POST", `/api/locations/${costPriceLocationId}/import-cost-prices`, {
        updates: costPricePreview,
      });
      const response = await res.json();
      queryClient.invalidateQueries({ queryKey: [`/api/locations/${costPriceLocationId}/inventory`] });
      setCostPriceImportComplete(true);
      toast({ title: "Import Successful", description: `Updated ${response.updated} cost prices.` });
    } catch (error: unknown) {
      toast({
        title: "Import Failed",
        description: error instanceof Error ? error.message : "Failed to import",
        variant: "destructive",
      });
    } finally {
      setIsImportingCostPrice(false);
    }
  };

  const handleCostPriceDialogClose = async () => {
    setCostPriceImportOpen(false);
    setCostPriceFile(null);
    setCostPricePreview([]);
    setCostPriceErrors([]);
    setCostPriceImportComplete(false);
  };

  const downloadStockTemplate = async () => {
    const template = [
      { Item_barcode: "ITEM-001", stockGroupCode: "GRP01", quantity: "100", rate: "50.00", value: "5000.00" },
      { Item_barcode: "ITEM-002", stockGroupCode: "GRP02", quantity: "50", rate: "100.00", value: "5000.00" },
    ];
    const worksheet = utils.json_to_sheet(template);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Stock Import");
    await writeFile(workbook, "stock_import_template.xlsx");
    toast({ title: "Template Downloaded", description: "Use this template to import stock" });
  };
  return {
    allStockItems,
    appMode,
    bulkRenameOpen,
    costPriceErrors,
    costPriceFile,
    costPriceImportComplete,
    costPriceImportOpen,
    costPriceLocationId,
    costPricePreview,
    downloadCostPriceTemplate,
    downloadStockTemplate,
    dtCurrentUser,
    handleCostPriceDialogClose,
    handleCostPriceFileChange,
    handleCostPriceImport,
    isImportingCostPrice,
    isImportingStock,
    isSilentApplying,
    isSilentParsing,
    locations,
    modeApiRequest,
    selectedCompany,
    setBulkRenameOpen,
    setCostPriceImportOpen,
    setCostPriceLocationId,
    setIsImportingStock,
    setIsSilentApplying,
    setIsSilentParsing,
    setSilentAppliedCount,
    setSilentDstId,
    setSilentErrorLines,
    setSilentFile,
    setSilentImportLoading,
    setSilentImportMode,
    setSilentImportPreview,
    setSilentIncludeWarnings,
    setSilentParseError,
    setSilentProdApplying,
    setSilentProdDone,
    setSilentProdItems,
    setSilentProdLocId,
    setSilentProdOpen,
    setSilentProdSearchTerm,
    setSilentProdType,
    setSilentSrcId,
    setSilentStep,
    setSilentTransferOpen,
    setSilentValidItems,
    setSilentWarnItems,
    setStockErrors,
    setStockFile,
    setStockImportComplete,
    setStockImportOpen,
    setStockLocationId,
    setStockPreview,
    silentAppliedCount,
    silentDstId,
    silentErrorLines,
    silentFile,
    silentImportFileRef,
    silentImportLoading,
    silentImportMode,
    silentImportPreview,
    silentIncludeWarnings,
    silentLocInventory,
    silentLocInventoryLoading,
    silentParseError,
    silentProdApplying,
    silentProdDone,
    silentProdItems,
    silentProdLocId,
    silentProdOpen,
    silentProdSearchTerm,
    silentProdType,
    silentSrcId,
    silentStep,
    silentTransferOpen,
    silentValidItems,
    silentWarnItems,
    stockErrors,
    stockFile,
    stockImportComplete,
    stockImportOpen,
    stockLocationId,
    stockPreview,
    toast,
  };
}
