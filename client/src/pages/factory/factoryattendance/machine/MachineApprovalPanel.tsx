import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MachineAttendanceRow, MachineReviewInput } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { attendanceToday, canSkipAttendanceApproval } from "../attendanceEditPolicy";
import type { MachineSelection } from "./useMachineAttendance";

type Props = {
  companyId: number;
  role?: string;
  /** Selected days whose evidence is still what the reviewer ticked. */
  chosen: readonly MachineAttendanceRow[];
  selection: MachineSelection;
  disabled: boolean;
  busy: boolean;
  submit: (action: MachineReviewInput) => Promise<boolean>;
};

export function MachineApprovalPanel({ companyId, role, chosen, selection, disabled, busy, submit }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { confirm } = selection;
  const { reconciled, absences, adminUsername, adminPassword } = selection.confirmation;
  const count = Object.keys(selection.selected).length;
  if (count === 0) return null;
  const stale = count !== chosen.length;
  const hasAbsences = chosen.some((row) => row.calculation.status === "Absent");
  const earlier = chosen.filter((row) => row.date < attendanceToday()).map((row) => row.date);
  const requiresAdmin = earlier.length > 0 && !canSkipAttendanceApproval(role, earlier);
  const unconfirmed =
    !reconciled || (hasAbsences && !absences) || (requiresAdmin && (!adminUsername || !adminPassword));
  const approve = () =>
    void submit({
      action: "approve",
      companyId,
      reviews: chosen.map((row) => ({ scheduleId: row.id, fingerprint: row.fingerprint })),
      confirmNoMissingUploads: true,
      approveAbsences: absences,
      ...(requiresAdmin ? { adminUsername, adminPassword } : {}),
    });
  return (
    <div className="space-y-2 rounded-lg border p-3">
      {stale && (
        <p role="alert" className="text-destructive text-sm">
          {t("factory.factoryMachineAttendanceCard.selectedEvidenceOrFiltersChangedClear")}
          <ErrorHelpButton />
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={reconciled} onCheckedChange={(v) => confirm({ reconciled: v === true })} />
        {t("factory.factoryMachineAttendanceCard.iCheckedTerminalSynchronizationAndAll")}
      </label>
      {hasAbsences && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={absences} onCheckedChange={(v) => confirm({ absences: v === true })} />
          {t("factory.factoryMachineAttendanceCard.iIndependentlyVerifiedEachSelectedAbsence")}
        </label>
      )}
      {requiresAdmin && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Label className="space-y-1">
            {t("factory.factoryMachineAttendanceCard.adminUsername")}
            <Input
              autoComplete="off"
              value={adminUsername}
              onChange={(e) => confirm({ adminUsername: e.target.value })}
            />
          </Label>
          <Label className="space-y-1">
            {t("factory.factoryMachineAttendanceCard.adminPassword")}
            <Input
              type="password"
              autoComplete="off"
              value={adminPassword}
              onChange={(e) => confirm({ adminPassword: e.target.value })}
            />
          </Label>
        </div>
      )}
      <Button disabled={disabled || stale || unconfirmed} onClick={approve}>
        {busy ? t("factory.machineAttendance.saving") : t("factory.machineAttendance.approveIntoRegister")}
      </Button>
      <p className="text-xs text-muted-foreground">
        {t("factory.factoryMachineAttendanceCard.approvalSavesAttendanceNeverAFinancial")}
      </p>
    </div>
  );
}
