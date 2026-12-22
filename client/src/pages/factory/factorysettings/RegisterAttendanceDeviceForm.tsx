import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AttendanceDeviceView } from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export const NEW_ATTENDANCE_DEVICE = {
  name: "",
  serialNumber: "",
  locationId: "",
  model: "SpeedFace-V5L",
  timezone: "Asia/Beirut",
};
export type AttendanceDeviceDraft = typeof NEW_ATTENDANCE_DEVICE;

type Props = {
  draft: AttendanceDeviceDraft;
  onChange: (patch: Partial<AttendanceDeviceDraft>) => void;
  locations: AttendanceDeviceView["locations"];
  disabled: boolean;
  onRegister: () => void;
};

export function RegisterAttendanceDeviceForm({ draft, onChange, locations, disabled, onRegister }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <form
      className="space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onRegister();
      }}
    >
      <p className="font-medium">{t("factory.factoryAttendanceDevicesCard.registerAMachine")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="space-y-1">
          {t("factory.factoryAttendanceDevicesCard.machineName")}
          <Input required maxLength={100} value={draft.name} onChange={(e) => onChange({ name: e.target.value })} />
        </Label>
        <Label className="space-y-1">
          {t("factory.factoryAttendanceDevicesCard.serialNumber")}
          <Input
            required
            maxLength={80}
            value={draft.serialNumber}
            onChange={(e) => onChange({ serialNumber: e.target.value })}
          />
        </Label>
        <Label className="space-y-1">
          {t("factory.factoryAttendanceDevicesCard.factoryLocation")}
          <select
            className="block h-10 w-full rounded-md border bg-background px-3"
            required
            value={draft.locationId}
            onChange={(e) => onChange({ locationId: e.target.value })}
          >
            <option value="">{t("factory.factoryAttendanceDevicesCard.selectLocation")}</option>
            {locations.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </Label>
        <Label className="space-y-1">
          {t("factory.factoryAttendanceDevicesCard.model")}
          <Input required maxLength={100} value={draft.model} onChange={(e) => onChange({ model: e.target.value })} />
        </Label>
        <Label className="space-y-1">
          {t("factory.factoryAttendanceDevicesCard.ianaTimezone")}
          <Input
            required
            maxLength={100}
            value={draft.timezone}
            onChange={(e) => onChange({ timezone: e.target.value })}
          />
        </Label>
      </div>
      <Button type="submit" disabled={disabled}>
        {t("factory.factoryAttendanceDevicesCard.registerDisabledDevice")}
      </Button>
    </form>
  );
}
