import { useState, useLayoutEffect, type Dispatch, type SetStateAction } from "react";
import { onForwardPruned } from "@/lib/workspace-memory";

type Entry = { key: string };
const BACKGROUND_DELAY = 5 * 60_000;

function capacity() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (memory !== undefined) return memory <= 2 ? 3 : memory <= 4 ? 4 : 7;
  return window.matchMedia?.("(pointer: coarse)").matches ? 3 : 5;
}

// Count detached elements as a proxy for page cost. The active page is
// exempt. A large table can displace older pages, but a single oversized
// visit must not force us to retain an unbounded detached tree.
export function limitVisits<T extends Entry>(ordered: T[], sizes: ReadonlyMap<string, number>) {
  const count = capacity();
  let remaining = (count - 1) * 5000;
  const kept = ordered.slice(0, 1);
  for (const visit of ordered.slice(1)) {
    if (kept.length === count) break;
    const cost = sizes.get(visit.key) ?? 0;
    if (cost > remaining) continue;
    kept.push(visit);
    remaining -= cost;
  }
  return kept;
}

export function useWorkspaceMemory<T extends Entry>(update: Dispatch<SetStateAction<T[]>>) {
  const [sizes] = useState(() => new Map<string, number>());
  useLayoutEffect(() => {
    let timer: number | undefined;
    const pressure = () => update((previous) => previous.slice(0, 1));
    const background = () => update((previous) => previous.slice(0, 2));
    const visibility = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") timer = window.setTimeout(background, BACKGROUND_DELAY);
    };
    const unsubscribe = onForwardPruned((abandoned) => {
      update((previous) => previous.filter((item) => !abandoned(item.key)));
    });
    visibility();
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("freeze", background);
    window.addEventListener("memorypressure", pressure);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("freeze", background);
      window.removeEventListener("memorypressure", pressure);
      unsubscribe();
    };
  }, [update]);
  return sizes;
}
