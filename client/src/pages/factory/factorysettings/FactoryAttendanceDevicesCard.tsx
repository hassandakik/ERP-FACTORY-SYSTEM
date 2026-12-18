import { useState } from "react";
import { confirmAction } from "@/components/ConfirmHost";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  FACTORY_ATTENDANCE_DEVICE_PATH as PATH,
  attendanceDeviceAction,
  type AttendanceDeviceAction,
  type AttendanceDeviceView,
} from "@shared/factoryAttendanceDeviceContract";
import { AttendanceDeviceMappings } from "./AttendanceDeviceMappings";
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

  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [deviceId, setDeviceId] = useState(0);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [name, setName] = useState("");
  const [serial, setSerial] = useState("");
  const [location, setLocation] = useState("");
  const [model, setModel] = useState("SpeedFace-V5L");
  const [timezone, setTimezone] = useState("Asia/Beirut");
  const [credential, setCredential] = useState<{ deviceId: number; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  const query = useQuery<AttendanceDeviceView>({
    queryKey: companyQueryKey(PATH, companyId, deviceId, search, offset),
    queryFn: async () => {
      const params = new URLSearchParams({
        companyId: String(companyId),
        deviceId: String(deviceId),
        q: search,
        offset: String(offset),
      });
      const response = await factoryApiRequest("GET", PATH + "?" + params);
      const data: AttendanceDeviceView = await response.json();
      if (data.companyId !== companyId) throw new Error("Company changed; reload the page.");
      return data;
    },
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === companyId && previousQuery.queryKey[2] === deviceId ? previous : undefined,
    enabled: open,
    refetchInterval: open ? 15000 : false,
    retry: false,
  });
  const data = query.data;
  const current = data?.devices.find((device) => device.id === deviceId);
  const disabled = busy || !data || query.isError || query.isPlaceholderData;
  const chooseDevice = (id: number) => {
    setDeviceId(id);
    setSearch("");
    setOffset(0);
    setCredential(null);
    setMessage("");
  };

  async function submit(action: AttendanceDeviceAction): Promise<boolean> {
    if (busy) return false;
    const checked = attendanceDeviceAction.safeParse(action);
    if (!checked.success) {
      setMessage("Check required fields and IDs before saving.");
      setFailed(true);
      return false;
    }
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const response = await factoryApiRequest("POST", PATH, checked.data);
      const result: { deviceId?: number; credential?: string; added?: number; existing?: number } =
        await response.json();
      if (action.action === "register" && result.deviceId) {
        chooseDevice(result.deviceId);
        setName("");
        setSerial("");
      }
      if (result.credential && result.deviceId) {
        setCredential({ deviceId: result.deviceId, value: result.credential });
      }
      setMessage(
        action.action === "map"
          ? String(result.added ?? 0) + " mappings added; " + String(result.existing ?? 0) + " already linked."
          : "Saved."
      );
      await queryClient.invalidateQueries({ queryKey: companyQueryKey(PATH, companyId) });
      return true;
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Unable to save. Refresh and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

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
              setCredential(null);
            }}
          >
            {open ? "Close" : "Manage devices"}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="space-y-5">
          <p className="text-sm text-muted-foreground">
            {t("factory.factoryAttendanceDevicesCard.faceAndFingerprintEnrollmentStaysOn")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
              {t("factory.factoryAttendanceDevicesCard.refreshConnection")}
            </Button>
            {query.isPending && (
              <span className="text-sm">{t("factory.factoryAttendanceDevicesCard.loadingDevices")}</span>
            )}
          </div>
          {query.isError && (
            <p role="alert" className="text-sm text-destructive">
              {query.error instanceof Error ? query.error.message : "Unable to load devices."}
            </p>
          )}
          {message && (
            <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-destructive" : "text-sm"}>
              {message}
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
                value={credential.value}
                autoComplete="off"
              />
              <Button variant="outline" size="sm" onClick={() => setCredential(null)}>
                {t("factory.factoryAttendanceDevicesCard.dismissCredential")}
              </Button>
            </div>
          )}
          <form
            className="space-y-3 rounded-lg border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit({
                action: "register",
                companyId,
                name,
                serialNumber: serial,
                locationId: Number(location),
                model,
                timezone,
              });
            }}
          >
            <p className="font-medium">{t("factory.factoryAttendanceDevicesCard.registerAMachine")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Label className="space-y-1">
                {t("factory.factoryAttendanceDevicesCard.machineName")}
                <Input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
              </Label>
              <Label className="space-y-1">
                {t("factory.factoryAttendanceDevicesCard.serialNumber")}
                <Input required maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} />
              </Label>
              <Label className="space-y-1">
                {t("factory.factoryAttendanceDevicesCard.factoryLocation")}
                <select
                  className="block h-10 w-full rounded-md border bg-background px-3"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                >
                  <option value="">{t("factory.factoryAttendanceDevicesCard.selectLocation")}</option>
                  {data?.locations.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </Label>
              <Label className="space-y-1">
                {t("factory.factoryAttendanceDevicesCard.model")}
                <Input required maxLength={100} value={model} onChange={(e) => setModel(e.target.value)} />
              </Label>
              <Label className="space-y-1">
                {t("factory.factoryAttendanceDevicesCard.ianaTimezone")}
                <Input required maxLength={100} value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              </Label>
            </div>
            <Button type="submit" disabled={disabled}>
              {t("factory.factoryAttendanceDevicesCard.registerDisabledDevice")}
            </Button>
          </form>
          <Label className="space-y-1">
            {t("factory.factoryAttendanceDevicesCard.manageRegisteredMachine")}
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              disabled={busy}
              value={deviceId}
              onChange={(e) => chooseDevice(Number(e.target.value))}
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
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{current.name}</span>
                <Badge variant={current.enabled ? "default" : "secondary"}>
                  {!current.enabled ? "Disabled" : current.online ? "Online" : "Offline / awaiting heartbeat"}
                </Badge>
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
                  <dt className="text-muted-foreground">
                    {t("factory.factoryAttendanceDevicesCard.lastHeartbeatUtc")}
                  </dt>
                  <dd>{current.lastSeenAt ?? "Never"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("factory.factoryAttendanceDevicesCard.lastUploadUtc")}</dt>
                  <dd>{current.lastSyncAt ?? "Never"}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={disabled}
                  onClick={() => void submit({ action: "enable", companyId, deviceId, enabled: !current.enabled })}
                >
                  {current.enabled ? "Disable device" : "Enable for pilot"}
                </Button>
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={async () => {
                    if (
                      await confirmAction({
                        title: "Rotate the credential?",
                        description: "The device will be disabled until you configure its new credential.",
                        tone: "destructive",
                      })
                    ) {
                      void submit({ action: "rotate", companyId, deviceId });
                    }
                  }}
                >
                  {t("factory.factoryAttendanceDevicesCard.rotateCredential")}
                </Button>
              </div>
              <AttendanceDeviceMappings
                key={deviceId}
                data={data}
                companyId={companyId}
                deviceId={deviceId}
                search={search}
                onSearch={setSearch}
                offset={offset}
                onOffset={setOffset}
                disabled={disabled}
                submit={submit}
              />
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
