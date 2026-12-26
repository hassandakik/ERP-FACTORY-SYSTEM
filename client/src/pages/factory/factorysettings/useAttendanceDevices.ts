import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import {
  FACTORY_ATTENDANCE_DEVICE_PATH as PATH,
  attendanceDeviceAction,
  type AttendanceDeviceAction,
  type AttendanceDeviceView,
} from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { factorySetupText } from "@/i18n/catalog/factory-setup";

type ActionResult = { deviceId?: number; credential?: string; added?: number; existing?: number };

/** The company's terminals, the chosen terminal's mappings, and the one place that changes them. */
async function fetchDeviceView(companyId: number, deviceId: number, search: string, offset: number) {
  const params = new URLSearchParams({
    companyId: String(companyId),
    deviceId: String(deviceId),
    q: search,
    offset: String(offset),
  });
  const response = await factoryApiRequest("GET", PATH + "?" + params);
  const data: AttendanceDeviceView = await response.json();
  if (data.companyId !== companyId) throw new Error(factorySetupText("factory-setup.companyChangedReloadThe"));
  return data;
}

export function useAttendanceDevices(companyId: number, open: boolean) {
  const { t } = useModuleTranslation(factoryCatalog);
  const queryClient = useQueryClient();
  const [deviceId, setDeviceId] = useState(0);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [credential, setCredential] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ message: "", failed: false });

  const query = useQuery<AttendanceDeviceView>({
    queryKey: companyQueryKey(PATH, companyId, deviceId, search, offset),
    queryFn: () => fetchDeviceView(companyId, deviceId, search, offset),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === companyId && previousQuery.queryKey[2] === deviceId ? previous : undefined,
    enabled: open,
    refetchInterval: open ? 30_000 : false,
    retry: false,
  });
  const chooseDevice = (id: number) => {
    setDeviceId(id);
    setSearch("");
    setOffset(0);
    setCredential(null);
    setNotice((old) => ({ ...old, message: "" }));
  };

  async function submit(action: AttendanceDeviceAction): Promise<boolean> {
    if (busy) return false;
    const checked = attendanceDeviceAction.safeParse(action);
    if (!checked.success) {
      setNotice({ message: t("factory.attendanceDevices.checkRequiredFields"), failed: true });
      return false;
    }
    setBusy(true);
    setNotice({ message: "", failed: false });
    try {
      const response = await factoryApiRequest("POST", PATH, checked.data);
      const result: ActionResult = await response.json();
      if (action.action === "register" && result.deviceId) chooseDevice(result.deviceId);
      if (result.credential && result.deviceId) setCredential(result.credential);
      const message =
        action.action === "map"
          ? t("factory.attendanceDevices.mappingsSaved", { added: result.added ?? 0, existing: result.existing ?? 0 })
          : t("factory.attendanceDevices.saved");
      setNotice({ message, failed: false });
      await queryClient.invalidateQueries({ queryKey: companyQueryKey(PATH, companyId) });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : t("factory.attendanceDevices.unableToSave");
      setNotice({ message, failed: true });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    query,
    deviceId,
    chooseDevice,
    search,
    setSearch,
    offset,
    setOffset,
    credential,
    dismissCredential: () => setCredential(null),
    submit,
    busy,
    notice,
    disabled: busy || !query.data || query.isError || query.isPlaceholderData,
  };
}
export type AttendanceDevices = ReturnType<typeof useAttendanceDevices>;
