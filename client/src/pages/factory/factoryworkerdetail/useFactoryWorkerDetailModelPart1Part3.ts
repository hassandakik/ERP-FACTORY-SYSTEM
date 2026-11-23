// Extracted from ./useFactoryWorkerDetailModelPart1.ts
import { useState } from "react";
import { FACTORY_WORKERS_HUB_TABS } from "@/factory/config/navigationPresentation";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { useFactoryWorkerDetailModelPart1Part1 } from "./useFactoryWorkerDetailModelPart1Part1";
import type { useFactoryWorkerDetailModelPart1Part2 } from "./useFactoryWorkerDetailModelPart1Part2";

export function useFactoryWorkerDetailModelPart1Part3({
  tabSettings,
  hiddenTabs,
}: Pick<ReturnType<typeof useFactoryWorkerDetailModelPart1Part1>, "tabSettings"> &
  Pick<ReturnType<typeof useFactoryWorkerDetailModelPart1Part2>, "hiddenTabs">) {
  const showDocuments =
    tabSettings?.workerDetailTabDocumentsEnabled !== false && !hiddenTabs.includes("hide_tab_workerdetail_documents");
  // Attendance history reuses the Workers hub Attendance tab's access key and setting.
  const showAttendance =
    tabSettings?.workersTabAttendanceEnabled !== false && !hiddenTabs.includes(FACTORY_WORKERS_HUB_TABS.attendance);

  const { formatDisplayDate } = useDateFormat();
  const formatDate = (val: string | Date | null | undefined) => {
    if (!val) return "—";
    try {
      return formatDisplayDate(val instanceof Date ? val : new Date(val));
    } catch {
      return "—";
    }
  };

  const [endStep, setEndStep] = useState<1 | 2>(1);
  const [endOpen, setEndOpen] = useState(false);
  const [endStart, setEndStart] = useState("");
  const [endEnd, setEndEnd] = useState(new Date().toLocaleDateString("en-CA"));
  const [endCalculating, setEndCalculating] = useState(false);
  const [endResult, setEndResult] = useState<{
    earned: string;
    paid: string;
    advances: string;
    balance: string;
  } | null>(null);
  const [endCashAccountId, setEndCashAccountId] = useState("");
  const [endSubmitting, setEndSubmitting] = useState(false);
  return {
    showDocuments,
    showAttendance,
    formatDisplayDate,
    formatDate,
    endStep,
    setEndStep,
    endOpen,
    setEndOpen,
    endStart,
    setEndStart,
    endEnd,
    setEndEnd,
    endCalculating,
    setEndCalculating,
    endResult,
    setEndResult,
    endCashAccountId,
    setEndCashAccountId,
    endSubmitting,
    setEndSubmitting,
  };
}
