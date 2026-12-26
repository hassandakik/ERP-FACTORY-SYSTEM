// Extracted from ./FactoryWorkersRosterPanel.tsx to keep that module under the source-size cap.
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PEOPLE_TABLE_HEAD_CLASS, PeopleEmptyRow } from "../people/PeopleRoster";
import { WorkerRosterRow, WorkerRosterSkeletonRow } from "./FactoryWorkerRosterRow";
import type { useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";
import { workerRosterLabels, type WorkerRosterField } from "./useFactoryWorkersColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

type PanelState = ReturnType<typeof useFactoryWorkersRosterPanelState>;

type FactoryWorkersRosterPanelTableBodySectionProps = Pick<
  PanelState,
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

export function FactoryWorkersRosterPanelTableBodySection({
  amountDue,
  canChangeExistingRecords,
  docCounts,
  filteredWorkers,
  rosterRowNumbers,
  columnMenus,
  isLoading,
  openEdit,
  openEndContract,
  reactivateMutation,
  searchQuery,
  setLocation,
  statusFilter,
}: FactoryWorkersRosterPanelTableBodySectionProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  if (!isLoading && filteredWorkers.length) {
    return (
      <DirectoryChunks
        table
        columns={11}
        count={filteredWorkers.length}
        render={(start, end) =>
          filteredWorkers
            .slice(start, end)
            .map((worker, idx) => (
              <WorkerRosterRow
                key={worker.id}
                worker={worker}
                idx={(rosterRowNumbers.get(worker.id) ?? start + idx + 1) - 1}
                amountDue={amountDue}
                canChangeExistingRecords={canChangeExistingRecords}
                docCounts={docCounts}
                openEdit={openEdit}
                openEndContract={openEndContract}
                reactivateMutation={reactivateMutation}
                setLocation={setLocation}
              />
            ))
        }
      />
    );
  }
  return (
    <TableBody>
      {isLoading ? (
        Array.from({ length: 6 }, (_, i) => <WorkerRosterSkeletonRow key={i} />)
      ) : (
        <PeopleEmptyRow
          colSpan={11}
          title={t("factory-staff.noWorkersFound2")}
          hint={
            columnMenus.active || searchQuery || statusFilter !== "All"
              ? t("factory-staff.tryAdjustingYourSearch")
              : t("factory-staff.addYourFirstWorker")
          }
        />
      )}
    </TableBody>
  );
}

export function FactoryWorkersRosterPanelTableHeaderSection({
  columnMenus,
  isPhone,
}: {
  columnMenus: PanelState["columnMenus"];
  isPhone: boolean;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const label = (field: WorkerRosterField) =>
    isPhone ? workerRosterLabels[field] : columnMenus.render(field, "desktop");
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="border-b border-border/70 bg-muted/65 hover:bg-muted/65">
        <TableHead className={`w-16 text-center px-0 ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("number")}</TableHead>
        <TableHead className={`w-[16%] ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("worker")}</TableHead>
        <TableHead className={`w-[16%] ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("position")}</TableHead>
        <TableHead className={`w-[11%] ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("nationality")}</TableHead>
        <TableHead className={`w-[11%] ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("location")}</TableHead>
        <TableHead className={`w-[10%] text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("salary")}</TableHead>
        <TableHead className={`w-[8%] text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("transport")}</TableHead>
        <TableHead className={`w-[8%] text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("advance")}</TableHead>
        <TableHead className={`w-[10%] text-end ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("dueToday")}</TableHead>
        <TableHead className={`w-[100px] ${PEOPLE_TABLE_HEAD_CLASS}`}>{label("status")}</TableHead>
        <TableHead className="w-[64px] py-2">
          <span className="sr-only">{t("factory-staff.workerActions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
