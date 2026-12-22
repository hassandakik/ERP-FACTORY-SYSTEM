import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  AttendanceDeviceAction,
  AttendanceDeviceView,
  AttendanceMappingInput,
} from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { AttendanceMappingImport } from "./AttendanceMappingImport";
import { AttendanceMappingTable } from "./AttendanceMappingTable";

type Props = {
  data: AttendanceDeviceView;
  companyId: number;
  deviceId: number;
  search: string;
  onSearch: (value: string) => void;
  offset: number;
  onOffset: (value: number) => void;
  disabled: boolean;
  submit: (action: AttendanceDeviceAction) => Promise<boolean>;
};

export function AttendanceDeviceMappings({
  data,
  companyId,
  deviceId,
  search,
  onSearch,
  offset,
  onOffset,
  disabled,
  submit,
}: Props) {
  const { t } = useModuleTranslation(factoryCatalog);

  const [pin, setPin] = useState("");
  const [person, setPerson] = useState("");
  const link = (mappings: AttendanceMappingInput[]) => submit({ action: "map", companyId, deviceId, mappings });
  return (
    <div className="space-y-4 border-t pt-4">
      <div>
        <h3 className="font-medium">{t("factory.attendanceDeviceMappings.personnelMapping")}</h3>
        <p className="text-sm text-muted-foreground">
          {t("factory.attendanceDeviceMappings.useTheExactUserIdEnrolled")}
        </p>
      </div>
      {data.unknownPins.length > 0 && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">{t("factory.attendanceDeviceMappings.unmappedMachinePinsFirst100")}</p>
          <div className="flex flex-wrap gap-2">
            {data.unknownPins.map((row) => (
              <Button
                key={row.deviceUserId}
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                onClick={() => setPin(row.deviceUserId)}
              >
                {row.deviceUserId} ({row.count})
              </Button>
            ))}
          </div>
        </div>
      )}
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const selected = data.people.find((row) => row.kind + ":" + row.id === person);
          if (!selected) return;
          void link([{ deviceUserId: pin, kind: selected.kind, personId: selected.id }]).then((ok) => {
            if (ok) {
              setPin("");
              setPerson("");
            }
          });
        }}
      >
        <Label className="space-y-1">
          {t("factory.attendanceDeviceMappings.machinePin")}
          <Input required maxLength={64} value={pin} onChange={(e) => setPin(e.target.value)} />
        </Label>
        <Label className="space-y-1">
          {t("factory.attendanceDeviceMappings.searchFactoryPersonnel")}
          <Input
            maxLength={80}
            value={search}
            onChange={(e) => {
              setPerson("");
              onSearch(e.target.value);
            }}
          />
        </Label>
        <Label className="space-y-1 sm:col-span-2">
          {t("factory.attendanceDeviceMappings.linkTo")}
          <select
            className="block h-10 w-full rounded-md border bg-background px-3"
            required
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          >
            <option value="">{t("factory.attendanceDeviceMappings.selectWorkerOrEmployee")}</option>
            {data.people.map((row) => (
              <option key={row.kind + ":" + row.id} value={row.kind + ":" + row.id}>
                {t(
                  row.kind === "worker"
                    ? "factory.attendanceDeviceMappings.worker"
                    : "factory.attendanceDeviceMappings.employee"
                )}{" "}
                · {row.name} · {row.code ?? t("factory.attendanceDeviceMappings.noCode")} ·{" "}
                {t("factory.attendanceDeviceMappings.internalId")} {row.id}
              </option>
            ))}
          </select>
        </Label>
        {data.peopleTruncated && (
          <p className="text-sm text-muted-foreground">
            {t("factory.attendanceDeviceMappings.searchToNarrowTheList100")}
          </p>
        )}
        <Button type="submit" disabled={disabled || !pin || !person}>
          {t("factory.attendanceDeviceMappings.linkPersonnel")}
        </Button>
      </form>
      <AttendanceMappingImport
        mappings={data.mappings}
        exportName={"attendance-device-" + deviceId + "-mappings-" + offset + ".csv"}
        disabled={disabled}
        link={link}
      />
      <AttendanceMappingTable
        data={data}
        offset={offset}
        onOffset={onOffset}
        disabled={disabled}
        retire={(mappingId) => void submit({ action: "retire", companyId, deviceId, mappingId })}
      />
    </div>
  );
}
