// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadExcelExportModule } from "../../client/src/lib/loadExcelExportModule";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Excel export module recovery", () => {
  it("preserves successful lazy imports", async () => {
    const module = { buildWorkbook: vi.fn() };
    const dispatch = vi.spyOn(window, "dispatchEvent");
    await expect(loadExcelExportModule(async () => module)).resolves.toBe(module);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("recovers a caught stale engine import without replaying the export", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const load = vi
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch dynamically imported module: /assets/engine-OLD.js"));
    await expect(loadExcelExportModule(load)).rejects.toThrow(/export again/);
    expect(load).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].type).toBe("erp:asset-load-failed");
  });

  it("does not trigger reload when offline", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const dispatch = vi.spyOn(window, "dispatchEvent");
    await expect(loadExcelExportModule(() => Promise.reject(new Error("Loading chunk failed")))).rejects.toThrow(
      /offline/
    );
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("preserves unrelated module initialization errors", async () => {
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const error = new Error("Invalid workbook configuration");
    await expect(loadExcelExportModule(() => Promise.reject(error))).rejects.toBe(error);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
