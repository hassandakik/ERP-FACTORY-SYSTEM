import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { linkedDate, linkedId, useLinkParams } from "./use-link-params";

afterEach(() => window.history.replaceState(null, "", "/"));

describe("useLinkParams", () => {
  it("reads the link once and drops only its own names from the address", () => {
    window.history.replaceState({ visit: 1 }, "", "/factory/payroll-hub?section=workers&date=2026-06-10#top");
    const { result, rerender } = renderHook(() => useLinkParams(["date", "status"]));
    expect(result.current).toEqual({ date: "2026-06-10", status: null });
    expect(window.location.search).toBe("?section=workers");
    expect(window.location.hash).toBe("#top");
    expect(window.history.state).toEqual({ visit: 1 });
    rerender();
    expect(result.current.date).toBe("2026-06-10");
    // Coming back to the page later starts without the old link.
    expect(renderHook(() => useLinkParams(["date"])).result.current.date).toBeNull();
  });

  it("accepts only real calendar dates", () => {
    expect(linkedDate("2026-06-10")).toBe("2026-06-10");
    for (const bad of [null, "", "2026-02-31", "2026-13-01", "10/06/2026", "today"]) expect(linkedDate(bad)).toBeNull();
  });

  it("accepts only plain numeric ids", () => {
    expect(linkedId("42")).toBe("42");
    for (const bad of [null, "", "4a", "-1", "1 OR 1"]) expect(linkedId(bad)).toBe("");
  });
});
