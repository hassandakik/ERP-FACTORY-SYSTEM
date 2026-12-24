/** What the server notices about itself: slow or failing providers and jobs, open incidents, and the browser queue. */
import type { ScheduledTask } from "node-cron";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nameSchedulerCallback } from "../server/lib/schedulerObservability";
import type { PerformanceAlertInput } from "../server/lib/operationalAlerts";

const HOOK = "https://alerts.invalid/hook";
const provider = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

/** Loads the modules fresh, because they read their configuration while loading. */
async function load() {
  vi.resetModules();
  Reflect.deleteProperty(globalThis, "__erpObservabilityBootstrapInstalled");
  await import("../server/lib/observabilityBootstrap");
  const { getRuntimePerformanceSnapshot, markRuntimeFailure } = await import("../server/lib/runtimePerformance");
  const { evaluateOperationalAlerts, getOperationalIncidentSnapshot } = await import("../server/lib/operationalAlerts");
  const { acquirePuppeteerSlot } = await import("../server/lib/puppeteerSemaphore");
  const cron = (await import("node-cron")).default;
  return {
    getRuntimePerformanceSnapshot,
    markRuntimeFailure,
    evaluateOperationalAlerts,
    getOperationalIncidentSnapshot,
    acquirePuppeteerSlot,
    cron,
  };
}
let m: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => provider(String(input), init));
  vi.stubEnv("OBSERVABILITY_ALERT_WEBHOOK_URL", HOOK);
  vi.stubEnv("OBSERVABILITY_ALERT_WEBHOOK_TOKEN", "hook-secret");
  vi.stubEnv("PUPPETEER_MAX_CONCURRENT", "1");
  vi.stubEnv("PUPPETEER_MAX_QUEUE_DEPTH", "1");
  vi.stubEnv("PUPPETEER_QUEUE_WAIT_TIMEOUT_MS", "40");
  m = await load();
});
beforeEach(() => {
  provider.mockReset().mockImplementation(async () => new Response("ok"));
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("provider calls", () => {
  it("measures the known providers, keeps their answers and errors, and ignores other addresses", async () => {
    await fetch("https://api.green-api.com/waInstance1/send");
    provider.mockResolvedValueOnce(new Response("down", { status: 503 }));
    expect((await fetch(new URL("https://www.maersk.com/track"))).status).toBe(503);
    provider.mockRejectedValueOnce(new Error("connection reset"));
    await expect(fetch("https://api.hlag.com/x")).rejects.toThrow("connection reset");
    await fetch("https://apis.cma-cgm.net/x");
    await fetch("https://www.msc.com/x");
    await fetch("https://example.invalid/x");
    await fetch("not an address");
    const { dependencies } = m.getRuntimePerformanceSnapshot();
    const counted = Object.fromEntries(dependencies.map((row) => [row.name, [row.calls, row.failures]]));
    expect(counted).toEqual({
      "green-api": [1, 0],
      maersk: [1, 1],
      "hapag-lloyd": [1, 1],
      "cma-cgm": [1, 0],
      msc: [1, 0],
    });
  });

  it("measures scheduled jobs by name, including one that reports its own failure and one that throws", async () => {
    const run = async (task: ScheduledTask) => {
      await task.execute();
      await task.destroy();
    };
    const never = "0 0 1 1 *";
    await run(
      m.cron.schedule(
        never,
        nameSchedulerCallback(async () => {
          await fetch("https://www.maersk.com/again");
        }, "nightly tidy")
      )
    );
    await run(
      m.cron.schedule(
        never,
        nameSchedulerCallback(() => m.markRuntimeFailure(), "nightly report")
      )
    );
    const failing = m.cron.schedule(never, async () => {
      provider.mockRejectedValueOnce(new Error("no route"));
      await fetch("https://www.msc.com/again");
    });
    await failing.execute().catch(() => undefined);
    await failing.destroy();
    const jobs = m.getRuntimePerformanceSnapshot().backgroundJobs;
    expect(jobs.map((job) => [job.name, job.calls, job.failures]).sort()).toEqual([
      ["cron-expression:0 0 1 1 *", 1, 1],
      ["cron:nightly-report", 1, 1],
      ["cron:nightly-tidy", 1, 0],
    ]);
  });
});

describe("incidents", () => {
  const calm: PerformanceAlertInput = {
    timestamp: "2026-06-01T00:00:00Z",
    summary: { requests: 100, errorPercent: 0, p95Ms: 50 },
    memoryMb: { rss: 200, heapUsed: 100, heapTotal: 150 },
    databasePool: { max: 10, active: 1, waiting: 0 },
    backgroundJobs: [],
    externalDependencies: [],
  };

  it("opens an incident once, reports it, counts repeats quietly and closes it when it passes", async () => {
    const bad: PerformanceAlertInput = {
      ...calm,
      summary: { requests: 100, errorPercent: 12, p95Ms: 9000 },
      memoryMb: { ...calm.memoryMb, rss: 4000 },
      databasePool: { max: 10, active: 10, waiting: 3 },
      backgroundJobs: [
        { name: "nightly", calls: 2, failures: 1, p95Ms: 5 },
        { name: "fine", calls: 2, failures: 0, p95Ms: 5 },
      ],
      externalDependencies: [
        { name: "maersk", calls: 4, failures: 2, p95Ms: 5 },
        { name: "msc", calls: 4, failures: 0, p95Ms: 5 },
      ],
    };
    m.evaluateOperationalAlerts({ ...bad, summary: { ...bad.summary, requests: 3 }, backgroundJobs: [] });
    const few = m
      .getOperationalIncidentSnapshot()
      .active.map((incident) => incident.key)
      .sort();
    expect(few).toEqual(["database-pool-waiting", "dependency-failure:maersk", "memory-rss"]);
    provider.mockClear();
    m.evaluateOperationalAlerts(bad);
    const { active, deliveryConfigured } = m.getOperationalIncidentSnapshot();
    expect(deliveryConfigured).toBe(true);
    const occurrences = Object.fromEntries(active.map((incident) => [incident.key, incident.occurrences]));
    expect(occurrences).toEqual({
      "http-5xx-rate": 1,
      "http-p95-latency": 1,
      "memory-rss": 2,
      "database-pool-waiting": 2,
      "job-failure:nightly": 1,
      "dependency-failure:maersk": 2,
    });
    // Only the three new incidents are sent; the others are still inside their quiet period.
    expect(provider).toHaveBeenCalledTimes(3);
    const [url, init] = provider.mock.calls[0];
    expect(url).toBe(HOOK);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer hook-secret");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      type: "erp_operational_alert",
      incident: { key: "http-5xx-rate", severity: "critical", observed: 12, threshold: 5, status: "active" },
    });

    provider.mockResolvedValue(new Response("no", { status: 500 }));
    m.evaluateOperationalAlerts(calm);
    const after = m.getOperationalIncidentSnapshot();
    expect(after.active).toEqual([]);
    expect(after.resolved).toHaveLength(6);
    expect(after.resolved.every((incident) => incident.status === "resolved")).toBe(true);
  });
});

describe("the shared browser slot", () => {
  it("runs one scraper at a time, queues the next, refuses the third and gives up after the wait", async () => {
    const first = await m.acquirePuppeteerSlot();
    const second = m.acquirePuppeteerSlot();
    await expect(m.acquirePuppeteerSlot()).rejects.toThrow("PUPPETEER_QUEUE_FULL");
    first();
    first();
    const release = await second;
    await expect(m.acquirePuppeteerSlot()).rejects.toThrow("PUPPETEER_QUEUE_TIMEOUT");
    release();
    const again = await m.acquirePuppeteerSlot();
    expect(again).toBeTypeOf("function");
    again();
  });
});
