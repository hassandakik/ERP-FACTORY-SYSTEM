import { useEffect, useRef, useState } from "react";

/** Serialize requests and suppress state updates after the scoped panel unmounts. */
export function useReportPanelWork(disabled: boolean, failure: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const locked = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function work(fn: () => Promise<void>) {
    if (disabled || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch {
      if (alive.current) setError(failure);
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return { busy, error, notice, setNotice, alive, work };
}

export type ReportPanelWork = ReturnType<typeof useReportPanelWork>;
