import { useLayoutEffect, useRef } from "react";
import { useUnsavedEdits } from "./use-unsaved-edits";

// Editors populated asynchronously have no meaningful initial render to
// compare with. Record their model immediately before the first interaction.
// Keep the baseline in the component so it follows the retained visit.
export function useDraftChanges(read: () => unknown, enabled = true) {
  const baseline = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (!enabled) {
      baseline.current = undefined;
      return;
    }
    if (baseline.current !== undefined) return;
    const events = ["pointerdown", "keydown", "beforeinput", "input", "change", "click"];
    const begin = (event: Event) => {
      if (baseline.current !== undefined || !(event.target instanceof Element)) return;
      if (event instanceof KeyboardEvent && event.key === "Escape") return;
      if (!event.target.closest("#main-content") || event.target.closest('[role="dialog"],[role="alertdialog"]'))
        return;
      baseline.current = JSON.stringify(read());
    };
    for (const event of events) document.addEventListener(event, begin, true);
    return () => {
      for (const event of events) document.removeEventListener(event, begin, true);
    };
  }, [enabled, read]);
  useUnsavedEdits(() => enabled && baseline.current !== undefined && baseline.current !== JSON.stringify(read()));
}
