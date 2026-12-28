import { useQuery } from "@tanstack/react-query";
import type { AuthMe } from "@shared/apiTypes";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate } from "@shared/factoryLocalDate";
import { API } from "@/lib/api/endpoints";
import { ProductionTargetCategoryRow } from "./ProductionTargetCategoryRow";
import { ProductionTargetWorkerRow } from "./ProductionTargetWorkerRow";
// Extracted from ./FactoryProductionTargets.tsx to keep that module under the source-size cap.
import { useCompany } from "@/contexts/CompanyContext";
import { Fragment, useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FACTORY_TRACKING_STATUSES } from "@/i18n/factoryStaffTrackingTranslations";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import {
  buildProductionTargetFilterRows,
  productionComparisonTarget,
  productionMembers,
  productionTargetFields,
  productionTargetKinds,
  productionTargetValues,
  regroupProductionTargetRows,
  type ProductionTargetField,
} from "./productionTargetTableFilters";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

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
  const heading = (field: ProductionTargetField) => (
    <div className="flex items-center justify-between gap-1">
      {columns.labels[field]}
      {menus.render(field, "desktop", true)}
    </div>
  );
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
        <Table mobileLayout="cards">
          <TableHeader>
            <TableRow className="border-b border-border/80 bg-muted/60 hover:bg-muted/60">
              <TableHead className="min-w-[240px] border-e border-border/70 text-sm font-semibold">
                {heading("person")}
              </TableHead>
              {daily && (
                <TableHead className="min-w-[200px] w-1/4 border-e border-border/70 text-sm font-semibold">
                  {heading("notes")}
                </TableHead>
              )}
              <TableHead className="w-[170px] min-w-[170px] max-w-[170px] border-e border-border/70 text-sm font-semibold">
                {heading("category")}
              </TableHead>
              <TableHead className="w-[125px] border-e border-border/70 text-end text-sm font-semibold">
                {heading("target")}
              </TableHead>
              <TableHead className="w-[120px] border-e border-border/70 text-end text-sm font-semibold">
                {heading("produced")}
              </TableHead>
              <TableHead className="w-[120px] border-e border-border/70 text-end text-sm font-semibold">
                {heading("difference")}
              </TableHead>
              <TableHead className="w-[155px] text-sm font-semibold">{heading("status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={daily ? 7 : 6} className="py-12 text-center text-base text-muted-foreground">
                  {tr("loadingStaff")}
                </TableCell>
              </TableRow>
            ) : displayGroups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={daily ? 7 : 6} className="py-12 text-center text-base text-muted-foreground">
                  {tr("noMatchingStaff")}
                </TableCell>
              </TableRow>
            ) : (
              displayGroups.map((group, groupIndex) => (
                <Fragment key={group.label.toLocaleLowerCase() || "__blank-group__"}>
                  <ProductionTargetCategoryRow
                    groupIndex={groupIndex}
                    daily={daily}
                    collapsedGroups={collapsedGroups}
                    group={group}
                    setCollapsedGroups={setCollapsedGroups}
                  />
                  {!collapsedGroups.has(group.label) &&
                    group.rows.map((row) => {
                      const members = productionMembers(row);
                      const isAbsent =
                        periodType !== "daily"
                          ? (row.absentDays ?? 0) > 0
                          : members.some((member) => member.status === FACTORY_TRACKING_STATUSES.absent);
                      const comparisonTarget = productionComparisonTarget(row, periodType);
                      return (
                        <ProductionTargetWorkerRow
                          key={row.linkGroupId != null ? `link-${row.linkGroupId}` : `worker-${row.personId}`}
                          row={row}
                          isAbsent={isAbsent}
                          members={members}
                          daily={daily}
                          selectedCompany={selectedCompany}
                          referenceDate={referenceDate}
                          notes={notes}
                          notesLocked={notesLocked}
                          comparisonTarget={comparisonTarget}
                          periodType={periodType}
                          tr={tr}
                        />
                      );
                    })}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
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
