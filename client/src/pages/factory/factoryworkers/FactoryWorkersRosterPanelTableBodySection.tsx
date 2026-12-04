// Extracted from ./FactoryWorkersRosterPanel.tsx to keep that module under the source-size cap.
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PEOPLE_TABLE_HEAD_CLASS, PeopleEmptyRow } from "../people/PeopleRoster";
import { WorkerRosterRow, WorkerRosterSkeletonRow } from "./FactoryWorkerRosterRow";
import { useFactoryWorkersRosterPanelState } from "./useFactoryWorkersRosterPanelState";

export function FactoryWorkersRosterPanelTableBodySection({
  amountDue,
  canChangeExistingRecords,
  docCounts,
  filteredWorkers,
  isLoading,
  openEdit,
  openEndContract,
  reactivateMutation,
  searchQuery,
  setLocation,
  statusFilter,
}: Pick<
  ReturnType<typeof useFactoryWorkersRosterPanelState>,
  | "amountDue"
  | "canChangeExistingRecords"
  | "docCounts"
  | "filteredWorkers"
  | "isLoading"
  | "openEdit"
  | "openEndContract"
  | "reactivateMutation"
  | "searchQuery"
  | "setLocation"
  | "statusFilter"
>) {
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
                idx={start + idx}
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
          title="No workers found"
          hint={
            searchQuery || statusFilter !== "All"
              ? "Try adjusting your search or filters"
              : "Add your first worker to get started"
          }
        />
      )}
    </TableBody>
  );
}

export function FactoryWorkersRosterPanelTableHeaderSection() {
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="border-b border-border/70 bg-muted/65 hover:bg-muted/65">
        <TableHead className={`w-10 text-center pl-3 pr-1 ${PEOPLE_TABLE_HEAD_CLASS}`}>#</TableHead>
        <TableHead className={`w-[18%] ${PEOPLE_TABLE_HEAD_CLASS}`}>Worker</TableHead>
        <TableHead className={`w-[16%] ${PEOPLE_TABLE_HEAD_CLASS}`}>Position</TableHead>
        <TableHead className={`w-[11%] ${PEOPLE_TABLE_HEAD_CLASS}`}>Nationality</TableHead>
        <TableHead className={`w-[12%] ${PEOPLE_TABLE_HEAD_CLASS}`}>Location</TableHead>
        <TableHead className={`w-[10%] text-right ${PEOPLE_TABLE_HEAD_CLASS}`}>Salary</TableHead>
        <TableHead className={`w-[8%] text-right ${PEOPLE_TABLE_HEAD_CLASS}`}>Transport</TableHead>
        <TableHead className={`w-[8%] text-right ${PEOPLE_TABLE_HEAD_CLASS}`}>Advance</TableHead>
        <TableHead className={`w-[10%] text-right ${PEOPLE_TABLE_HEAD_CLASS}`}>Due Today</TableHead>
        <TableHead className={`w-[80px] ${PEOPLE_TABLE_HEAD_CLASS}`}>Status</TableHead>
        <TableHead className="w-[64px] py-2">
          <span className="sr-only">Worker actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
