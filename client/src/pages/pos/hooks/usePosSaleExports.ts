import {
  columnsFromOperationalRows,
  exportOperationalWorkbook,
  type OperationalExcelExportInput,
} from "@/lib/operationalExcelExport";
import type { SaleRow, APIInventoryItem, Location } from "../pos-components/posTypes";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posText, posCatalog } from "@/i18n/catalog/pos";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { posDisplayProfit, posProfitCurrency } from "../utils/posCalculations";
interface PosSaleExportsParams {
  rows: SaleRow[];
  currencyCode?: string;
  exchangeRate?: number | null;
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
  exchangeRate = null,
}: PosSaleExportsParams) {
  const { t } = useModuleTranslation(posCatalog);

  const handleExportInventory = usePosInventoryExport({ activeLocation, apiInventory, toast, canSeeFinancials });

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
      await exportDetailedWorkbook(validRows, canSeeFinancials, currencyCode, exchangeRate);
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

export function buildPosInventoryWorkbookSpec(
  apiInventory: APIInventoryItem[],
  activeLocation: Location,
  canSeeFinancials: boolean,
  projection: UsdReportProjection
): OperationalExcelExportInput {
  const avg = posText("pos.avgRate", { currencyCode: projection.currencyCode });
  const total = posText("pos.totalValue", { currencyCode: projection.currencyCode });
  const data = (Array.isArray(apiInventory) ? apiInventory : []).map((item) => ({
    Code: item.stockItemCode || "",
    "Item Name": item.stockItemName || "",
    UOM: item.stockItemUom || "",
    "Stock Qty": Number(item.quantity || 0),
    ...(canSeeFinancials
      ? {
          [avg]: projection.amount(item.averageRate),
          [total]: projection.amount(item.totalValue),
        }
      : {}),
    Group: item.stockGroupName || "",
  }));
  const headers = ["Code", "Item Name", "UOM", "Stock Qty", ...(canSeeFinancials ? [avg, total] : []), "Group"];
  const fileName = "Inventory_" + activeLocation.name.replace(/\s+/g, "_") + "_" + toIsoLocalDate(new Date()) + ".xlsx";
  return {
    title: posText("pos.posInventory"),
    currencyCode: projection.currencyCode,
    fileName,
    filters: [{ label: posText("pos.location2"), value: activeLocation.name }],
    sheets: [
      {
        name: "Inventory",
        columns: columnsFromOperationalRows(data, {
          orderedHeaders: headers,
          types: {
            "Stock Qty": "decimal",
            ...(canSeeFinancials
              ? {
                  [avg]: "money" as const,
                  [total]: "money" as const,
                }
              : {}),
          },
        }),
        rows: data,
      },
    ],
  };
}

export async function exportInventoryWorkbook(
  apiInventory: APIInventoryItem[],
  activeLocation: Location,
  canSeeFinancials: boolean,
  projection: UsdReportProjection
) {
  const spec = buildPosInventoryWorkbookSpec(apiInventory, activeLocation, canSeeFinancials, projection);
  await exportOperationalWorkbook(spec);
  return spec.fileName;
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
    title: posText("pos.posSaleSummary"),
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

export function buildPosDetailedWorkbookSpec(
  validRows: SaleRow[],
  canSeeFinancials: boolean,
  currencyCode: string,
  exchangeRate: number | null
): OperationalExcelExportInput {
  const profitCurrency = posProfitCurrency(currencyCode, exchangeRate);
  const rateHeader = `Rate (${currencyCode})`;
  const profitUnit = posText("pos.pLPerUnit", { profitCurrency });
  const profitTotal = posText("pos.totalPL", { profitCurrency });
  const data = validRows.map((r, i) => ({
    "#": i + 1,
    Code: r.stockItemCode || "",
    Item: r.itemName,
    Qty: r.quantity,
    [rateHeader]: r.rate,
    Amount: r.amount,
    ...(canSeeFinancials
      ? {
          [profitUnit]: posDisplayProfit(r.rateUSD, r.configuredPrice, 1, currencyCode, exchangeRate),
          [profitTotal]: posDisplayProfit(r.rateUSD, r.configuredPrice, r.quantity, currencyCode, exchangeRate),
        }
      : {}),
  }));
  return {
    title: posText("pos.posSaleDetails"),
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
            rateHeader,
            "Amount",
            ...(canSeeFinancials ? [profitUnit, profitTotal] : []),
          ],
          formats: {
            [rateHeader]: { numberFormat: "unit-price", numberFormatOptions: { currencyCode } },
            ...(canSeeFinancials
              ? {
                  [profitUnit]: { numberFormatOptions: { currencyCode: profitCurrency } },
                  [profitTotal]: { numberFormatOptions: { currencyCode: profitCurrency } },
                }
              : {}),
          },
          types: {
            "#": "integer",
            Qty: "decimal",
            [rateHeader]: "money",
            Amount: "money",
            ...(canSeeFinancials ? { [profitUnit]: "money" as const, [profitTotal]: "money" as const } : {}),
          },
        }),
        rows: data,
      },
    ],
  };
}

export function exportDetailedWorkbook(
  validRows: SaleRow[],
  canSeeFinancials: boolean,
  currencyCode: string,
  exchangeRate: number | null
) {
  return exportOperationalWorkbook(
    buildPosDetailedWorkbookSpec(validRows, canSeeFinancials, currencyCode, exchangeRate)
  );
}

function usePosInventoryExport({
  activeLocation,
  apiInventory,
  toast,
  canSeeFinancials,
}: Pick<PosSaleExportsParams, "activeLocation" | "apiInventory" | "toast" | "canSeeFinancials">) {
  const inventoryProjection = useUsdReportProjection();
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
      const fileName = await exportInventoryWorkbook(
        apiInventory,
        activeLocation,
        canSeeFinancials,
        inventoryProjection
      );
      toast({
        title: t("pos.usePosInvoiceActions.exportSuccessful"),
        description: posText("pos.downloadedFilename", { fileName }),
      });
    } catch {
      toast({
        title: t("pos.usePosInvoiceActions.exportFailed"),
        description: t("pos.usePosInvoiceActions.couldNotExportInventory"),
        variant: "destructive",
      });
    }
  };
  return handleExportInventory;
}
