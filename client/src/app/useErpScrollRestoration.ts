import { useActiveVisit } from "@/lib/workspace-visit";
import { restoredBeforePaint } from "@/hooks/use-retained-scroll";
import { useLayoutEffect } from "react";
import {
  consumeErpScrollRestore,
  consumeWorkspaceScrollRegions,
  currentVisitRegions,
} from "@/lib/erp-navigation-history";
import { followRestoredRows, restoreWorkspaceScroll } from "@/lib/workspace-scroll-snapshot";

/** Restore after delayed shell/data mounts and virtual row materialization. */
export function useErpScrollRestoration(currentLocation: string): void {
  const entry = useActiveVisit();
  useLayoutEffect(() => {
    const top = consumeErpScrollRestore();
    const saved = consumeWorkspaceScrollRegions() ?? currentVisitRegions();
    const root = document.getElementById("main-content");
    const retained = root && restoredBeforePaint(root, entry);
    if (retained && !saved) return;
    // A retained tree may replace its table immediately after the layout
    // effect. Recheck the saved regions until the rendered rows settle.
    const stopFollowing = retained && saved ? followRestoredRows(root, saved) : undefined;
    const snapshots = saved ?? (top === null ? null : [{ key: "main", top, left: 0 }]);
    const deadline = performance.now() + 10000;
    let frame = 0;
    let timer = 0;
    let stopped = false;
    let stableSince = 0;
    let focused = Boolean(retained);
    const originalUrl = window.location.href;

    function stop() {
      stopped = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
        window.removeEventListener(event, stop, true);
      }
    }

    /** Returns true once restoration has settled (or nothing needs restoring). */
    function restoreInto(main: HTMLElement): boolean {
      if (!focused) {
        main.focus({ preventScroll: true });
        focused = true;
      }
      if (!snapshots) {
        main.scrollTop = 0;
        main.scrollLeft = 0;
        return true;
      }
      const ready = restoreWorkspaceScroll(main, snapshots);
      if (!ready || main.querySelector('[aria-busy="true"], [data-state="loading"]')) {
        stableSince = 0;
        return false;
      }
      stableSince ||= performance.now();
      return performance.now() - stableSince >= 500;
    }

    function attempt() {
      const expired = stopped || originalUrl !== window.location.href || performance.now() >= deadline;
      const main = expired ? null : document.getElementById("main-content");
      if (expired || (main && restoreInto(main))) {
        stop();
        return;
      }
      timer = window.setTimeout(() => {
        frame = window.requestAnimationFrame(attempt);
      }, 80);
    }

    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(event, stop, { capture: true, passive: true });
    }
    attempt();
    return () => {
      stop();
      stopFollowing?.();
    };
  }, [currentLocation, entry]);
}
