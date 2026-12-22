import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILD_INFO_FALLBACK_POLL_MS, subscribeBuildInfoChecks } from "@/buildInfoWatch";
import { BUILD_INFO_CHECK_MAX_JITTER_MS, requestBuildInfoCheck } from "@/hooks/use-ws-invalidation";

describe("build-info checks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("checks once on mount, then only on the slow fallback interval", () => {
    const check = vi.fn().mockResolvedValue(undefined);
    const unsubscribe = subscribeBuildInfoChecks(check);
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(BUILD_INFO_FALLBACK_POLL_MS - 1);
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it("checks within the jitter window when realtime asks for it", () => {
    const check = vi.fn().mockResolvedValue(undefined);
    const unsubscribe = subscribeBuildInfoChecks(check);
    check.mockClear();
    requestBuildInfoCheck(0.5);
    vi.advanceTimersByTime(BUILD_INFO_CHECK_MAX_JITTER_MS / 2 - 1);
    expect(check).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
