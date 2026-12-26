// Extracted from ./ContainerSpView.tsx to keep that module under the source-size cap.
import {
  columnsFromOperationalRows,
  exportOperationalWorkbook,
  type OperationalExcelSheet,
} from "@/lib/operationalExcelExport";
import { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { useContainerSpViewControls, type ContainerSpViewProps } from "./useContainerSpViewControls";
import { useCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { spContainerColumns } from "./containerSpColumnHeaders";
import { containersText as t, containersText, containersCatalog } from "@/i18n/catalog/containers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { type SpContainerWithLines } from "@/pages/containers/types";
export type { ContainerSpViewProps } from "./useContainerSpViewControls";

export function useContainerSpViewState({
  spContainersList,
  allContainers,
  suppliers,
  searchTerm,
  setSearchTerm,
  isSpLoading,
  setLocation,
  formatDisplayDate,
  canExportCosts,
  hasLoadedSources,
}: ContainerSpViewProps) {
  const { t: mt } = useModuleTranslation(containersCatalog);
  const {
    toast,
    formatAmount,
    selectedContainer,
    setSelectedContainer,
    statusFilter,
    setStatusFilter,
    setSupplierFilter,
    supplierFilter,
    recordChanges,
    canCancel,
    cancelContainer,
    allSpItems,
    visibleContainers,
    otwContainers,
    offloadedContainers,
    totalValue,
    supplierNames,
    filtered,
  } = useContainerSpViewControls({ spContainersList, allContainers, suppliers, searchTerm });
  const { selectedCompany } = useCompany();
  const columnRules = useToolbarColumnRules(
    hasLoadedSources ? filtered : [],
    spContainerColumns,
    `sp-containers:${selectedCompany?.id ?? "none"}`,
    "sp-containers",
    mt("containers.containerColumnFilters")
  );
  // Both exports follow the visible list, as they followed the toolbar before.
  const shown = hasLoadedSources ? columnRules.filteredRows : filtered;

  const exportContainers = async (full: boolean) => {
    try {
      const companyScope = captureCompanyReadSnapshot();
      assertCompanyReadSnapshot(companyScope);
      const outputSheets: OperationalExcelSheet[] = buildOutputSheets(shown, formatDisplayDate, canExportCosts);
      if (full) {
        const detailRows: Record<string, string | number>[] = [];
        for (const c of shown) {
          if (c._source === "sp") {
            const native = spContainersList.find((item) => item.id === c.id);
            if (!native) continue;
            const factor = 1 - parseFloat(native.discountPct ?? "0") / 100;
            const addNativeLines = () => {
              for (const line of native.lines ?? []) {
                const quantity = parseFloat(line.qty ?? "0");
                const rate = parseFloat(line.unitRateUsd ?? "0") * factor;
                detailRows.push({
                  Container: native.containerNumber || "",
                  Invoice: native.invoiceNumber || "",
                  Supplier: native.supplierName || "",
                  "Item Name": line.description || line.articleCode,
                  Quantity: quantity,
                  ...(canExportCosts ? { "Rate (USD)": rate, "Total (USD)": quantity * rate } : {}),
                });
              }
            };
            addNativeLines();
            const updateDetailRows = () => {
              if (canExportCosts) {
                const addInvoiceCharges = () => {
                  addInvoiceChargeRows(native, detailRows);
                };
                addInvoiceCharges();
              }
            };
            updateDetailRows();
          } else {
            assertCompanyReadSnapshot(companyScope);
            const resolveCompanyScopeId = () =>
              companyScope.companyId !== null ? `?companyId=${companyScope.companyId}` : "";
            const url = "/api/containers/" + c.id + resolveCompanyScopeId();
            const response = await fetch(url, { credentials: "include" });
            const validateResponseOk = () => {
              if (!response.ok)
                throw new Error(containersText("containers.cannotExportErpContainer", { displayName: c.displayName }));
            };
            validateResponseOk();
            const detail = (await response.json()) as {
              pos?: { items?: { itemName?: string; quantity?: string; rate?: string; lineTotal?: string }[] }[];
            };
            const groupDetailsByPosition = () => {
              for (const po of detail.pos ?? []) {
                for (const item of po.items ?? []) {
                  detailRows.push({
                    Container: c.displayName,
                    Invoice: "",
                    Supplier: c.supplierName,
                    "Item Name": item.itemName || "",
                    Quantity: Number(item.quantity || 0),
                    ...(canExportCosts
                      ? { "Rate (USD)": Number(item.rate || 0), "Total (USD)": Number(item.lineTotal || 0) }
                      : {}),
                  });
                }
              }
            };
            groupDetailsByPosition();
          }
        }
        appendDetailRows(detailRows, outputSheets, canExportCosts);
      }
      assertCompanyReadSnapshot(companyScope);
      const buildExportOperationalWorkbookInput = () => ({
        title: full ? containersText("containers.containersFullDetails") : containersText("containers.containers"),
        fileName: full ? "containers_full_export.xlsx" : "containers.xlsx",
        filters: [
          { label: containersText("containers.search"), value: searchTerm || "All" },
          { label: containersText("containers.status"), value: statusFilter },
        ],
        sheets: outputSheets,
      });
      await exportOperationalWorkbook(buildExportOperationalWorkbookInput());
    } catch (error) {
      toast({
        title: t("containers.exportFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };
  const containerFilters = {
    searchTerm,
    setSearchTerm,
    setStatusFilter,
    setSupplierFilter,
    statusFilter,
    supplierFilter,
  };
  return {
    allSpItems,
    canCancel,
    cancelContainer,
    columnRules,
    exportContainers,
    filtered: shown,
    formatAmount,
    formatDisplayDate,
    isSpLoading,
    offloadedContainers,
    otwContainers,
    recordChanges,
    ...containerFilters,
    selectedContainer,
    setLocation,
    setSelectedContainer,
    supplierNames,
    totalValue,
    visibleContainers,
  };
}

function addInvoiceChargeRows(native: SpContainerWithLines, detailRows: Record<string, string | number>[]) {
  for (const charge of spContainerInvoiceChargeLines(native)) {
    detailRows.push({
      Container: native.containerNumber || "",
      Invoice: native.invoiceNumber || "",
      Supplier: native.supplierName || "",
      "Item Name": charge.description,
      Quantity: 1,
      "Rate (USD)": charge.amountUsd,
      "Total (USD)": charge.amountUsd,
    });
  }
  detailRows.push({
    Container: native.containerNumber || "",
    Invoice: native.invoiceNumber || "",
    Supplier: native.supplierName || "",
    "Item Name": containersText("containers.recordedInvoiceTotal"),
    Quantity: Number(native.totalQty || 0),
    "Rate (USD)": 0,
    "Total (USD)": Number(native.invoiceTotalUsd || 0),
  });
}

function buildOutputSheets(
  shown: import("./useContainerSpViewControls").SpContainerRowView[],
  formatDisplayDate: ContainerSpViewProps["formatDisplayDate"],
  canExportCosts: boolean
) {
  const summary = shown.map((c) => ({
    "Container Number": c.displayName,
    "Invoice / PO": c._source === "sp" ? (c.subName ?? c.displayName) : "",
    Supplier: c.supplierName,
    Status: c.statusLabel,
    "Import / Invoice Date": formatDisplayDate(c.date),
    ...(canExportCosts ? { "Total (USD)": c.totalUsd } : {}),
    Source: c._source === "sp" ? containersText("containers.supplierPartner") : "ERP",
  }));
  const outputSheets: OperationalExcelSheet[] = [
    {
      name: containersText("containers.containers"),
      rows: summary,
      columns: columnsFromOperationalRows(summary, {
        orderedHeaders: [
          "Container Number",
          "Invoice / PO",
          "Supplier",
          "Status",
          "Import / Invoice Date",
          ...(canExportCosts ? ["Total (USD)"] : []),
          "Source",
        ],
        types: { "Total (USD)": "money" },
      }),
    },
  ];
  return outputSheets;
}

function appendDetailRows(
  detailRows: Record<string, string | number>[],
  outputSheets: OperationalExcelSheet[],
  canExportCosts: boolean
) {
  const details = detailRows.length ? detailRows : [{ Message: containersText("containers.noLineItems") }];
  outputSheets.push({
    name: "Line Items",
    rows: details,
    columns: columnsFromOperationalRows(details, {
      orderedHeaders: detailRows.length
        ? [
            "Container",
            "Invoice",
            "Supplier",
            "Item Name",
            "Quantity",
            ...(canExportCosts ? ["Rate (USD)", "Total (USD)"] : []),
          ]
        : ["Message"],
      types: {
        Quantity: "decimal",
        "Rate (USD)": "money",
        "Total (USD)": "money",
      },
    }),
  });
}
