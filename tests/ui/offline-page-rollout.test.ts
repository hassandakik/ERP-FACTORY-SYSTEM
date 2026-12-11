import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("enables encrypted page reads without enabling the legacy browser outbox", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  const { OFFLINE_MODE_ENABLED } = await import("@/lib/featureFlags");
  expect(OFFLINE_MODE_ENABLED).toBe(false);
  const { setColdStartReadOnlyUntil } = await import("@/lib/offline/coldStartState");
  setColdStartReadOnlyUntil(Date.now() + 60_000);
  const { fetchWithCsrfColdStartStep } = await import("@/lib/queryClientFetchWithCsrf");
  const denied = fetchWithCsrfColdStartStep("POST", "/api/vouchers/with-entries");
  expect(denied.done && denied.value.status).toBe(423);
  expect(fetchWithCsrfColdStartStep("GET", "/api/daybook").done).toBe(false);
});

it("keeps API writes blocked while the saved workspace is mounted, even without a valid ticket", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  const { enterOfflineSavedWorkspace, setColdStartReadOnlyUntil } = await import("@/lib/offline/coldStartState");
  const { fetchWithCsrfColdStartStep } = await import("@/lib/queryClientFetchWithCsrf");
  const exitA = enterOfflineSavedWorkspace();
  const exitB = enterOfflineSavedWorkspace();
  setColdStartReadOnlyUntil(Date.now() - 1);
  const attempt = () => fetchWithCsrfColdStartStep("POST", "/api/vouchers/with-entries");
  expect(attempt()).toMatchObject({ done: true, value: { status: 423 } });
  exitA();
  exitA();
  expect(attempt().done).toBe(true);
  exitB();
  expect(attempt().done).toBe(false);
});
