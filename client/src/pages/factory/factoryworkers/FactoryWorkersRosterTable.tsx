// Extracted from ./FactoryWorkersRosterPanel.tsx to keep that module under the source-size cap.
import { DataTable } from "@/components/ui/data-table";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { PeopleEmptyMessage } from "../people/PeopleRoster";
import type { useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";
import { workerRosterLabels, type WorkerRosterField } from "./useFactoryWorkersColumnMenus";
import { workerRosterColumns } from "./workerRosterColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

type FactoryWorkersRosterTableProps = Pick<
  ReturnType<typeof useFactoryWorkersRosterPanelState>,
  | "amountDue"
  | "canChangeExistingRecords"
  | "docCounts"
  | "filteredWorkers"
  | "rosterRowNumbers"
  | "columnMenus"
  | "isLoading"
  | "openEdit"
  | "openEndContract"
  | "reactivateMutation"
  | "searchQuery"
  | "setLocation"
  | "statusFilter"
>;

export function FactoryWorkersRosterTable({
  filteredWorkers,
  columnMenus,
  isLoading,
  searchQuery,
  setLocation,
  statusFilter,
  ...columnContext
}: FactoryWorkersRosterTableProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  const heading = (field: WorkerRosterField) => ({
    header: workerRosterLabels[field],
    headerMenu: columnMenus.render(field, "desktop"),
  });
  return (
    <DataTable
      columns={workerRosterColumns({ ...columnContext, t, fmt, heading })}
      rows={filteredWorkers}
      rowKey={(worker) => worker.id}
      onRowClick={(worker) => setLocation(`/factory/workers/${worker.id}`)}
      rowProps={(worker) => ({
        className: "group transition-colors hover:bg-primary/5",
        "data-testid": `row-worker-${worker.id}`,
      })}
      loading={isLoading}
      loadingMessage={t("factory-staff.loading")}
      emptyMessage={
        <PeopleEmptyMessage
          title={t("factory-staff.noWorkersFound2")}
          hint={
            columnMenus.active || searchQuery || statusFilter !== "All"
              ? t("factory-staff.tryAdjustingYourSearch")
              : t("factory-staff.addYourFirstWorker")
          }
        />
      }
      // Keeps the eleven columns readable on tablets: the table scrolls sideways instead of squeezing its headers.
      className="w-full min-w-[76rem] table-fixed"
      wrapperClassName="rounded-xl border-border/70 bg-card/70 shadow-sm"
    />
  );
}
