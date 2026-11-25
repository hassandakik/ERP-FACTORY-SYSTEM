import { useEffect } from "react";
import { consumeErpScrollRestore, consumeWorkspaceScrollRegions } from "@/lib/erp-navigation-history";
import { restoreWorkspaceScroll } from "@/lib/workspace-scroll-snapshot";

/** Restore after delayed shell/data mounts and virtual row materialization. */
export function useErpScrollRestoration(currentLocation: string): void {
  useEffect(() => {
    const top = consumeErpScrollRestore();
    const saved = consumeWorkspaceScrollRegions();
    const snapshots = saved ?? (top === null ? null : [{ key: "main", top, left: 0 }]);
    const deadline = performance.now() + 10000;
    let frame = 0;
    let timer = 0;
    let stopped = false;
    let stableSince = 0;
    let focused = false;
    const originalUrl = window.location.href;

    function stop() {
      stopped = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
        window.removeEventListener(event, stop, true);
      }
    }

    function attempt() {
      if (stopped || originalUrl !== window.location.href || performance.now() >= deadline) {
        stop();
        return;
      }
      const main = document.getElementById("main-content");
      if (main) {
        if (!focused) {
          main.focus({ preventScroll: true });
          focused = true;
        }
        if (!snapshots) {
          main.scrollTop = 0;
          stop();
          return;
        }
        const ready = restoreWorkspaceScroll(main, snapshots);
        if (ready && !main.querySelector('[aria-busy="true"], [data-state="loading"]')) {
          if (!stableSince) stableSince = performance.now();
          if (performance.now() - stableSince >= 500) {
            stop();
            return;
          }
        } else stableSince = 0;
      }
      timer = window.setTimeout(() => {
        frame = window.requestAnimationFrame(attempt);
      }, 80);
    }

    for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(event, stop, { capture: true, passive: true });
    }
    frame = window.requestAnimationFrame(attempt);
    return stop;
  }, [currentLocation]);
}
