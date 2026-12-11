import { columnsFromOperationalRows, exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import type { SaleRow, APIInventoryItem, Location } from "../pos-components/posTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
interface PosSaleExportsParams {
  rows: SaleRow[];
  currencyCode?: string;
  activeLocation: Location | null;
  apiInventory: APIInventoryItem[];
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  /** Derived from the current authenticated user; no cost values in restricted exports. */
  canSeeFinancials: boolean;
}

/**
 * The POS header spreadsheet exports: shop inventory, sale summary and sale
 * detail. (Receipt and stock-report printing live with their dialogs in ../sale.)
 */
export function usePosSaleExports({
  rows,
  activeLocation,
  apiInventory,
  toast,
  canSeeFinancials,
  currencyCode = "USD",
}: PosSaleExportsParams) {
  const { t } = useModuleTranslation(posCatalog);

  // ISSUE 8: Export inventory as Excel
  const handleExportInventory = async () => {
    if (!activeLocation) {
      toast({
        title: t("pos.usePosInvoiceActions.noLocation"),
        description: t("pos.usePosInvoiceActions.selectALocationFirst"),
        variant: "destructive",
      });
      return;
    }
    try {
      const fileName = await exportInventoryWorkbook(apiInventory, activeLocation, canSeeFinancials);
      toast({ title: t("pos.usePosInvoiceActions.exportSuccessful"), description: "Downloaded " + fileName });
    } catch {
      toast({
        title: t("pos.usePosInvoiceActions.exportFailed"),
        description: t("pos.usePosInvoiceActions.couldNotExportInventory"),
        variant: "destructive",
      });
    }
  };

  const handleSummaryExport = async () => {
    const validRows = rows.filter((r) => r.stockItemId && r.quantity > 0);
    if (validRows.length === 0) {
      toast({
        title: t("pos.usePosInvoiceActions.nothingToExport"),
        description: t("pos.usePosInvoiceActions.addItemsFirst"),
        variant: "destructive",
      });
      return;
    }
    try {
      await exportSummaryWorkbook(validRows, currencyCode);
      toast({ title: t("pos.usePosInvoiceActions.summaryExported") });
    } catch {
      toast({
        title: t("pos.usePosInvoiceActions.exportFailed"),
        description: t("pos.usePosInvoiceActions.couldNotExportPosSummary"),
        variant: "destructive",
      });
    }
  };

  const handleDetailedExport = async () => {
    const validRows = rows.filter((r) => r.stockItemId && r.quantity > 0);
    if (validRows.length === 0) {
      toast({
        title: t("pos.usePosInvoiceActions.nothingToExport"),
        description: t("pos.usePosInvoiceActions.addItemsFirst"),
        variant: "destructive",
      });
      return;
    }
    try {
      await exportDetailedWorkbook(validRows, canSeeFinancials, currencyCode);
      toast({ title: t("pos.usePosInvoiceActions.detailedExportDownloaded") });
    } catch {
      toast({
        title: t("pos.usePosInvoiceActions.exportFailed"),
        description: t("pos.usePosInvoiceActions.couldNotExportPosDetails"),
        variant: "destructive",
      });
    }
  };

  return { onInventory: handleExportInventory, onSummary: handleSummaryExport, onDetailed: handleDetailedExport };
}

async function exportInventoryWorkbook(
  apiInventory: APIInventoryItem[],
  activeLocation: Location,
  canSeeFinancials: boolean
) {
  const data = (Array.isArray(apiInventory) ? apiInventory : []).map((item) => ({
    Code: item.stockItemCode || "",
    "Item Name": item.stockItemName || "",
    UOM: item.stockItemUom || "",
    "Stock Qty": Number(item.quantity || 0),
    ...(canSeeFinancials
      ? {
          "Avg Rate (USD)": Number(item.averageRate || 0),
          "Total Value (USD)": Number(item.totalValue || 0),
        }
      : {}),
    Group: item.stockGroupName || "",
  }));
  const headers = [
    "Code",
    "Item Name",
    "UOM",
    "Stock Qty",
    ...(canSeeFinancials ? ["Avg Rate (USD)", "Total Value (USD)"] : []),
    "Group",
  ];
  const fileName = "Inventory_" + activeLocation.name.replace(/\s+/g, "_") + "_" + toIsoLocalDate(new Date()) + ".xlsx";
  await exportOperationalWorkbook({
    title: "POS Inventory",
    fileName,
    filters: [{ label: "Location", value: activeLocation.name }],
    sheets: [
      {
        name: "Inventory",
        columns: columnsFromOperationalRows(data, {
          orderedHeaders: headers,
          types: {
            "Stock Qty": "decimal",
            ...(canSeeFinancials
              ? {
                  "Avg Rate (USD)": "money" as const,
                  "Total Value (USD)": "money" as const,
                }
              : {}),
          },
        }),
        rows: data,
      },
    ],
  });
  return fileName;
}

function exportSummaryWorkbook(validRows: SaleRow[], currencyCode: string) {
  const data = validRows.map((r, i) => ({
    "#": i + 1,
    Item: r.itemName,
    Qty: r.quantity,
    Rate: r.rate,
    Amount: r.amount,
  }));
  return exportOperationalWorkbook({
    title: "POS Sale Summary",
    currencyCode,
    fileName: "POS_Summary_" + toIsoLocalDate(new Date()) + ".xlsx",
    sheets: [
      {
        name: "Summary",
        columns: columnsFromOperationalRows(data, {
          orderedHeaders: ["#", "Item", "Qty", "Rate", "Amount"],
          types: { "#": "integer", Qty: "decimal", Rate: "money", Amount: "money" },
        }),
        rows: data,
      },
    ],
  });
}

function exportDetailedWorkbook(validRows: SaleRow[], canSeeFinancials: boolean, currencyCode: string) {
  const data = validRows.map((r, i) => {
    const cfgUSD = r.configuredPrice ?? 0;
    const plBale = r.rateUSD - cfgUSD;
    return {
      "#": i + 1,
      Code: r.stockItemCode || "",
      Item: r.itemName,
      Qty: r.quantity,
      "Rate (USD)": r.rateUSD,
      Amount: r.amount,
      ...(canSeeFinancials
        ? {
            "P/L per unit (USD)": cfgUSD > 0 ? plBale : null,
            "Total P/L (USD)": cfgUSD > 0 ? plBale * r.quantity : null,
          }
        : {}),
    };
  });
  return exportOperationalWorkbook({
    title: "POS Sale Details",
    currencyCode,
    fileName: "POS_Detailed_" + toIsoLocalDate(new Date()) + ".xlsx",
    sheets: [
      {
        name: "Detailed",
        columns: columnsFromOperationalRows(data, {
          orderedHeaders: [
            "#",
            "Code",
            "Item",
            "Qty",
            "Rate (USD)",
            "Amount",
            ...(canSeeFinancials ? ["P/L per unit (USD)", "Total P/L (USD)"] : []),
          ],
          formats: {
            "Rate (USD)": { numberFormatOptions: { currencyCode: "USD" } },
            "P/L per unit (USD)": { numberFormatOptions: { currencyCode: "USD" } },
            "Total P/L (USD)": { numberFormatOptions: { currencyCode: "USD" } },
          },
          types: {
            "#": "integer",
            Qty: "decimal",
            "Rate (USD)": "money",
            Amount: "money",
            ...(canSeeFinancials ? { "P/L per unit (USD)": "money" as const, "Total P/L (USD)": "money" as const } : {}),
          },
        }),
        rows: data,
      },
    ],
  });
}
