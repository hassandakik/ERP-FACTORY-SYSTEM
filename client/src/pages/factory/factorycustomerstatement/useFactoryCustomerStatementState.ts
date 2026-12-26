// Extracted from ./FactoryCustomerStatement.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import * as XLSX from "xlsx-js-style";
import { downloadPriceListTemplate, parsePriceListRows, type PriceListLine } from "./statementHelpers";
import { useFactoryCustomerStatementData } from "./useFactoryCustomerStatementData";
import { API } from "@/lib/api/endpoints";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { factoryCustomerStatementColumns } from "./factoryCustomerStatementColumns";
import { useToolbarHistory } from "./useToolbarHistory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function useFactoryCustomerStatementState() {
  const {
    accessReady,
    companyId,
    activeCustomerTab,
    addPriceDestination,
    customerId,
    deletePriceMutation,
    draftNote,
    fileInputRef,
    filterDateFrom,
    filterDateTo,
    filterDestination,
    formatDisplayDate,
    accessQuery,
    statementQuery,
    navigate,
    newCode,
    newDestination,
    newPrice,
    priceDestination,
    priceDestinationsQuery,
    priceEdits,
    priceListQuery,
    recordChanges,
    rowNotes,
    saveNoteMutation,
    savePricesMutation,
    savingRowNote,
    selectPriceDestination,
    setDraftNote,
    setFilterDateFrom,
    setFilterDateTo,
    setFilterDestination,
    setNewCode,
    setNewDestination,
    setNewPrice,
    setPriceEdits,
    setRequestedCustomerTab,
    setRowNotes,
    setSavingRowNote,
    showPriceListTab,
    showStatementTab,
    statement,
    toast,
  } = useFactoryCustomerStatementData();
  const {
    filteredHistory,
    handleExcelUpload,
    handlePriceListTemplateDownload,
    handleSavePrices,
    hasFilters,
    hasPriceEdits,
    saveRowNote,
    statementRules,
    totals,
  } = useFactoryCustomerStatementActions({
    companyId,
    customerId,
    filterDateFrom,
    filterDateTo,
    filterDestination,
    newCode,
    newPrice,
    priceDestination,
    priceEdits,
    recordChanges,
    savePricesMutation,
    setSavingRowNote,
    statement,
    toast,
  });
  const historyFilters = {
    filterDateFrom,
    filterDateTo,
    filterDestination,
    setFilterDateFrom,
    setFilterDateTo,
    setFilterDestination,
  };
  return {
    accessReady,
    companyId,
    activeCustomerTab,
    addPriceDestination,
    customerId,
    deletePriceMutation,
    draftNote,
    fileInputRef,
    ...historyFilters,
    filteredHistory,
    formatDisplayDate,
    handleExcelUpload,
    handlePriceListTemplateDownload,
    handleSavePrices,
    hasFilters,
    hasPriceEdits,
    accessQuery,
    statementQuery,
    navigate,
    newCode,
    newDestination,
    newPrice,
    priceDestination,
    priceDestinationsQuery,
    priceEdits,
    priceListQuery,
    recordChanges,
    rowNotes,
    saveNoteMutation,
    savePricesMutation,
    saveRowNote,
    savingRowNote,
    selectPriceDestination,
    setDraftNote,
    setNewCode,
    setNewDestination,
    setNewPrice,
    setPriceEdits,
    setRequestedCustomerTab,
    setRowNotes,
    showPriceListTab,
    showStatementTab,
    statement,
    statementRules,
    totals,
  };
}

