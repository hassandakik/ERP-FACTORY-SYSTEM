import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompany } from "@/contexts/CompanyContext";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { AttendanceDeviceDetails } from "./AttendanceDeviceDetails";
import {
  NEW_ATTENDANCE_DEVICE,
  RegisterAttendanceDeviceForm,
  type AttendanceDeviceDraft,
} from "./RegisterAttendanceDeviceForm";
import { useAttendanceDevices, type AttendanceDevices } from "./useAttendanceDevices";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export function FactoryAttendanceDevicesCard() {
  const { selectedCompany } = useCompany();
  if (
    !selectedCompany ||
    !["factory", "factory_v2"].includes(selectedCompany.companyType) ||
    !hasRolePermission(selectedCompany.role, "company.privileged") ||
    selectedCompany.assignedLocationId != null
  ) {
    return null;
  }
  return <CompanyAttendanceDevices key={selectedCompany.id} companyId={selectedCompany.id} />;
}

function CompanyAttendanceDevices({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AttendanceDeviceDraft>(NEW_ATTENDANCE_DEVICE);
  const devices = useAttendanceDevices(companyId, open);
  const { query, deviceId, busy, disabled } = devices;
  const data = query.data;
  const current = data?.devices.find((device) => device.id === deviceId);
  const change = (patch: Partial<AttendanceDeviceDraft>) => setDraft((old) => ({ ...old, ...patch }));
  const register = async () => {
    const saved = await devices.submit({
      ...draft,
      action: "register",
      companyId,
      locationId: Number(draft.locationId),
    });
    if (saved) change({ name: "", serialNumber: "" });
  };
  return (
    <Card data-testid="factory-attendance-devices">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{t("factory.factoryAttendanceDevicesCard.attendanceDevices")}</CardTitle>
            <CardDescription>
              {t("factory.factoryAttendanceDevicesCard.registerZktecoTerminalsAndLinkMachine")}
            </CardDescription>
          </div>
          <Button
            variant="outline"
            disabled={busy}
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
              devices.dismissCredential();
            }}
          >
            {open ? t("factory.machineAttendanceTable.close") : t("factory.attendanceDevices.manage")}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="space-y-5">
          <p className="text-sm text-muted-foreground">
            {t("factory.factoryAttendanceDevicesCard.faceAndFingerprintEnrollmentStaysOn")}
          </p>
          <DeviceConnectionStatus devices={devices} />
          <RegisterAttendanceDeviceForm
            draft={draft}
            onChange={change}
            locations={data?.locations ?? []}
            disabled={disabled}
            onRegister={() => void register()}
          />
          <Label className="space-y-1">
            {t("factory.factoryAttendanceDevicesCard.manageRegisteredMachine")}
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              disabled={busy}
              value={deviceId}
              onChange={(e) => devices.chooseDevice(Number(e.target.value))}
            >
              <option value={0}>{t("factory.factoryAttendanceDevicesCard.selectMachine")}</option>
              {data?.devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name} — {device.serialNumber}
                </option>
              ))}
            </select>
          </Label>
          {current && data && (
            <AttendanceDeviceDetails companyId={companyId} current={current} data={data} devices={devices} />
          )}
        </CardContent>
      )}
    </Card>
  );
}

/** Refresh, loading and error state, the last action's result, and a new credential shown once. */
function DeviceConnectionStatus({ devices }: { devices: AttendanceDevices }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { query, notice, credential } = devices;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
          {t("factory.factoryAttendanceDevicesCard.refreshConnection")}
        </Button>
        {query.isPending && <span className="text-sm">{t("factory.factoryAttendanceDevicesCard.loadingDevices")}</span>}
      </div>
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : t("factory.attendanceDevices.unableToLoad")}
          <ErrorHelpButton />
        </p>
      )}
      {notice.message && (
        <p role={notice.failed ? "alert" : "status"} className={notice.failed ? "text-sm text-destructive" : "text-sm"}>
          {notice.message}
        </p>
      )}
      {credential && (
        <div className="space-y-2 rounded-lg border p-4">
          <p className="font-medium">{t("factory.factoryAttendanceDevicesCard.oneTimeDeviceCredential")}</p>
          <p className="text-sm text-muted-foreground">
            {t("factory.factoryAttendanceDevicesCard.saveThisSecurelyOnTheAuthorized")}
          </p>
          <Input
            aria-label={t("factory.factoryAttendanceDevicesCard.deviceCredential")}
            readOnly
            value={credential}
            autoComplete="off"
          />
          <Button variant="outline" size="sm" onClick={devices.dismissCredential}>
            {t("factory.factoryAttendanceDevicesCard.dismissCredential")}
          </Button>
        </div>
      )}
    </>
  );
}
