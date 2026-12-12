import { useState } from "react";
import { confirmAction } from "@/components/ConfirmHost";
import { downloadBlob } from "@/lib/downloadBlob";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  type AttendanceDeviceAction,
  type AttendanceDeviceView,
  type AttendanceMappingInput,
} from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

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

const HEADER = "device_user_id,kind,person_id";
export function parseAttendanceMappingCsv(text: string): AttendanceMappingInput[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.shift()?.trim() !== HEADER || lines.length < 1 || lines.length > 500) {
    throw new Error("Use the CSV header device_user_id,kind,person_id and 1–500 rows.");
  }
  const pins = new Set<string>();
  return lines.map((line, index) => {
    const fields = line.split(",").map((part) => part.trim().replace(/^"([^"]*)"$/, "$1"));
    const [deviceUserId, kind, rawId] = fields;
    const personId = Number(rawId);
    if (
      fields.length !== 3 ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(deviceUserId) ||
      (kind !== "worker" && kind !== "employee") ||
      !/^[1-9]\d*$/.test(rawId) ||
      !Number.isSafeInteger(personId) ||
      pins.has(deviceUserId)
    ) {
      throw new Error("Invalid or duplicate mapping on CSV row " + String(index + 2));
    }
    pins.add(deviceUserId);
    return { deviceUserId, kind, personId };
  });
}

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
  const { t, tNode } = useModuleTranslation(factoryCatalog);

  const [pin, setPin] = useState("");
  const [person, setPerson] = useState("");
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const exportText = [
    HEADER,
    ...data.mappings
      .filter((row) => row.active)
      .map(
        (row) =>
          '"' +
          row.deviceUserId +
          '",' +
          (row.workerId !== null ? "worker," + row.workerId : "employee," + row.employeeId)
      ),
  ].join("\r\n");

  const importMappings = async () => {
    try {
      setError("");
      const mappings = parseAttendanceMappingCsv(csv);
      if (await submit({ action: "map", companyId, deviceId, mappings })) setCsv("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid mapping file.");
    }
  };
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
          void submit({
            action: "map",
            companyId,
            deviceId,
            mappings: [{ deviceUserId: pin, kind: selected.kind, personId: selected.id }],
          }).then((ok) => {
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
                {row.kind === "worker"
                  ? t("factory.attendanceDeviceMappings.worker")
                  : t("factory.attendanceDeviceMappings.employee")}{" "}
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
      <div className="space-y-2 rounded-md border p-3">
        <p className="font-medium">{t("factory.attendanceDeviceMappings.bulkMappingCsv")}</p>
        <p className="text-sm text-muted-foreground">{t("factory.attendanceDeviceMappings.importACsvOrPasteUp")}</p>
        <Input
          type="file"
          accept=".csv,text/csv"
          aria-label={t("factory.attendanceDeviceMappings.importPersonnelMappingCsv")}
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 128 * 1024) {
              setError("CSV file exceeds 128 KB.");
              return;
            }
            void file
              .text()
              .then((value) => {
                setCsv(value);
                setError("");
              })
              .catch(() => setError("Cannot read file."));
          }}
        />
        <Textarea
          aria-label={t("factory.attendanceDeviceMappings.csvMappings")}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          placeholder={HEADER + "\n0007,worker,123"}
          maxLength={128 * 1024}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button disabled={disabled || !csv.trim()} onClick={() => void importMappings()}>
            {t("factory.attendanceDeviceMappings.importMappings")}
          </Button>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              downloadBlob(
                new Blob([exportText], { type: "text/csv;charset=utf-8" }),
                "attendance-device-" + deviceId + "-mappings-" + offset + ".csv"
              );
            }}
          >
            {t("factory.attendanceDeviceMappings.exportActiveMappingsOnThisPage")}
          </Button>
        </div>
      </div>
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>PIN</TableHead>
            <TableHead>{t("factory.attendanceDeviceMappings.personnel")}</TableHead>
            <TableHead>{t("factory.attendanceDeviceMappings.internalId")}</TableHead>
            <TableHead>{t("factory.attendanceDeviceMappings.status")}</TableHead>
            <TableHead>{t("factory.attendanceDeviceMappings.action")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.mappings.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.deviceUserId}</TableCell>
              <TableCell>
                {row.workerId !== null
                  ? row.workerName
                  : [row.employeeFirstName, row.employeeLastName].filter(Boolean).join(" ")}
              </TableCell>
              <TableCell>{row.workerId !== null ? "Worker " + row.workerId : "Employee " + row.employeeId}</TableCell>
              <TableCell>{row.active ? "Linked" : "Retired"}</TableCell>
              <TableCell>
                {row.active && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    onClick={async () => {
                      if (
                        await confirmAction({
                          title: "Retire this PIN permanently?",
                          description: "Historical scans remain saved.",
                          tone: "destructive",
                        })
                      ) {
                        void submit({ action: "retire", companyId, deviceId, mappingId: row.id });
                      }
                    }}
                  >
                    {t("factory.attendanceDeviceMappings.retire")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!data.mappings.length && (
            <TableRow>
              <TableCell colSpan={5}>{t("factory.attendanceDeviceMappings.noMappingsOnThisPage")}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={offset === 0 || disabled}
          onClick={() => onOffset(Math.max(0, offset - 500))}
        >
          {t("factory.attendanceDeviceMappings.previous")}
        </Button>
        <span className="text-sm">
          {tNode("factory.attendanceDeviceMappings.page", { value: Math.floor(offset / 500) + 1 })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={!data.mappingsMore || disabled}
          onClick={() => onOffset(offset + 500)}
        >
          {t("factory.attendanceDeviceMappings.next")}
        </Button>
      </div>
    </div>
  );
}
