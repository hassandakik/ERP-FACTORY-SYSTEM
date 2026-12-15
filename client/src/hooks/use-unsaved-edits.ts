import { useLayoutEffect } from "react";
import { registerEditCheck } from "@/lib/escape-guards";

/** Register independently so saving one section cannot clear another section's changes. */
export function useUnsavedEdits<T extends boolean | (() => boolean)>(dirty: T, saving = false): T {
  useLayoutEffect(() => {
    if (saving) return registerEditCheck(() => true);
    if (!dirty) return;
    return registerEditCheck(typeof dirty === "function" ? dirty : () => true);
  }, [dirty, saving]);
  return dirty;
}
