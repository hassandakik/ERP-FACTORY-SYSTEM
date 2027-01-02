import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCompany } from "@/contexts/CompanyContext";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { searchAny } from "@shared/searchNormalization";
import { useAttendanceDevices } from "../factorysettings/useAttendanceDevices";
import { PersonFormSection } from "./PersonFormDialog";

type Person = { kind: "worker" | "employee"; personId: number; name: string; code: string | null };
export function PersonAttendanceDeviceSection(person: Person) {
  const { selectedCompany } = useCompany();
  if (
    !selectedCompany ||
    !["factory", "factory_v2"].includes(selectedCompany.companyType) ||
    !hasRolePermission(selectedCompany.role, "company.privileged") ||
    selectedCompany.assignedLocationId != null
  )
    return null;
  return (
    <DeviceLinkForm
      key={`${selectedCompany.id}:${person.kind}:${person.personId}`}
      companyId={selectedCompany.id}
      {...person}
    />
  );
}

function useDeviceLinkState({ companyId, kind, personId }: Person & { companyId: number }) {
  const devices = useAttendanceDevices(companyId, true);
  const { query, deviceId, chooseDevice, disabled, busy } = devices;
  const [pin, setPin] = useState("");
  const [search, setSearch] = useState("");
  const available = query.data?.devices.filter((device) => device.enabled) ?? [];
  const singleId = available.length === 1 ? available[0].id : 0;
  useEffect(() => {
    if (!deviceId && singleId) chooseDevice(singleId);
  }, [deviceId, singleId, chooseDevice]);
  const directory = query.data?.directoryUsers ?? [];
  const belongs = (row: { workerId: number | null; employeeId: number | null }) =>
    kind === "worker" ? row.workerId === personId : row.employeeId === personId;
  const linked = directory.filter((row) => row.mappingActive && belongs(row));
  const known = (query.data?.mappings ?? []).filter(
    (row) => row.active && belongs(row) && !linked.some((entry) => entry.deviceUserId === row.deviceUserId)
  );
  const options = directory.filter(
    (row) => row.mappingActive === null && (row.deviceUserId === pin || searchAny(search, row.deviceUserId, row.name))
  );
  const choice = options.find((row) => row.deviceUserId === pin);
  return {
    devices,
    query,
    deviceId,
    chooseDevice,
    disabled,
    busy,
    pin,
    setPin,
    search,
    setSearch,
    available,
    linked,
    known,
    options,
    choice,
  };
}

function DeviceLinkForm(person: Person & { companyId: number }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { name, code, personId } = person;
  const state = useDeviceLinkState(person);
  const { devices, query, deviceId, chooseDevice, busy, setPin, setSearch, available } = state;
  return (
    <PersonFormSection title={t("factory.personDevice.title")}>
      <div className="sm:col-span-2 text-sm font-medium">
        {code || personId} — {name}
      </div>
      <Label className="space-y-1">
        {t("factory.factoryAttendanceDevicesCard.selectMachine")}
        <Select
          value={deviceId ? String(deviceId) : undefined}
          disabled={busy}
          onValueChange={(id) => {
            setPin("");
            setSearch("");
            chooseDevice(Number(id));
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("factory.factoryAttendanceDevicesCard.selectMachine")} />
          </SelectTrigger>
          <SelectContent>
            {available.map((device) => (
              <SelectItem key={device.id} value={String(device.id)}>
                {device.name} — {device.serialNumber}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Label>
      {deviceId > 0 && <DirectorySelector person={person} state={state} />}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("factory.personDevice.loadError")}
        </p>
      )}
      {devices.notice.message && (
        <p
          role={devices.notice.failed ? "alert" : "status"}
          className={devices.notice.failed ? "text-sm text-destructive" : "text-sm"}
        >
          {devices.notice.message}
        </p>
      )}
    </PersonFormSection>
  );
}

function DirectorySelector({
  person,
  state,
}: {
  person: Person & { companyId: number };
  state: ReturnType<typeof useDeviceLinkState>;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { companyId, kind, personId } = person;
  const { devices, query, deviceId, disabled, pin, setPin, search, setSearch, linked, known, options, choice } = state;
  const link = async () => {
    if (!choice) return;
    if (
      await devices.submit({
        action: "map",
        companyId,
        deviceId,
        mappings: [{ deviceUserId: choice.deviceUserId, kind, personId }],
      })
    )
      setPin("");
  };
  return (
    <>
      <Label className="space-y-1">
        {t("factory.personDevice.search")}
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("factory.personDevice.search")}
        />
      </Label>
      <div className="sm:col-span-2 space-y-2">
        {[...linked, ...known.map((row) => ({ deviceUserId: row.deviceUserId, name: "" }))].map((row) => (
          <div className="text-sm" key={row.deviceUserId}>
            {t("factory.attendanceDevices.linked")}: {row.deviceUserId}
            {row.name ? ` — ${row.name}` : ""}
          </div>
        ))}
        <Select value={pin || undefined} disabled={disabled || options.length === 0} onValueChange={setPin}>
          <SelectTrigger data-testid="select-enrolled-machine-user">
            <SelectValue placeholder={t("factory.personDevice.select")} />
          </SelectTrigger>
          <SelectContent>
            {options.slice(0, 200).map((row) => (
              <SelectItem key={row.deviceUserId} value={row.deviceUserId}>
                {row.deviceUserId} — {row.name || "—"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {query.data?.directorySyncedAt ? t("factory.personDevice.synced") : t("factory.personDevice.waiting")}
        </p>
        {options.length > 200 && <p className="text-xs text-muted-foreground">{t("factory.personDevice.refine")}</p>}
        <Button type="button" disabled={disabled || !choice} onClick={voidAsync(link)}>
          {t("factory.attendanceDeviceMappings.linkPersonnel")}
        </Button>
      </div>
    </>
  );
}
