import type { MachineAttendanceReport, MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import type { FactoryMessageKey } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { machineStatus } from "./machineAttendanceExport";

const WORKED = ["Present", "Late", "Half Day"];
const TILES: readonly [FactoryMessageKey, (row: MachineAttendanceRow) => boolean][] = [
  ["factory.machineAttendance.tileScheduledDays", (row) => row.dayKind !== "face"],
  ["factory.machineAttendance.tilePresentLate", (row) => WORKED.includes(machineStatus(row))],
  ["factory.machineAttendance.tileAbsentCandidates", (row) => machineStatus(row) === "Absent"],
  [
    "factory.machineAttendance.tilePendingReview",
    (row) => (row.dayKind !== "face" && !row.approval && !row.canApprove) || row.changedAfterApproval,
  ],
  ["factory.machineAttendance.approved", (row) => row.approval !== null && !row.changedAfterApproval],
];

export function MachineAttendanceSummary({ rows }: { rows: readonly MachineAttendanceRow[] }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {TILES.map(([label, matches]) => (
        <div key={label} className="rounded-md border p-3">
          <p className="text-xs text-muted-foreground">{t(label)}</p>
          <p className="text-xl font-semibold tabular-nums">{rows.filter(matches).length}</p>
        </div>
      ))}
    </div>
  );
}

/** Scans no scheduled day claimed: unknown PINs, or people without a shift. */
export function UnassignedScans({ data }: { data: MachineAttendanceReport }) {
  const { t } = useModuleTranslation(factoryCatalog);
  if (data.unassignedCount === 0) return null;
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer font-medium">
        {t("factory.factoryMachineAttendanceCard.unassignedScansFirst100", { unassignedCount: data.unassignedCount })}
      </summary>
      <div className="max-h-48 overflow-y-auto text-sm">
        {data.unassignedScans.map((scan) => (
          <p key={scan.id}>
            {t("factory.factoryMachineAttendanceCard.terminalPin", {
              localAt: scan.localAt,
              deviceId: scan.deviceId,
              deviceUserId: scan.deviceUserId,
              person: scan.person ?? t("factory.machineAttendance.unmapped"),
            })}
          </p>
        ))}
      </div>
    </details>
  );
}
