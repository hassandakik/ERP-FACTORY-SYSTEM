import { useEffect, useRef } from "react";
import type { useJournalFormModel } from "./useJournalFormModel";

export type Model = ReturnType<typeof useJournalFormModel>;

// A focused picker shows search text, but the saved value is the selected account.
export function journalAccountInput(
  entry: Model["journalEntries"][number] | undefined,
  active: boolean,
  search: string
) {
  return {
    "data-voucher-account": `${entry?.accountType ?? ""}:${entry?.accountId ?? 0}`,
    value: active ? search : entry?.accountName || "",
  };
}

export function focusInput(selector: string, select = false, delay = 50) {
  setTimeout(() => {
    if (typeof document === "undefined") return;
    const element = document.querySelector(selector) as HTMLInputElement | null;
    element?.focus();
    if (select) element?.select();
  }, delay);
}

/** What the phone cards and the desktop table both take. */
export interface JournalLinesProps {
  model: Model;
  scheduleAccountBlur: (index: number) => void;
}

/** Leaves the account picker shortly after its input lost focus, so a click on a suggestion still lands. */
export function useDelayedAccountBlur({
  activeJournalRow,
  setActiveJournalRow,
}: Pick<Model, "activeJournalRow" | "setActiveJournalRow">) {
  const pendingBlurTimeouts = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(
    () => () => {
      for (const timeout of pendingBlurTimeouts.current) clearTimeout(timeout);
      pendingBlurTimeouts.current.clear();
    },
    []
  );

  return (index: number) => {
    const timeout = setTimeout(() => {
      pendingBlurTimeouts.current.delete(timeout);
      if (activeJournalRow === index) setActiveJournalRow(null);
    }, 200);
    pendingBlurTimeouts.current.add(timeout);
  };
}
