import { reportSupplierKey, withReportSupplierNames } from "./reportSupplier";
import { useMemo } from "react";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { ReportContainer } from "../types";
import type { SupplierGroup } from "./ContainerReportCostSummary";
import { type analyticsText, analyticsCatalog } from "@/i18n/catalog/analytics";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

type CostField = "container" | "supplier" | "company" | "status" | "date";
type Translate = typeof analyticsText;
type DateLabel = "Import Date" | "Offload Date";

const importDate = (c: ReportContainer) => c.importDate || null;
const offloadDate = (c: ReportContainer) => c.offloadDate || null;

/**
 * Container cost report rules. Grand Total, Offloading & Extras and Total
 * Container Cost are amounts and are never filter options; Company is offered
 * only when the report lists every accessible company.
 */
function costColumns(t: Translate, dateLabel: DateLabel, withCompany: boolean) {
  const fields: readonly CostField[] = withCompany
    ? ["container", "supplier", "company", "status", "date"]
    : ["container", "supplier", "status", "date"];
  return defineLoadedTableColumns<ReportContainer, CostField>(
    fields,
    {
      container: t("analytics.container"),
      supplier: t("analytics.supplier"),
      company: t("analytics.company"),
      status: t("analytics.status"),
      date: dateLabel === "Offload Date" ? t("analytics.offloadDate") : t("analytics.importDate"),
    },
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

const money = (value: string | null | undefined) => parseFloat(value || "0");

/** Visible containers grouped by supplier A–Z, newest first inside each group, with subtotals. */
function groupBySupplier(visible: ReportContainer[], getDate: (c: ReportContainer) => string): SupplierGroup[] {
  const bySupplier = new Map<string, SupplierGroup>();
  for (const c of visible) {
    const key = reportSupplierKey(c);
    const group = bySupplier.get(key) ?? {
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
    bySupplier.set(key, group);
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
  supplierKeys,
  status,
  allCompanies,
  scope,
}: {
  containers: ReportContainer[];
  supplierKeys: string[];
  status: string;
  allCompanies: string;
  scope: string;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const dateCol: DateLabel = status === "Offloaded" ? "Offload Date" : "Import Date";
  const isAllCompanies = allCompanies === "all";
  // Rebuilt with the language, so headers follow a language switch.
  const columns = useMemo(() => costColumns(t, dateCol, isAllCompanies), [t, dateCol, isAllCompanies]);
  const toolbarRows = useMemo(
    () =>
      withReportSupplierNames(
        supplierKeys.length === 0 ? containers : containers.filter((c) => supplierKeys.includes(reportSupplierKey(c)))
      ),
    [containers, supplierKeys]
  );
  const rules = useLoadedTableColumnMenus(toolbarRows, columns, scope, "container-cost-report");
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
    fields: columns.fields,
    renderFilter: rules.render,
    active: rules.active,
    clear: rules.clear,
    total: toolbarRows.length,
    noMatches: rules.active && toolbarRows.length > 0 && visible.length === 0,
  };
}
