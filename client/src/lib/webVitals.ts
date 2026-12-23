/**
 * Core Web Vitals (LCP, INP, CLS) and TTFB for the page the user
 * opened, sent once to POST /api/client-metrics/web-vitals when the page is
 * hidden or unloaded. The server only logs them (server/routes/auth/clientMetricsRoutes.ts).
 *
 * Measured with PerformanceObserver directly, following the web-vitals
 * definitions closely enough for trend monitoring: LCP is the last
 * largest-contentful-paint before input, CLS the largest 5 s session window of
 * unexpected layout shifts, INP the longest interaction (the 98th percentile
 * once there are 50 or more) and TTFB the navigation's responseStart.
 */

export const WEB_VITALS_ENDPOINT = "/api/client-metrics/web-vitals";
/** Every page open: this is an internal system with few users, and a tenth of them was too few to compare releases. */
export const WEB_VITALS_SAMPLE_RATE = 1;

type MetricName = "LCP" | "INP" | "CLS" | "TTFB";
type Rating = "good" | "needs-improvement" | "poor";

const THRESHOLDS: Record<MetricName, [number, number]> = {
  LCP: [2_500, 4_000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  TTFB: [800, 1_800],
};

export interface WebVitalMetric {
  name: MetricName;
  value: number;
  rating: Rating;
}

type EntryLike = PerformanceEntry & {
  value?: number;
  hadRecentInput?: boolean;
  interactionId?: number;
  responseStart?: number;
  activationStart?: number;
  type?: string;
};

export interface WebVitalsEnvironment {
  /** Subscribe to performance entries of one type; returns false when unsupported. */
  observe: (type: string, onEntries: (entries: EntryLike[]) => void) => boolean;
  navigationEntry: () => EntryLike | undefined;
  /** Call `report` once when the page is hidden or unloaded. */
  onPageHidden: (report: () => void) => void;
  route: () => string;
  send: (body: string) => void;
  random: () => number;
}

function rate(name: MetricName, value: number): Rating {
  const [good, poor] = THRESHOLDS[name];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

/** Start collecting; returns false when this page load is not sampled. */
export function collectWebVitals(env: WebVitalsEnvironment, sampleRate = WEB_VITALS_SAMPLE_RATE): boolean {
  if (env.random() >= sampleRate) return false;

  let lcp: number | undefined;
  let cls = 0;
  let sessionValue = 0;
  let sessionStart = 0;
  let sessionLast = 0;
  const interactions = new Map<number, number>();

  env.observe("largest-contentful-paint", (entries) => {
    const last = entries[entries.length - 1];
    if (last) lcp = last.startTime;
  });
  env.observe("layout-shift", (entries) => {
    for (const entry of entries) {
      if (entry.hadRecentInput) continue;
      const startsNewWindow = entry.startTime - sessionLast > 1_000 || entry.startTime - sessionStart > 5_000;
      if (startsNewWindow) {
        sessionValue = 0;
        sessionStart = entry.startTime;
      }
      sessionValue += entry.value ?? 0;
      sessionLast = entry.startTime;
      cls = Math.max(cls, sessionValue);
    }
  });
  env.observe("event", (entries) => {
    for (const entry of entries) {
      if (!entry.interactionId) continue;
      interactions.set(entry.interactionId, Math.max(interactions.get(entry.interactionId) ?? 0, entry.duration));
    }
  });

  let reported = false;
  env.onPageHidden(() => {
    if (reported) return;
    reported = true;
    const metrics: WebVitalMetric[] = [];
    const add = (name: MetricName, value: number | undefined) => {
      if (value === undefined || !Number.isFinite(value) || value < 0) return;
      metrics.push({ name, value, rating: rate(name, value) });
    };
    const navigation = env.navigationEntry();
    add("TTFB", navigation?.responseStart ? navigation.responseStart - (navigation.activationStart ?? 0) : undefined);
    add("LCP", lcp);
    add("CLS", Math.round(cls * 10_000) / 10_000);
    if (interactions.size > 0) {
      const durations = [...interactions.values()].sort((a, b) => b - a);
      add("INP", durations[Math.min(durations.length - 1, Math.floor(durations.length / 50))]);
    }
    if (metrics.length === 0) return;
    env.send(JSON.stringify({ route: env.route(), navigationType: navigation?.type, metrics }));
  });
  return true;
}

function browserEnvironment(): WebVitalsEnvironment {
  return {
    observe(type, onEntries) {
      if (typeof PerformanceObserver === "undefined") return false;
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return false;
      const observer = new PerformanceObserver((list) => onEntries(list.getEntries() as EntryLike[]));
      observer.observe({ type, buffered: true, ...(type === "event" ? { durationThreshold: 40 } : {}) });
      return true;
    },
    navigationEntry: () => performance.getEntriesByType?.("navigation")[0] as EntryLike | undefined,
    onPageHidden(report) {
      const onHidden = () => {
        if (document.visibilityState === "hidden") report();
      };
      document.addEventListener("visibilitychange", onHidden);
      window.addEventListener("pagehide", report);
    },
    route: () => window.location.pathname,
    send(body) {
      void window
        .fetch(WEB_VITALS_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body,
          keepalive: true,
        })
        .catch(() => undefined);
    },
    random: Math.random,
  };
}

let installed = false;

/** Install once per page load. Public pages (login) are not measured. */
export function installWebVitals(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  if (window.location.pathname === "/login" || window.location.pathname.startsWith("/login/")) return;
  collectWebVitals(browserEnvironment());
}
