import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import type { AttendanceDeviceView } from "@shared/factoryAttendanceDeviceContract";
import type { AttendanceDevices } from "./useAttendanceDevices";
import { confirmAction } from "@/components/ConfirmHost";

export function AttendancePersonnelSync({ devices, data }: { devices: AttendanceDevices; data: AttendanceDeviceView }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [selected, setSelected] = useState<string[]>([]);
  const { companyId, provisioning } = data;
  const { deviceId, submit, disabled } = devices;
  const jobs = provisioning?.jobs ?? [];
  async function sync(selection: string[] | "all") {
    if (
      !(await confirmAction({
        title: t("factory.sync.send"),
        description: t("factory.sync.confirm", {
          count: selection === "all" ? t("factory.sync.all") : selection.length,
        }),
      }))
    )
      return;
    if (await submit({ action: "syncPersonnel", companyId, deviceId, selection })) setSelected([]);
  }
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled} onClick={() => void sync("all")}>
          {t("factory.sync.all")}
        </Button>
        <Button variant="outline" disabled={disabled || !selected.length} onClick={() => void sync(selected)}>
          {t("factory.sync.selected")} ({selected.length})
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={!!provisioning?.auto}
            disabled={disabled}
            onCheckedChange={(value) =>
              void submit({ action: "autoPersonnel", companyId, deviceId, enabled: value === true })
            }
          />
          {t("factory.sync.auto")}
        </label>
      </div>
      <p className="text-sm">
        {t("factory.sync.verified")} {jobs.filter((j) => j.state === "verified").length} / {jobs.length}
      </p>
      <Input
        placeholder={t("factory.personDevice.search")}
        value={devices.search}
        onChange={(e) => devices.setSearch(e.target.value)}
      />
      <PersonnelList data={data} selected={selected} setSelected={setSelected} disabled={disabled} />
      {data.peopleTruncated && <p>{t("factory.personDevice.refine")}</p>}
    </div>
  );
}
const statusKeys = {
  queued: "factory.sync.queued",
  sent: "factory.sync.sent",
  acknowledged: "factory.sync.ack",
  verified: "factory.sync.verified",
  review: "factory.sync.review",
} as const;

function PersonnelList({
  data,
  selected,
  setSelected,
  disabled,
}: {
  data: AttendanceDeviceView;
  selected: string[];
  setSelected: React.Dispatch<React.SetStateAction<string[]>>;
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const jobs = data.provisioning?.jobs ?? [];
  return (
    <div className="max-h-64 overflow-auto divide-y">
      {data.people.map((person) => {
        const key = person.kind + ":" + person.id;
        const job = jobs.find((j) => j.key === key);
        const link = data.mappings.find(
          (m) => m.active && (person.kind === "worker" ? m.workerId : m.employeeId) === person.id
        );
        return (
          <label key={key} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <Checkbox
              checked={selected.includes(key)}
              disabled={disabled || !!job || !!link}
              onCheckedChange={(value) =>
                setSelected((prev) => (value === true ? [...prev, key] : prev.filter((k) => k !== key)))
              }
            />
            <span className="flex-1">
              {person.name} · {person.code || person.id}
            </span>
            {job ? (
              <span>
                {job.pin} · {t(statusKeys[job.state])}
              </span>
            ) : link ? (
              <span>
                {t("factory.attendanceDevices.linked")} · {link.deviceUserId}
              </span>
            ) : null}
            {link && <span>{link.faceScanAt ? t("factory.sync.faceSeen") : t("factory.sync.faceUnknown")}</span>}
          </label>
        );
      })}
    </div>
  );
}
