import { ProductionProducedCount } from "./ProductionProducedCount";
import { DailyProductionNote } from "./DailyProductionNote";
import {
  productionNotes,
  productionStatus,
  productionComparisonTarget,
  productionMembers,
  type ProductionTargetField,
} from "./productionTargetTableFilters";
import {
  differenceClass,
  differenceText,
  type ProductionRow,
  type ProductionGroup,
} from "../factoryProductionTargetsModel";
import { FACTORY_TRACKING_STATUSES } from "@/i18n/factoryStaffTrackingTranslations";
import { LockKeyhole } from "lucide-react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { ProductionTargetCategory } from "./ProductionTargetCategory";
import { type DataTableColumn, type DataTableColumnInput } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** A category heading, or the people (one, or a linked pair) of an open category. */
export type TargetTableRow = { kind: "group"; group: ProductionGroup } | { kind: "worker"; row: ProductionRow };

type TargetsState = ReturnType<typeof useFactoryProductionTargetsState>;
type TargetColumn = DataTableColumn<TargetTableRow>;
type TargetHeading = Pick<TargetColumn, "id" | "header" | "headerMenu">;
type ColumnContext = Pick<
  TargetsState,
  "collapsedGroups" | "periodType" | "referenceDate" | "setCollapsedGroups" | "tr"
> & {
  companyId: number | undefined;
  daily: boolean;
  heading: (field: ProductionTargetField) => TargetHeading;
  notes: Map<number, string>;
  notesLocked: boolean;
};

const CELL = "border-border/70 sm:border-e";
const HEAD = `${CELL} text-sm font-semibold normal-case tracking-normal`;
const NUMBER_CELL = `${CELL} text-base font-semibold`;

const coveredByGroup = (row: TargetTableRow) => (row.kind === "group" ? 0 : 1);

export function targetRowKey(row: TargetTableRow): string {
  if (row.kind === "group") return `group-${row.group.label.toLocaleLowerCase() || "__blank-group__"}`;
  return row.row.linkGroupId != null ? `link-${row.row.linkGroupId}` : `worker-${row.row.personId}`;
}

function isAbsent(row: ProductionRow, periodType: TargetsState["periodType"]): boolean {
  if (periodType !== "daily") return (row.absentDays ?? 0) > 0;
  return productionMembers(row).some((member) => member.status === FACTORY_TRACKING_STATUSES.absent);
}

export function targetRowClass(row: TargetTableRow, periodType: TargetsState["periodType"]): string {
  if (row.kind === "group")
    return "odd:bg-brand-soft even:bg-brand-soft text-brand-soft-foreground hover:bg-brand-soft";
  return cn(
    "border-b",
    isAbsent(row.row, periodType) && "odd:bg-destructive-soft even:bg-destructive-soft hover:bg-destructive-soft",
    !row.row.active && "opacity-60"
  );
}

function MemberStatus({
  member,
  row,
  periodType,
  tr,
}: Pick<ColumnContext, "periodType" | "tr"> & {
  row: ProductionRow;
  member: ReturnType<typeof productionMembers>[number];
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);

  const memberAbsent =
    periodType !== "daily" ? (row.absentDays ?? 0) > 0 : member.status === FACTORY_TRACKING_STATUSES.absent;
  return (
    <Badge
      variant={memberAbsent ? "outline" : "success"}
      className={cn(
        "min-h-7 min-w-30 cursor-not-allowed gap-1.5 rounded-full px-3",
        memberAbsent && "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground"
      )}
      aria-disabled="true"
      title={
        periodType === "daily"
          ? `${member.name}: ${tr("statusControlledFromAttendance")}`
          : t("factory-production.absentOutOfRoster", {
              name: String(member.name),
              absentDays: String(row.absentDays ?? 0),
              periodDays: String(row.periodDays ?? 0),
            })
      }
    >
      <LockKeyhole className="h-3.5 w-3.5 shrink-0" />
      <span>{productionStatus(row, member.status, periodType, tr)}</span>
    </Badge>
  );
}

function MemberNames({ row }: { row: ProductionRow }) {
  return (
    <div className="space-y-1" dir="auto">
      {productionMembers(row).map((member) => (
        <div
          key={member.personId}
          className={`text-base font-semibold leading-6 ${!member.active ? "opacity-60" : ""}`}
        >
          {member.name}
        </div>
      ))}
    </div>
  );
}

