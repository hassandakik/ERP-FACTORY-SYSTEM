import { useLayoutEffect, useRef } from "react";
import { registerEditCheck } from "@/lib/escape-guards";

/**
 * Register independently so saving one section cannot clear another section's
 * changes. Keep one live checker registered across rerenders; hidden Activity
 * trees still release their own registration through the layout-effect cleanup.
 */
export function useUnsavedEdits<T extends boolean | (() => boolean)>(dirty: T, saving = false): T {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const enabled = typeof dirty === "function" || dirty;

  useLayoutEffect(() => {
    if (saving) return registerEditCheck(() => true);
    if (!enabled) return;
    return registerEditCheck(() => {
      const current = dirtyRef.current;
      try {
        return typeof current === "function" ? current() : current;
      } catch {
        // A broken dirty checker must never silently permit data loss.
        return true;
      }
    });
  }, [enabled, saving]);

  return dirty;
}
