import { useState } from "react";
import { usePanelWork } from "./reportPanelWork";

export function useReportPanelWork(disabled: boolean, failure: string) {
  const panel = usePanelWork(disabled, failure);
  const [notice, setNotice] = useState("");
  function work(fn: () => Promise<void>) {
    return panel.run(async () => {
      setNotice("");
      await fn();
    });
  }
  return { ...panel, notice, setNotice, work };
}

export type ReportPanelWork = ReturnType<typeof useReportPanelWork>;
