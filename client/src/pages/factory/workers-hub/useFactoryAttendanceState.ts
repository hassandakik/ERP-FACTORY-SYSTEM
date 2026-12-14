// Extracted from ./FactoryAttendance.tsx to keep that module under the source-size cap.
import {
  exportWeeklyExcel,
  generateWeeklyBlankSheetHtml,
  generateWeeklyResultsSheetHtml,
  getWeekDays,
} from "../factoryattendance/utils";
import { useFactoryAttendanceData } from "./useFactoryAttendanceData";

export function useFactoryAttendanceState() {
  const attendance = useFactoryAttendanceData();
  // The roster needs these three; the page gets everything else as is.
  const { data, openPrintWindow, shift, ...shared } = attendance;
  const { attendanceMap, notesMap, printDialog, rangeEnd, rangeStart, selectedDate, setPrintDialog } = attendance;
  const roster = useFactoryAttendanceRoster({
    attendanceMap,
    data,
    notesMap,
    openPrintWindow,
    printDialog,
    rangeEnd,
    rangeStart,
    selectedDate,
    setPrintDialog,
    shift,
    statusFilter: attendance.statusFilter,
    workerSearch: attendance.workerSearch,
  });
  return { ...shared, ...roster };
}

type AttendanceData = Awaited<ReturnType<typeof useFactoryAttendanceData>>;
type RosterWorker = NonNullable<AttendanceData["data"]>["workers"][number];
type AttendanceMap = AttendanceData["attendanceMap"];

/** Active workers sorted by employee code (HMD001, HMD002…), code-less ones last by name. */
function activeWorkersByCode(allWorkers: RosterWorker[]): RosterWorker[] {
  // UI only shows active workers in the attendance grid, sorted by employee code (HMD001, HMD002…)
  return [...allWorkers.filter((w) => w.active !== false)].sort((a, b) => {
    const codeA = a.employeeCode ?? "";
    const codeB = b.employeeCode ?? "";
    if (!codeA && !codeB) return a.fullName.localeCompare(b.fullName);
    if (!codeA) return 1;
    if (!codeB) return -1;
    // Extract trailing numeric portion for natural sort (HMD001 < HMD002 < HMD010)
    const numA = parseInt(codeA.replace(/\D/g, ""), 10) || 0;
    const numB = parseInt(codeB.replace(/\D/g, ""), 10) || 0;
    if (numA !== numB) return numA - numB;
    return codeA.localeCompare(codeB);
  });
}

function attendanceCounts(workers: RosterWorker[], attendanceMap: AttendanceMap) {
  return {
    total: workers.length,
    present: workers.filter((w) => (attendanceMap[w.id] ?? "Present") === "Present").length,
    absent: workers.filter((w) => attendanceMap[w.id] === "Absent").length,
    other: workers.filter((w) => {
      const s = attendanceMap[w.id] ?? "Present";
      return s !== "Present" && s !== "Absent";
    }).length,
  };
}

function workerMatchesSearch(worker: RosterWorker, workerSearchNeedle: string): boolean {
  return (
    !workerSearchNeedle ||
    worker.fullName.toLowerCase().includes(workerSearchNeedle) ||
    (worker.employeeCode ?? "").toLowerCase().includes(workerSearchNeedle) ||
    (worker.position ?? "").toLowerCase().includes(workerSearchNeedle) ||
    (worker.department ?? "").toLowerCase().includes(workerSearchNeedle)
  );
}

function statusMatchesFilter(status: string, statusFilter: string): boolean {
  return (
    statusFilter === "all" ||
    (statusFilter === "present" && status === "Present") ||
    (statusFilter === "absent" && status === "Absent") ||
    (statusFilter === "other" && status !== "Present" && status !== "Absent")
  );
}

type PrintInputs = Pick<
  AttendanceData,
  | "attendanceMap"
  | "data"
  | "notesMap"
  | "openPrintWindow"
  | "printDialog"
  | "selectedDate"
  | "setPrintDialog"
  | "shift"
> & { workers: RosterWorker[] };

/** Prints or exports the weekly sheet chosen in the print dialog, then closes it. */
function printAttendanceSheet(
  lang: "en" | "ar",
  {
    workers,
    attendanceMap,
    data,
    notesMap,
    openPrintWindow,
    printDialog,
    selectedDate,
    setPrintDialog,
    shift,
  }: PrintInputs
) {
  const weekDays = getWeekDays(selectedDate);
  if (printDialog === "blank") {
    // Print only active workers — inactive ones should not appear
    const html = generateWeeklyBlankSheetHtml(workers, weekDays, shift, lang);
    openPrintWindow(html);
  } else if (printDialog === "results") {
    const html = generateWeeklyResultsSheetHtml(
      workers, // active workers only
      attendanceMap,
      notesMap,
      weekDays,
      selectedDate,
      shift,
      lang
    );
    openPrintWindow(html);
  } else if (printDialog === "excel-blank") {
    void exportWeeklyExcel({
      workers: data?.workers ?? [],
      weekDays,
      shift,
      lang,
      type: "blank",
      attendanceMap: {},
      notesMap: {},
      selectedDate,
    });
  } else if (printDialog === "excel-results") {
    void exportWeeklyExcel({
      workers: data?.workers ?? [],
      weekDays,
      shift,
      lang,
      type: "results",
      attendanceMap,
      notesMap,
      selectedDate,
    });
  }
  // Note: data?.workers now contains all workers (active + inactive);
  // exportWeeklyExcel splits them into two sheets internally.
  setPrintDialog(null);
}

function useFactoryAttendanceRoster({
  attendanceMap,
  data,
  notesMap,
  openPrintWindow,
  printDialog,
  rangeEnd,
  rangeStart,
  selectedDate,
  setPrintDialog,
  shift,
  statusFilter,
  workerSearch,
}: Pick<
  Awaited<ReturnType<typeof useFactoryAttendanceData>>,
  | "attendanceMap"
  | "data"
  | "notesMap"
  | "openPrintWindow"
  | "printDialog"
  | "rangeEnd"
  | "rangeStart"
  | "selectedDate"
  | "setPrintDialog"
  | "shift"
  | "statusFilter"
  | "workerSearch"
>) {
  const handlePrintWithLang = (lang: "en" | "ar") =>
    printAttendanceSheet(lang, {
      workers,
      attendanceMap,
      data,
      notesMap,
      openPrintWindow,
      printDialog,
      selectedDate,
      setPrintDialog,
      shift,
    });

  // All workers (active + inactive) — used only by the Excel export
  const allWorkers = data?.workers ?? [];
  const workers = activeWorkersByCode(allWorkers);
  const counts = attendanceCounts(workers, attendanceMap);

  const reportAbsentWorkers = workers
    .filter((worker) => attendanceMap[worker.id] === "Absent")
    .sort((a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base", numeric: true }));
  const attendancePct = counts.total > 0 ? Math.round((counts.present / counts.total) * 100) : 0;
  const rangeInvalid = Boolean(rangeStart && rangeEnd && rangeStart > rangeEnd);
  const workerSearchNeedle = workerSearch.trim().toLowerCase();
  const visibleWorkers = workers.filter(
    (worker) =>
      workerMatchesSearch(worker, workerSearchNeedle) &&
      statusMatchesFilter(attendanceMap[worker.id] ?? "Present", statusFilter)
  );
  return { attendancePct, counts, handlePrintWithLang, rangeInvalid, reportAbsentWorkers, visibleWorkers, workers };
}
