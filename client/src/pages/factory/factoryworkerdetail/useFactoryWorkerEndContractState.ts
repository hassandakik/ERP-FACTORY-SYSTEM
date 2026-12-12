// Extracted from ./useFactoryWorkerDetailState.ts
import { useState } from "react";
import { FACTORY_WORKERS_HUB_TABS } from "@/pages/factory/config/navigationPresentation";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { useFactoryWorkerDetailContext } from "./useFactoryWorkerDetailContext";
import type { useFactoryWorkerDetailTabVisibility } from "./useFactoryWorkerDetailTabVisibility";

import { toIsoLocalDate } from "@/lib/format/dates";
export function useFactoryWorkerEndContractState({
  tabSettings,
  hiddenTabs,
}: Pick<ReturnType<typeof useFactoryWorkerDetailContext>, "tabSettings"> &
  Pick<ReturnType<typeof useFactoryWorkerDetailTabVisibility>, "hiddenTabs">) {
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
  const [endEnd, setEndEnd] = useState(toIsoLocalDate(new Date()));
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
