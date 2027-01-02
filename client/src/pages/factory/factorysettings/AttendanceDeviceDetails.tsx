import { AttendancePersonnelSync } from "./AttendancePersonnelSync";
import { confirmAction } from "@/components/ConfirmHost";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AttendanceDeviceRow, AttendanceDeviceView } from "@shared/factoryAttendanceDeviceContract";
import type { FactoryMessageKey } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { AttendanceDeviceMappings } from "./AttendanceDeviceMappings";
import type { AttendanceDevices } from "./useAttendanceDevices";

function connectionKey(device: AttendanceDeviceRow): FactoryMessageKey {
  if (!device.enabled) return "factory.attendanceDevices.disabled";
  return device.online ? "factory.attendanceDevices.online" : "factory.attendanceDevices.offline";
}

type Props = {
  companyId: number;
  current: AttendanceDeviceRow;
  data: AttendanceDeviceView;
  devices: AttendanceDevices;
};

/** One terminal: its connection, its switches and the people linked to it. */
export function AttendanceDeviceDetails({ companyId, current, data, devices }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { deviceId, disabled, submit } = devices;
  async function rotateCredential() {
    if (
      await confirmAction({
        title: t("factory.attendanceDevices.rotateTitle"),
        description: t("factory.attendanceDevices.rotateDescription"),
        tone: "destructive",
      })
    ) {
      void submit({ action: "rotate", companyId, deviceId });
    }
  }

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{current.name}</span>
        <Badge variant={current.enabled ? "default" : "secondary"}>{t(connectionKey(current))}</Badge>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{t("factory.factoryAttendanceDevicesCard.serial")}</dt>
          <dd>{current.serialNumber}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("factory.factoryAttendanceDevicesCard.timezone")}</dt>
          <dd>{current.timezone}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("factory.factoryAttendanceDevicesCard.lastHeartbeatUtc")}</dt>
          <dd>{current.lastSeenAt ?? t("factory.attendanceDevices.never")}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("factory.factoryAttendanceDevicesCard.lastUploadUtc")}</dt>
          <dd>{current.lastSyncAt ?? t("factory.attendanceDevices.never")}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={disabled}
          onClick={() => void submit({ action: "enable", companyId, deviceId, enabled: !current.enabled })}
        >
          {current.enabled ? t("factory.attendanceDevices.disable") : t("factory.attendanceDevices.enableForPilot")}
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => void rotateCredential()}>
          {t("factory.factoryAttendanceDevicesCard.rotateCredential")}
        </Button>
      </div>
      {current.enabled && <AttendancePersonnelSync key={deviceId} data={data} devices={devices} />}
      <AttendanceDeviceMappings
        key={deviceId}
        data={data}
        companyId={companyId}
        deviceId={deviceId}
        search={devices.search}
        onSearch={devices.setSearch}
        offset={devices.offset}
        onOffset={devices.setOffset}
        disabled={disabled}
        submit={submit}
      />
    </div>
  );
}
