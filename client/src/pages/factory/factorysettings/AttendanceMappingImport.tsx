import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { downloadBlob } from "@/lib/downloadBlob";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { AttendanceMappingInput, AttendanceMappingRow } from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { ATTENDANCE_MAPPING_HEADER, attendanceMappingCsv, parseAttendanceMappingCsv } from "./attendanceMappingCsv";

const MAX_CSV_BYTES = 128 * 1024;

type Props = {
  mappings: readonly AttendanceMappingRow[];
  exportName: string;
  disabled: boolean;
  link: (mappings: AttendanceMappingInput[]) => Promise<boolean>;
};

/** Links many PINs at once from a CSV, and exports the page's active links in the same format. */
export function AttendanceMappingImport({ mappings, exportName, disabled, link }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [csv, setCsv] = useState("");
  const [error, setError] = useState("");
  const importMappings = async () => {
    try {
      setError("");
      if (await link(parseAttendanceMappingCsv(csv))) setCsv("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("factory.attendanceDevices.csvInvalidFile"));
    }
  };
  const readFile = (file: File) => {
    if (file.size > MAX_CSV_BYTES) {
      setError(t("factory.attendanceDevices.csvTooLarge"));
      return;
    }
    void file
      .text()
      .then((value) => {
        setCsv(value);
        setError("");
      })
      .catch(() => setError(t("factory.attendanceDevices.csvUnreadable")));
  };
  return (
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
          if (file) readFile(file);
        }}
      />
      <Textarea
        aria-label={t("factory.attendanceDeviceMappings.csvMappings")}
        value={csv}
        onChange={(e) => setCsv(e.target.value)}
        placeholder={ATTENDANCE_MAPPING_HEADER + "\n0007,worker,123"}
        maxLength={MAX_CSV_BYTES}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled || !csv.trim()} onClick={() => void importMappings()}>
          {t("factory.attendanceDeviceMappings.importMappings")}
        </Button>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() =>
            downloadBlob(new Blob([attendanceMappingCsv(mappings)], { type: "text/csv;charset=utf-8" }), exportName)
          }
        >
          {t("factory.attendanceDeviceMappings.exportActiveMappingsOnThisPage")}
        </Button>
      </div>
    </div>
  );
}
