// Extracted from ./FactoryProductionTargets.tsx to keep that module under the source-size cap.
import { DailyProductionNote } from "./DailyProductionNote";
import { useCompany } from "@/contexts/CompanyContext";
import { Fragment, useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FACTORY_TRACKING_STATUSES } from "@/i18n/factoryStaffTrackingTranslations";
import { differenceClass, differenceText } from "../factoryProductionTargetsModel";
import { ChevronDown, LockKeyhole } from "lucide-react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { FilteredNote, MobileFilters } from "@/pages/stock-ledger/columnFilterParts";
import {
  buildProductionTargetFilterRows,
  productionComparisonTarget,
  productionMembers,
  productionNotes,
  productionStatus,
  productionTargetFields,
  productionTargetKinds,
  productionTargetValues,
  regroupProductionTargetRows,
  type ProductionTargetField,
} from "./productionTargetTableFilters";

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
  const { selectedCompany } = useCompany();
  const daily = periodType === "daily";
  const notes = useMemo(() => new Map(rows.map((row) => [row.personId, row.notes])), [rows]);
  const fields = productionTargetFields(periodType);
  const columns = defineLoadedTableColumns(
    fields,
    {
      person: tr("person"),
      notes: "Notes",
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
                  <TableRow className={`pt-category-row pt-category-row--${groupIndex % 4}`}>
                    <TableCell colSpan={daily ? 7 : 6} className="py-2">
                      <button
                        type="button"
                        className="pt-category-toggle"
                        aria-expanded={!collapsedGroups.has(group.label)}
                        aria-label={`${collapsedGroups.has(group.label) ? "Expand" : "Collapse"} ${group.label || "Uncategorized"}`}
                        onClick={() =>
                          setCollapsedGroups((previous) => {
                            const next = new Set(previous);
                            if (next.has(group.label)) next.delete(group.label);
                            else next.add(group.label);
                            return next;
                          })
                        }
                      >
                        <span className="flex items-center gap-2.5">
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${collapsedGroups.has(group.label) ? "-rotate-90" : ""}`}
                          />
                          <span className="text-sm font-bold">{group.label || "—"}</span>
                        </span>
                        <span className="pt-category-count">{group.rows.length}</span>
                      </button>
                    </TableCell>
                  </TableRow>
                  {!collapsedGroups.has(group.label) &&
                    group.rows.map((row) => {
                      const members = productionMembers(row);
                      const isAbsent =
                        periodType !== "daily"
                          ? (row.absentDays ?? 0) > 0
                          : members.some((member) => member.status === FACTORY_TRACKING_STATUSES.absent);
                      const comparisonTarget = productionComparisonTarget(row, periodType);
                      return (
                        <TableRow
                          key={row.linkGroupId != null ? `link-${row.linkGroupId}` : `worker-${row.personId}`}
                          className={`pt-worker-row border-b ${
                            isAbsent ? "bg-destructive-soft hover:bg-destructive-soft" : ""
                          } ${!row.active ? "opacity-60" : ""}`}
                        >
                          <TableCell className="border-e border-border/70 py-3">
                            <div className="space-y-1" dir="auto">
                              {members.map((member) => (
                                <div
                                  key={member.personId}
                                  className={`text-base font-semibold leading-6 ${!member.active ? "opacity-60" : ""}`}
                                >
                                  {member.name}
                                </div>
                              ))}
                            </div>
                          </TableCell>
                          {daily && (
                            <TableCell className="border-e border-border/70">
                              <DailyProductionNote
                                key={`${selectedCompany?.id}:${referenceDate}:${members
                                  .map((member) => member.personId)
                                  .sort((a, b) => a - b)
                                  .join(",")}`}
                                companyId={selectedCompany?.id}
                                day={referenceDate}
                                personIds={members.map((member) => member.personId)}
                                name={members.map((member) => member.name).join(" / ")}
                                value={productionNotes(row, notes)}
                                locked={finalized}
                              />
                            </TableCell>
                          )}
                          <TableCell className="w-[170px] min-w-[170px] max-w-[170px] border-e border-border/70">
                            <span className="pt-category-pill">{row.category || "—"}</span>
                          </TableCell>
                          <TableCell className="border-e border-border/70 text-end text-base font-semibold tabular-nums">
                            {row.targetBales ?? "—"}
                          </TableCell>
                          <TableCell className="border-e border-border/70 text-end text-base font-semibold tabular-nums">
                            {row.producedBales ?? 0}
                          </TableCell>
                          <TableCell
                            className={`border-e border-border/70 text-end text-base font-semibold tabular-nums ${differenceClass(comparisonTarget, row.producedBales)}`}
                          >
                            {differenceText(comparisonTarget, row.producedBales)}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1.5">
                              {members.map((member) => {
                                const memberAbsent =
                                  periodType !== "daily"
                                    ? (row.absentDays ?? 0) > 0
                                    : member.status === FACTORY_TRACKING_STATUSES.absent;
                                return (
                                  <div
                                    key={member.personId}
                                    className={`pt-status-pill ${memberAbsent ? "pt-status-pill--absent" : ""}`}
                                    aria-disabled="true"
                                    title={
                                      periodType === "daily"
                                        ? `${member.name}: ${tr("statusControlledFromAttendance")}`
                                        : `${member.name}: ${row.absentDays ?? 0} absent out of ${row.periodDays ?? 0} roster days`
                                    }
                                  >
                                    <LockKeyhole className="h-3.5 w-3.5 shrink-0" />
                                    <span>{productionStatus(row, member.status, periodType, tr)}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </TableCell>
                        </TableRow>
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
