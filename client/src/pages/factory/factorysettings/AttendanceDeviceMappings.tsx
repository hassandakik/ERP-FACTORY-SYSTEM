import { useState } from "react";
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
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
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

export function AttendanceDeviceMappings({ data, companyId, deviceId, search, onSearch, offset, onOffset, disabled, submit }: Props) {
  const [pin, setPin] = useState("");
  const [person, setPerson] = useState("");
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const exportText = [
    HEADER,
    ...data.mappings.filter((row) => row.active).map((row) =>
      '"' + row.deviceUserId + '",' + (row.workerId !== null ? "worker," + row.workerId : "employee," + row.employeeId)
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
        <h3 className="font-medium">Personnel mapping</h3>
        <p className="text-sm text-muted-foreground">
          Use the exact user ID enrolled on the terminal, including leading zeroes. Retired PINs cannot be reassigned.
        </p>
      </div>
      {data.unknownPins.length > 0 && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">Unmapped machine PINs (first 100)</p>
          <div className="flex flex-wrap gap-2">
            {data.unknownPins.map((row) => (
              <Button key={row.deviceUserId} type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setPin(row.deviceUserId)}>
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
          void submit({ action: "map", companyId, deviceId, mappings: [{ deviceUserId: pin, kind: selected.kind, personId: selected.id }] })
            .then((ok) => { if (ok) { setPin(""); setPerson(""); } });
        }}
      >
        <Label className="space-y-1">Machine PIN
          <Input required maxLength={64} value={pin} onChange={(e) => setPin(e.target.value)} />
        </Label>
        <Label className="space-y-1">Search Factory personnel
          <Input maxLength={80} value={search} onChange={(e) => { setPerson(""); onSearch(e.target.value); }} />
        </Label>
        <Label className="space-y-1 sm:col-span-2">Link to
          <select className="block h-10 w-full rounded-md border bg-background px-3" required value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Select worker or employee</option>
            {data.people.map((row) => (
              <option key={row.kind + ":" + row.id} value={row.kind + ":" + row.id}>
                {row.kind === "worker" ? "Worker" : "Employee"} · {row.name} · {row.code ?? "No code"} · ID {row.id}
              </option>
            ))}
          </select>
        </Label>
        {data.peopleTruncated && <p className="text-sm text-muted-foreground">Search to narrow the list (100 results per personnel type).</p>}
        <Button type="submit" disabled={disabled || !pin || !person}>Link personnel</Button>
      </form>
      <div className="space-y-2 rounded-md border p-3">
        <p className="font-medium">Bulk mapping — CSV</p>
        <p className="text-sm text-muted-foreground">
          Import a CSV or paste up to 500 rows. Use the internal personnel ID, not the employee code.
          Keep the PIN column as text in Excel to preserve leading zeroes. Imports are all-or-nothing.
        </p>
        <Input
          type="file"
          accept=".csv,text/csv"
          aria-label="Import personnel mapping CSV"
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 128 * 1024) { setError("CSV file exceeds 128 KB."); return; }
            void file.text().then((value) => { setCsv(value); setError(""); }).catch(() => setError("Cannot read file."));
          }}
        />
        <Textarea aria-label="CSV mappings" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={HEADER + "\n0007,worker,123"} maxLength={128 * 1024} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={disabled || !csv.trim()} onClick={() => void importMappings()}>Import mappings</Button>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              const url = URL.createObjectURL(new Blob([exportText], { type: "text/csv;charset=utf-8" }));
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = "attendance-device-" + deviceId + "-mappings-" + offset + ".csv";
              anchor.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Export active mappings on this page
          </Button>
        </div>
      </div>
      <Table mobileLayout="cards">
        <TableHeader><TableRow><TableHead>PIN</TableHead><TableHead>Personnel</TableHead><TableHead>Internal ID</TableHead><TableHead>Status</TableHead><TableHead>Action</TableHead></TableRow></TableHeader>
        <TableBody>
          {data.mappings.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.deviceUserId}</TableCell>
              <TableCell>{row.workerId !== null ? row.workerName : [row.employeeFirstName, row.employeeLastName].filter(Boolean).join(" ")}</TableCell>
              <TableCell>{row.workerId !== null ? "Worker " + row.workerId : "Employee " + row.employeeId}</TableCell>
              <TableCell>{row.active ? "Linked" : "Retired"}</TableCell>
              <TableCell>
                {row.active && <Button size="sm" variant="outline" disabled={disabled} onClick={() => {
                  if (window.confirm("Retire this PIN permanently? Historical scans remain saved.")) {
                    void submit({ action: "retire", companyId, deviceId, mappingId: row.id });
                  }
                }}>Retire</Button>}
              </TableCell>
            </TableRow>
          ))}
          {!data.mappings.length && <TableRow><TableCell colSpan={5}>No mappings on this page.</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={offset === 0 || disabled} onClick={() => onOffset(Math.max(0, offset - 500))}>Previous</Button>
        <span className="text-sm">Page {Math.floor(offset / 500) + 1}</span>
        <Button size="sm" variant="outline" disabled={!data.mappingsMore || disabled} onClick={() => onOffset(offset + 500)}>Next</Button>
      </div>
    </div>
  );
}
