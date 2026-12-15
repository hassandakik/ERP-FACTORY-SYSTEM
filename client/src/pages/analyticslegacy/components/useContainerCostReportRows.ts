import { useMemo } from "react";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { ReportContainer } from "../types";
import type { SupplierGroup } from "./ContainerReportCostSummary";

type CostField = "container" | "supplier" | "company" | "status" | "date";
type DateLabel = "Import Date" | "Offload Date";

const importDate = (c: ReportContainer) => c.importDate || null;
const offloadDate = (c: ReportContainer) => c.offloadDate || null;

/**
 * Container cost report rules. Grand Total, Offloading & Extras and Total
 * Container Cost are amounts and are never filter options; Company is offered
 * only when the report lists every accessible company.
 */
function costColumns(dateLabel: DateLabel, withCompany: boolean) {
  const fields: readonly CostField[] = withCompany
    ? ["container", "supplier", "company", "status", "date"]
    : ["container", "supplier", "status", "date"];
  return defineLoadedTableColumns<ReportContainer, CostField>(
    fields,
    { container: "Container #", supplier: "Supplier", company: "Company", status: "Status", date: dateLabel },
    { container: "text", supplier: "text", company: "text", status: "text", date: "date" },
    {
      container: (c) => c.containerNumber || null,
      supplier: (c) => c.supplierName || null,
      company: (c) => c.companyName || null,
      status: (c) => c.status || null,
      date: dateLabel === "Offload Date" ? offloadDate : importDate,
    }
  );
}

const COST_COLUMNS = {
  "Import Date": { all: costColumns("Import Date", true), one: costColumns("Import Date", false) },
  "Offload Date": { all: costColumns("Offload Date", true), one: costColumns("Offload Date", false) },
} as const;

const money = (value: string | null | undefined) => parseFloat(value || "0");

/** Visible containers grouped by supplier A–Z, newest first inside each group, with subtotals. */
function groupBySupplier(visible: ReportContainer[], getDate: (c: ReportContainer) => string): SupplierGroup[] {
  const bySupplier = new Map<number, SupplierGroup>();
  for (const c of visible) {
    const group = bySupplier.get(c.supplierId) ?? {
      supplierId: c.supplierId,
      supplierName: c.supplierName,
      containers: [],
      grandTotal: 0,
      offloadingCharges: 0,
      totalContainerCost: 0,
    };
    group.containers.push(c);
    group.grandTotal += money(c.grandTotal);
    group.offloadingCharges += money(c.offloadingCharges);
    group.totalContainerCost += money(c.totalContainerCost);
    bySupplier.set(c.supplierId, group);
  }
  const groups = [...bySupplier.values()].sort((a, b) => a.supplierName.localeCompare(b.supplierName));
  for (const group of groups) group.containers.sort((a, b) => getDate(b).localeCompare(getDate(a)));
  return groups;
}

/**
 * The ERP container cost report over the complete container report response. The supplier picker runs first, then the column rules; supplier
 * groups, subtotals and the totals follow the visible containers, as they
 * already followed the supplier picker.
 */
export function useContainerCostReportRows({
  containers,
  supplierIds,
  status,
  allCompanies,
  scope,
}: {
  containers: ReportContainer[];
  supplierIds: number[];
  status: string;
  allCompanies: string;
  scope: string;
}) {
  const dateCol: DateLabel = status === "Offloaded" ? "Offload Date" : "Import Date";
  const isAllCompanies = allCompanies === "all";
  const toolbarRows = useMemo(
    () => (supplierIds.length === 0 ? containers : containers.filter((c) => supplierIds.includes(c.supplierId))),
    [containers, supplierIds]
  );
  const rules = useToolbarColumnRules(
    toolbarRows,
    COST_COLUMNS[dateCol][isAllCompanies ? "all" : "one"],
    scope,
    "container-cost-report",
    "Container cost column filters"
  );
  const visible = rules.filteredRows;
  const supplierGroups = useMemo(() => {
    const getDate = (c: ReportContainer) => (dateCol === "Offload Date" ? c.offloadDate : c.importDate) || "-";
    return groupBySupplier(visible, getDate);
  }, [visible, dateCol]);
  const totals = useMemo(
    () => ({
      grandTotal: visible.reduce((s, c) => s + money(c.grandTotal), 0),
      offloadingCharges: visible.reduce((s, c) => s + money(c.offloadingCharges), 0),
      totalCost: visible.reduce((s, c) => s + money(c.totalContainerCost), 0),
    }),
    [visible]
  );
  return {
    dateCol,
    isAllCompanies,
    visible,
    supplierGroups,
    totals,
    controls: rules.controls,
    noMatches: rules.noMatches,
  };
}
