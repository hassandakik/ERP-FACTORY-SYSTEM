/**
 * The browser entry point installs the Phase 4 bandwidth fetch bridge: after
 * main.tsx loads, a second Daily Scan read for the same day asks only for the
 * scans after the newest one it already has, and a proforma summary read makes
 * exactly one request (no eager per-proforma detail reads).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/App", () => ({ default: () => null }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render: () => undefined, unmount: () => undefined }) }));

const requests: string[] = [];
const realFetch = window.fetch;

beforeAll(async () => {
  document.body.innerHTML = `<div id="root"></div>`;
  delete (window as Window & { __phase4BandwidthFetchInstalled?: boolean }).__phase4BandwidthFetchInstalled;
  window.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const body = url.includes("daily-bale-scans") ? [{ id: 4 }, { id: 9 }] : [{ id: 1, lineCount: 2, lines: [] }];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  await import("@/main");
});

afterAll(() => {
  window.fetch = realFetch;
});

describe("main entry bandwidth bridge", () => {
  it("turns a repeated Daily Scan read into a cursor delta", async () => {
    const day = "/api/factory/daily-bale-scans?date=2026-11-20";
    await window.fetch(day);
    await window.fetch(day);
    const scanReads = requests.filter((url) => url.includes("daily-bale-scans"));
    expect(scanReads[0]).not.toContain("afterId");
    expect(scanReads.at(-1)).toContain("afterId=9");
  });

  it("reads a proforma summary with one request and no detail reads", async () => {
    const before = requests.length;
    await window.fetch("/api/factory/customer-proformas?customerId=5&profile=summary");
    const made = requests.slice(before);
    expect(made).toHaveLength(1);
    expect(made.some((url) => /customer-proformas\/\d+/.test(url))).toBe(false);
  });
});
