import { Suspense, useState } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import type { DailyRateModalProps } from "./DailyRateModalHelpers";
import { useDailyRateModalState } from "./useDailyRateModalState";

// Every shell mounts this prompt, so its form loads when it first opens, outside the startup files.
const DailyRateDialog = lazy(() => import("./DailyRateDialog").then((module) => ({ default: module.DailyRateDialog })));

/** Asks for today's exchange rate until someone in the company has set it. */
export function DailyRateModal({ companyId }: DailyRateModalProps) {
  const state = useDailyRateModalState(companyId);
  const [opened, setOpened] = useState(false);
  // Once opened it stays mounted, so it closes like any other dialog.
  if (state.isOpen && !opened) setOpened(true);

  const displayCurrency = state.company?.displayCurrency;
  if (!opened || !displayCurrency || displayCurrency === "none") return null;
  return (
    <Suspense fallback={null}>
      <DailyRateDialog companyId={companyId} state={state} />
    </Suspense>
  );
}
