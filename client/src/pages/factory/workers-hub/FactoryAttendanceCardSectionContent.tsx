import type { WorkerRow } from "@/pages/factory/factoryattendance/types";
// Extracted from ./FactoryAttendanceCardSection.tsx
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AttendanceStatus } from "../factoryattendance/types";
import { STATUS_COLORS, STATUS_OPTIONS } from "../factoryattendance/utils";
import { useFactoryAttendanceState } from "./useFactoryAttendanceState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function FactoryAttendanceCardSectionContent({
  attendanceMap,
  notesMap,
  setNotes,
  setStatus,
  visibleWorkers,
  workers,
}: Pick<
  Pick<
    ReturnType<typeof useFactoryAttendanceState>,
    | "attendanceMap"
    | "attendancePct"
    | "counts"
    | "handleSave"
    | "isLoading"
    | "notesMap"
    | "recordChanges"
    | "saveMutation"
    | "selectedDate"
    | "setNotes"
    | "setStatus"
    | "setStatusFilter"
    | "setWorkerSearch"
    | "statusFilter"
    | "visibleWorkers"
    | "workerSearch"
    | "workers"
  >,
  "attendanceMap" | "notesMap" | "setNotes" | "setStatus" | "visibleWorkers" | "workers"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto sm:block">
        <MobileCardsTable className="w-full min-w-2xl text-sm">
          <AttendanceTableHeader />
          <tbody>
            {visibleWorkers.map((worker) => {
              const idx = workers.findIndex((item) => item.id === worker.id);
              const status = attendanceMap[worker.id];
              return (
                <tr
                  key={worker.id}
                  data-testid={`row-worker-${worker.id}`}
                  className="border-b transition-colors last:border-0 even:bg-muted/20 hover:bg-muted/50"
                >
                  <td className="px-4 py-2 text-muted-foreground">{idx + 1}</td>
                  <td
                    className="px-4 py-2 font-mono text-xs font-semibold text-brand-soft-foreground"
                    data-testid={`text-worker-code-${worker.id}`}
                  >
                    {worker.employeeCode ?? "—"}
                  </td>
                  <td className="px-4 py-2" dir="auto">
                    <div className="font-semibold" data-testid={`text-worker-name-${worker.id}`}>
                      {worker.fullName}
                    </div>
                    {(worker.position || worker.department) && (
                      <div className="mt-0.5 text-xs text-muted-foreground">{worker.position || worker.department}</div>
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <Select value={status ?? ""} onValueChange={(v) => setStatus(worker.id, v as AttendanceStatus)}>
                      <SelectTrigger
                        aria-label={worker.fullName}
                        data-testid={`select-status-${worker.id}`}
                        data-attendance-status={status}
                        className={`text-xs font-semibold ${STATUS_COLORS[status] ?? ""}`}
                      >
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="px-4 py-2">
                    <Input
                      data-testid={`input-notes-${worker.id}`}
                      placeholder={t("factory-staff.optionalNotes")}
                      value={notesMap[worker.id] ?? ""}
                      onChange={(e) => setNotes(worker.id, e.target.value)}
                      className="text-xs md:text-xs"
                      dir="auto"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </MobileCardsTable>
      </div>

      {/* Mobile cards */}
      <div className="space-y-2.5 p-3 sm:hidden">
        {visibleWorkers.map((worker) => {
          const idx = workers.findIndex((item) => item.id === worker.id);
          const status = attendanceMap[worker.id];
          return (
            <div
              key={worker.id}
              data-testid={`card-worker-${worker.id}`}
              className="space-y-3 rounded-xl border bg-muted/20 p-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-sm" dir="auto" data-testid={`text-worker-name-mobile-${worker.id}`}>
                    {worker.fullName}
                  </p>
                  <WorkerCodeMobileSection worker={worker} />
                </div>
                <span className="text-xs text-muted-foreground shrink-0">{idx + 1}</span>
              </div>
              <Select value={status ?? ""} onValueChange={(v) => setStatus(worker.id, v as AttendanceStatus)}>
                <SelectTrigger
                  aria-label={worker.fullName}
                  data-testid={`select-status-mobile-${worker.id}`}
                  data-attendance-status={status}
                  className={`h-11 text-sm font-semibold ${STATUS_COLORS[status] ?? ""}`}
                >
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                data-testid={`input-notes-mobile-${worker.id}`}
                placeholder={t("factory-staff.notesOptional")}
                value={notesMap[worker.id] ?? ""}
                onChange={(e) => setNotes(worker.id, e.target.value)}
                className="h-11"
                dir="auto"
              />
            </div>
          );
        })}
      </div>
    </>
  );
}

function AttendanceTableHeader() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted">
      <tr className="border-b border-border/60">
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-8">#</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-24">{t("factory-staff.code")}</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground">{t("factory-staff.workerName")}</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-44">{t("factory-staff.status")}</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground">{t("factory-staff.notes")}</th>
      </tr>
    </thead>
  );
}

function WorkerCodeMobileSection({ worker }: { worker: WorkerRow }) {
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {worker.employeeCode && (
        <span className="font-mono" data-testid={`text-worker-code-mobile-${worker.id}`}>
          {worker.employeeCode}
        </span>
      )}
      {(worker.position || worker.department) && <span>{worker.position || worker.department}</span>}
    </div>
  );
}
