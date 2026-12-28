import { TableRow, TableCell } from "@/components/ui/table";
import { DailyProductionNote } from "./DailyProductionNote";
import { productionNotes, productionStatus } from "./productionTargetTableFilters";
import {
  differenceClass,
  differenceText,
  type ProductionRow,
  type TrackingStatus,
} from "../factoryProductionTargetsModel";
import { FACTORY_TRACKING_STATUSES } from "@/i18n/factoryStaffTrackingTranslations";
import { LockKeyhole } from "lucide-react";
import { useFactoryProductionTargetsState } from "./useFactoryProductionTargetsState";
import { type Company } from "@/contexts/useCompanySelectionState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type ProductionTargetWorkerRowProps = Pick<
  ReturnType<typeof useFactoryProductionTargetsState>,
  "periodType" | "referenceDate" | "tr"
> & {
  notesLocked: boolean;
  row: ProductionRow;
  isAbsent: boolean;
  members: { personId: number; name: string; code: string | null; status: TrackingStatus; active: boolean }[];
  daily: boolean;
  selectedCompany: Company | null;
  notes: Map<number, string>;
  comparisonTarget: number | null;
};

function MemberStatus({
  member,
  row,
  periodType,
  tr,
}: Pick<ProductionTargetWorkerRowProps, "row" | "periodType" | "tr"> & {
  member: ProductionTargetWorkerRowProps["members"][number];
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);

  const memberAbsent =
    periodType !== "daily" ? (row.absentDays ?? 0) > 0 : member.status === FACTORY_TRACKING_STATUSES.absent;
  return (
    <div
      className={`pt-status-pill ${memberAbsent ? "pt-status-pill--absent" : ""}`}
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
    </div>
  );
}

export function ProductionTargetWorkerRow({
  row,
  isAbsent,
  members,
  daily,
  selectedCompany,
  referenceDate,
  notes,
  notesLocked,
  comparisonTarget,
  periodType,
  tr,
}: ProductionTargetWorkerRowProps) {
  return (
    <TableRow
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
            locked={notesLocked}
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
          {members.map((member) => (
            <MemberStatus key={member.personId} member={member} row={row} periodType={periodType} tr={tr} />
          ))}
        </div>
      </TableCell>
    </TableRow>
  );
}
