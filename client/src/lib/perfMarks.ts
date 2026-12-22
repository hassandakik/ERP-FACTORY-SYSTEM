/**
 * Lightweight application timing marks (performance measurement, Phase 0).
 *
 * Each mark goes to the browser Performance timeline as `hmd:<name>` and to a
 * bounded in-memory list on `window.__HMD_PERF__`, which the loopback
 * benchmark (scripts/perf/measure-company-workloads.mjs) and DevTools read.
 * Marks never contain tenant data, are capped and never throw.
 */
export interface PerfMarkEntry {
  name: string;
  t: number;
  detail?: string;
}

declare global {
  interface Window {
    __HMD_PERF__?: PerfMarkEntry[];
  }
}

const MAX_MARKS = 300;

export function perfMark(name: string, detail?: string): void {
  try {
    if (typeof window === "undefined" || typeof performance === "undefined") return;
    performance.mark(`hmd:${name}`);
    const list = (window.__HMD_PERF__ ??= []);
    if (list.length >= MAX_MARKS) list.shift();
    list.push(detail ? { name, t: Math.round(performance.now()), detail } : { name, t: Math.round(performance.now()) });
  } catch {
    // Measurement must never affect the application.
  }
}
