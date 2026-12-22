import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import type { AttendanceDeviceView, AttendanceMappingRow } from "@shared/factoryAttendanceDeviceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

const PAGE_SIZE = 500;

type Props = {
  data: AttendanceDeviceView;
  offset: number;
  onOffset: (value: number) => void;
  disabled: boolean;
  retire: (mappingId: number) => void;
};

/** The device's PIN links, one server page at a time. */
export function AttendanceMappingTable({ data, offset, onOffset, disabled, retire }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const confirmRetire = async (row: AttendanceMappingRow) => {
    const confirmed = await confirmAction({
      title: t("factory.attendanceDevices.retireTitle"),
      description: t("factory.attendanceDevices.retireDescription"),
      tone: "destructive",
    });
    if (confirmed) retire(row.id);
  };
  const columns: DataTableColumn<AttendanceMappingRow>[] = [
    { id: "pin", header: "PIN", value: (row) => row.deviceUserId },
    {
      id: "personnel",
      header: t("factory.attendanceDeviceMappings.personnel"),
      value: (row) =>
        row.workerId !== null
          ? row.workerName
          : [row.employeeFirstName, row.employeeLastName].filter(Boolean).join(" "),
    },
    {
      id: "internalId",
      header: t("factory.attendanceDeviceMappings.internalId"),
      value: (row) =>
        row.workerId !== null
          ? t("factory.attendanceDeviceMappings.worker") + " " + row.workerId
          : t("factory.attendanceDeviceMappings.employee") + " " + row.employeeId,
    },
    {
      id: "status",
      header: t("factory.attendanceDeviceMappings.status"),
      value: (row) => (row.active ? t("factory.attendanceDevices.linked") : t("factory.attendanceDevices.retired")),
    },
    {
      id: "action",
      header: t("factory.attendanceDeviceMappings.action"),
      phone: "actions",
      cell: (row) =>
        row.active && (
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => void confirmRetire(row)}>
            {t("factory.attendanceDeviceMappings.retire")}
          </Button>
        ),
    },
  ];
  return (
    <>
      <DataTable
        columns={columns}
        rows={data.mappings}
        rowKey={(row) => row.id}
        emptyMessage={t("factory.attendanceDeviceMappings.noMappingsOnThisPage")}
        aria-label={t("factory.attendanceDeviceMappings.personnelMapping")}
      />
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={offset === 0 || disabled}
          onClick={() => onOffset(Math.max(0, offset - PAGE_SIZE))}
        >
          {t("factory.attendanceDeviceMappings.previous")}
        </Button>
        <span className="text-sm">
          {t("factory.attendanceDeviceMappings.page", { value: Math.floor(offset / PAGE_SIZE) + 1 })}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={!data.mappingsMore || disabled}
          onClick={() => onOffset(offset + PAGE_SIZE)}
        >
          {t("factory.attendanceDeviceMappings.next")}
        </Button>
      </div>
    </>
  );
}
