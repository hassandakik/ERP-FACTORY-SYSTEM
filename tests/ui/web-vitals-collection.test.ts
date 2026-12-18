/**
 * Web-vitals collection: a sampled page load measures LCP, CLS, INP and TTFB
 * from performance entries and reports them once, when the page is hidden,
 * to POST /api/client-metrics/web-vitals. A load outside the sample sends
 * nothing.
 */
import { describe, expect, it } from "vitest";

import { collectWebVitals, WEB_VITALS_ENDPOINT, type WebVitalsEnvironment } from "@/lib/webVitals";
import { installFakeApi, respond } from "./fakeApi";

type Entry = Record<string, unknown>;

function fakeEnvironment(random: number) {
  const listeners = new Map<string, (entries: never[]) => void>();
  let hidden: (() => void) | undefined;
  const env: WebVitalsEnvironment = {
    observe: (type, onEntries) => {
      listeners.set(type, onEntries as (entries: never[]) => void);
      return true;
    },
    // The collector reads only these timing fields of the navigation entry.
    navigationEntry: () =>
      ({ responseStart: 420, activationStart: 20, type: "navigate" }) as ReturnType<
        WebVitalsEnvironment["navigationEntry"]
      >,
    onPageHidden: (report) => {
      hidden = report;
    },
    route: () => "/vouchers/42",
    send: (body) => {
      void fetch(WEB_VITALS_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    },
    random: () => random,
  };
  return {
    env,
    emit: (type: string, entries: Entry[]) => listeners.get(type)?.(entries as never[]),
    hide: () => hidden?.(),
  };
}

describe("web vitals collection", () => {
  it("reports LCP, CLS, INP and TTFB once when a sampled page is hidden", async () => {
    const api = installFakeApi();
    api.post(WEB_VITALS_ENDPOINT, respond(204));
    const page = fakeEnvironment(0.01);
    expect(collectWebVitals(page.env, 0.1)).toBe(true);

    page.emit("largest-contentful-paint", [{ startTime: 900 }, { startTime: 2600 }]);
    page.emit("layout-shift", [
      { startTime: 100, value: 0.05 },
      { startTime: 400, value: 0.04, hadRecentInput: true },
      { startTime: 600, value: 0.03 },
      { startTime: 9000, value: 0.02 },
    ]);
    page.emit("event", [
      { interactionId: 1, duration: 120 },
      { interactionId: 1, duration: 180 },
      { interactionId: 2, duration: 640 },
      { interactionId: 0, duration: 5000 },
    ]);
    page.hide();
    page.hide();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const posts = api.callsTo("POST", WEB_VITALS_ENDPOINT);
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toEqual({
      route: "/vouchers/42",
      navigationType: "navigate",
      metrics: [
        { name: "TTFB", value: 400, rating: "good" },
        { name: "LCP", value: 2600, rating: "needs-improvement" },
        { name: "CLS", value: 0.08, rating: "good" },
        { name: "INP", value: 640, rating: "poor" },
      ],
    });
  });

  it("sends nothing for a page load outside the sample", async () => {
    const api = installFakeApi();
    const page = fakeEnvironment(0.5);
    expect(collectWebVitals(page.env, 0.1)).toBe(false);
    page.emit("largest-contentful-paint", [{ startTime: 900 }]);
    page.hide();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.callsTo("POST", WEB_VITALS_ENDPOINT)).toEqual([]);
  });
});