function useFactoryCustomerStatementActions({
  companyId,
  customerId,
  filterDateFrom,
  filterDateTo,
  filterDestination,
  newCode,
  newPrice,
  priceDestination,
  priceEdits,
  recordChanges,
  savePricesMutation,
  setSavingRowNote,
  statement,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryCustomerStatementData>>,
  | "companyId"
  | "customerId"
  | "filterDateFrom"
  | "filterDateTo"
  | "filterDestination"
  | "newCode"
  | "newPrice"
  | "priceDestination"
  | "priceEdits"
  | "recordChanges"
  | "savePricesMutation"
  | "setSavingRowNote"
  | "statement"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const saveRowNote = async (entryId: number | string, note: string) => {
    // Voucher-entry rows have string IDs ("ve-N") — they have no customerBalances record to update
    if (typeof entryId === "string" || !recordChanges.allowed) return;
    const original = statement?.balanceHistory.find((e) => e.id === entryId)?.rowNote ?? "";
    if (note === original) return;
    setSavingRowNote(entryId);
    try {
      await apiRequest("PATCH", `/api/factory/customers/${customerId}/balance/${entryId}/note`, { rowNote: note });
      void queryClient.invalidateQueries({ queryKey: [API.factory.customers.path] });
    } catch {
      toast({ title: t("factory-sales.failedToSaveRow"), variant: "destructive" });
    } finally {
      setSavingRowNote(null);
    }
  };

  const toolbarHistory = useToolbarHistory(statement, filterDestination, filterDateFrom, filterDateTo);
  // Column rules run after the toolbar; the totals bar follows the shown rows as it followed the toolbar.
  const statementRules = useToolbarColumnRules(
    toolbarHistory,
    factoryCustomerStatementColumns,
    `factory-customer-statement:${companyId ?? "none"}:${customerId ?? "none"}`,
    "factory-customer-statement",
    t("factory-sales.statement")
  );
  const filteredHistory = statementRules.filteredRows;

  const totals = useMemo(() => statementTotals(filteredHistory), [filteredHistory]);

  const hasFilters = filterDestination || filterDateFrom || filterDateTo;

  const handlePriceListTemplateDownload = async () => {
    try {
      await downloadPriceListTemplate();
    } catch {
      toast({ title: t("factory-sales.failedToDownloadPrice"), variant: "destructive" });
    }
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !priceDestination) return;
    // Capture the scope before FileReader completes so an import cannot land
    // in whichever destination happens to be selected later.
    const destination = priceDestination;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        const lines = parsePriceListRows(rows);
        if (lines.length === 0) {
          toast({
            title: t("factory-sales.noValidRowsFound"),
            description: t("factory-sales.excelMustHaveColumns"),
            variant: "destructive",
          });
          return;
        }
        savePricesMutation.mutate({ destination, lines });
      } catch {
        toast({ title: t("factory-sales.failedToReadFile"), variant: "destructive" });
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = "";
  };

  const handleSavePrices = () => {
    if (!priceDestination) return;
    // Save only edited/new rows: resending stale unchanged prices can overwrite
    // a newer explicit save from another screen.
    const lines: PriceListLine[] = [];
    for (const [articleCode, value] of Object.entries(priceEdits)) {
      const price = Number(value);
      if (!Number.isFinite(price) || price <= 0) {
        toast({
          title: t("factory-sales.enterAValidPositive", { articleCode: String(articleCode) }),
          variant: "destructive",
        });
        return;
      }
      lines.push({ articleCode, pricePerBale: price });
    }
    if (newCode.trim() && newPrice) {
      const price = Number(newPrice);
      if (!Number.isFinite(price) || price <= 0) {
        toast({ title: t("factory-sales.enterAValidPositive2"), variant: "destructive" });
        return;
      }
      lines.push({ articleCode: newCode.trim(), pricePerBale: price });
    }
    if (lines.length === 0) {
      toast({ title: t("factory-sales.noValidPricesTo"), variant: "destructive" });
      return;
    }
    savePricesMutation.mutate({ destination: priceDestination, lines });
  };

  const hasPriceEdits = Object.keys(priceEdits).length > 0 || (newCode.trim() !== "" && newPrice !== "");
  return {
    filteredHistory,
    handleExcelUpload,
    handlePriceListTemplateDownload,
    handleSavePrices,
    hasFilters,
    hasPriceEdits,
    saveRowNote,
    statementRules,
    totals,
  };
}

/** Totals of the rows shown. */
function statementTotals(rows: ReturnType<typeof useToolbarHistory>) {
  let totalBales = 0;
  let totalAmountDebit = 0;
  let totalAmountCredit = 0;
  let totalKg = 0;
  for (const entry of rows) {
    totalAmountDebit += parseFloat(entry.debitAmount || "0");
    totalAmountCredit += parseFloat(entry.creditAmount || "0");
    if (entry.totalQtyBales != null) totalBales += entry.totalQtyBales;
    if (entry.totalWeightKg != null) totalKg += entry.totalWeightKg;
  }
  return { totalBales, totalAmountDebit, totalAmountCredit, totalKg };
}
