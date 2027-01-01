import { useQuery } from "@tanstack/react-query";
import type { AuthMe } from "@shared/apiTypes";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate } from "@shared/factoryLocalDate";
import { API } from "@/lib/api/endpoints";
// Extracted from ./FactoryProductionTargets.tsx to keep that module under the source-size cap.
import { useCompany } from "@/contexts/CompanyContext";
import { useMemo } from "react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import {
  buildProductionTargetFilterRows,
  productionTargetFields,
  productionTargetKinds,
  productionTargetValues,
  regroupProductionTargetRows,
  type ProductionTargetField,
} from "./productionTargetTableFilters";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
import { productionTargetColumns, targetRowClass, targetRowKey, type TargetTableRow } from "./productionTargetColumns";
import { DataTable } from "@/components/ui/data-table";

export function FactoryProductionTargetsSection({
  collapsedGroups,
  finalized,
  referenceDate,
  rows,
  groupedVisibleRows,
  isLoading,
  periodType,
  period,
  setCollapsedGroups,
  tr,
}: Pick<
  ReturnType<typeof useFactoryProductionTargetsState>,
  | "finalized"
  | "referenceDate"
  | "rows"
  | "collapsedGroups"
  | "groupedVisibleRows"
  | "isLoading"
  | "period"
  | "periodType"
  | "setCollapsedGroups"
  | "tr"
>) {
  const { selectedCompany, notesLocked } = useProductionTableAccess(finalized, referenceDate);
  const daily = periodType === "daily";
  const notes = useMemo(() => new Map(rows.map((row) => [row.personId, row.notes])), [rows]);
  const fields = productionTargetFields(periodType);
  const columns = defineLoadedTableColumns(
    fields,
    {
      person: tr("person"),
      notes: factoryProductionText("factory-production.notes"),
      category: tr("category"),
      target: tr("target"),
      produced: tr("produced"),
      difference: tr("difference"),
      status: tr("status"),
    },
    productionTargetKinds,
    productionTargetValues,
    true
  );
  const filterRows = useMemo(
    () => buildProductionTargetFilterRows(groupedVisibleRows, notes, periodType, tr),
    [groupedVisibleRows, notes, periodType, tr]
  );
  const menus = useLoadedTableColumnMenus(
    filterRows,
    columns,
    JSON.stringify([selectedCompany?.id, periodType, period.start, period.end]),
    "production-targets-column"
  );
  const displayGroups = regroupProductionTargetRows(menus.filteredRows, groupedVisibleRows, menus.sort?.field);
  const rowsShown = displayGroups.flatMap((group, groupIndex): TargetTableRow[] => [
    { kind: "group", group, groupIndex },
    ...(collapsedGroups.has(group.label) ? [] : group.rows.map((row): TargetTableRow => ({ kind: "worker", row }))),
  ]);
  const heading = (field: ProductionTargetField) => ({
    id: field,
    header: columns.labels[field],
    headerMenu: (
      <div className="flex items-center justify-between gap-1">
        {columns.labels[field]}
        {menus.render(field, "desktop", true)}
      </div>
    ),
  });
  return (
    <>
      {!isLoading && (
        <MobileFilters testId="production-targets-mobile-filters">
          {fields.map((field) => menus.render(field, "mobile"))}
        </MobileFilters>
      )}
      {menus.active && !isLoading && (
        <FilteredNote
          shown={menus.filteredRows.length}
          total={filterRows.length}
          clear={menus.clear}
          testId="production-targets-filtered-note"
        />
      )}
      <div className="pt-staff-table">
        <DataTable
          columns={productionTargetColumns({
            collapsedGroups,
            companyId: selectedCompany?.id,
            daily,
            heading,
            notes,
            notesLocked,
            periodType,
            referenceDate,
            setCollapsedGroups,
            tr,
          })}
          rows={rowsShown}
          rowKey={targetRowKey}
          rowProps={(row) => ({ className: targetRowClass(row, periodType) })}
          loading={isLoading}
          loadingMessage={tr("loadingStaff")}
          emptyMessage={tr("noMatchingStaff")}
          wrapperClassName="rounded-none border-0"
        />
      </div>
    </>
  );
}

function useProductionTableAccess(finalized: boolean, day: string) {
  const { selectedCompany } = useCompany();
  const { data } = useQuery<AuthMe>({ queryKey: [API.auth.me.path], staleTime: 60000 });
  const role = data?.currentRole ?? data?.role;
  return {
    selectedCompany,
    notesLocked: finalized || (hasRolePermission(role, "company.manager") && day !== factoryLocalDate()),
  };
}