function MemberNote({
  row,
  companyId,
  referenceDate,
  notes,
  notesLocked,
}: { row: ProductionRow } & Pick<ColumnContext, "companyId" | "referenceDate" | "notes" | "notesLocked">) {
  const members = productionMembers(row);
  return (
    <DailyProductionNote
      key={`${companyId}:${referenceDate}:${members
        .map((member) => member.personId)
        .sort((a, b) => a - b)
        .join(",")}`}
      companyId={companyId}
      day={referenceDate}
      personIds={members.map((member) => member.personId)}
      name={members.map((member) => member.name).join(" / ")}
      value={productionNotes(row, notes)}
      locked={notesLocked}
    />
  );
}

function peopleColumns(context: ColumnContext): DataTableColumnInput<TargetTableRow>[] {
  const { collapsedGroups, daily, heading, setCollapsedGroups } = context;
  return [
    {
      ...heading("person"),
      phone: "title",
      headerClassName: `min-w-[240px] ${HEAD}`,
      className: (row) => (row.kind === "group" ? "border-s-brand py-2 sm:border-s-4" : `${CELL} py-3`),
      colSpan: (row) => (row.kind === "group" ? (daily ? 7 : 6) : 1),
      cell: (row) =>
        row.kind === "group" ? (
          <ProductionTargetCategory
            collapsedGroups={collapsedGroups}
            group={row.group}
            setCollapsedGroups={setCollapsedGroups}
          />
        ) : (
          <MemberNames row={row.row} />
        ),
    },
    daily && {
      ...heading("notes"),
      headerClassName: `min-w-[200px] w-1/4 ${HEAD}`,
      className: CELL,
      colSpan: coveredByGroup,
      cell: (row) => row.kind === "worker" && <MemberNote row={row.row} {...context} />,
    },
    {
      ...heading("category"),
      headerClassName: `w-[170px] min-w-[170px] max-w-[170px] ${HEAD}`,
      className: `w-[170px] min-w-[170px] max-w-[170px] ${CELL}`,
      colSpan: coveredByGroup,
      cell: (row) =>
        row.kind === "worker" && (
          <Badge variant="info" className="max-w-full whitespace-normal">
            {row.row.category || "—"}
          </Badge>
        ),
    },
  ];
}

function resultColumns({ heading, periodType, tr }: ColumnContext): TargetColumn[] {
  return [
    {
      ...heading("target"),
      numeric: true,
      headerClassName: `w-[125px] ${HEAD}`,
      className: NUMBER_CELL,
      colSpan: coveredByGroup,
      cell: (row) => row.kind === "worker" && (row.row.targetBales ?? "—"),
    },
    {
      ...heading("produced"),
      numeric: true,
      headerClassName: `w-[120px] ${HEAD}`,
      className: NUMBER_CELL,
      colSpan: coveredByGroup,
      cell: (row) => row.kind === "worker" && <ProductionProducedCount row={row.row} />,
    },
    {
      ...heading("difference"),
      numeric: true,
      headerClassName: `w-[120px] ${HEAD}`,
      className: (row) =>
        row.kind === "worker"
          ? `${NUMBER_CELL} ${differenceClass(productionComparisonTarget(row.row, periodType), row.row.producedBales)}`
          : undefined,
      colSpan: coveredByGroup,
      cell: (row) =>
        row.kind === "worker" && differenceText(productionComparisonTarget(row.row, periodType), row.row.producedBales),
    },
    {
      ...heading("status"),
      headerClassName: "w-[155px] text-sm font-semibold normal-case tracking-normal",
      colSpan: coveredByGroup,
      cell: (row) =>
        row.kind === "worker" && (
          <div className="flex flex-col items-start gap-1.5">
            {productionMembers(row.row).map((member) => (
              <MemberStatus key={member.personId} member={member} row={row.row} periodType={periodType} tr={tr} />
            ))}
          </div>
        ),
    },
  ];
}

export function productionTargetColumns(context: ColumnContext): DataTableColumnInput<TargetTableRow>[] {
  return [...peopleColumns(context), ...resultColumns(context)];
}
