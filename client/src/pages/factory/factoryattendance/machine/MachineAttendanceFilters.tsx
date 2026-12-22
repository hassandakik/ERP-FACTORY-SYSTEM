import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MachineAttendanceReport } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { MACHINE_STATUSES, statusLabel } from "./machineAttendanceLabels";
import type { MachineAttendanceFilters as Filters } from "./useMachineAttendance";

const SELECT_CLASS = "block h-10 w-full rounded-md border bg-background px-3";

type Props = {
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  locations: MachineAttendanceReport["locations"];
  busy: boolean;
  /** The refresh button, placed as the last cell of the grid. */
  children: ReactNode;
};

export function MachineAttendanceFilters({ filters, onChange, locations, busy, children }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Label className="space-y-1">
        {t("factory.factoryMachineAttendanceCard.from")}
        <Input type="date" value={filters.from} disabled={busy} onChange={(e) => onChange({ from: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.factoryMachineAttendanceCard.to")}
        <Input type="date" value={filters.to} disabled={busy} onChange={(e) => onChange({ to: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.factoryMachineAttendanceCard.search")}
        <Input value={filters.search} onChange={(e) => onChange({ search: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.factoryMachineAttendanceCard.status")}
        <select className={SELECT_CLASS} value={filters.status} onChange={(e) => onChange({ status: e.target.value })}>
          <option value="">{t("factory.factoryMachineAttendanceCard.allStatuses")}</option>
          {MACHINE_STATUSES.map((value) => (
            <option key={value} value={value}>
              {statusLabel(value, t)}
            </option>
          ))}
        </select>
      </Label>
      <Label className="space-y-1">
        {t("factory.factoryMachineAttendanceCard.location")}
        <select
          className={SELECT_CLASS}
          value={filters.locationId}
          onChange={(e) => onChange({ locationId: e.target.value })}
        >
          <option value="">{t("factory.factoryMachineAttendanceCard.allLocations")}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
            </option>
          ))}
        </select>
      </Label>
      <div className="flex items-end">{children}</div>
    </div>
  );
}
