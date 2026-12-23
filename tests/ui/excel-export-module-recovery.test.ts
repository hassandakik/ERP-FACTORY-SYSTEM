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

  it("downloads the engine a second time after a failed download", async () => {
    const module = { buildWorkbook: vi.fn() };
    const load = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module: /assets/engine.js"))
      .mockResolvedValueOnce(module);
    await expect(loadExcelExportModule(load)).resolves.toBe(module);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("reports an engine that is gone without reloading a screen with unsaved work", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    const dispatch = vi.spyOn(window, "dispatchEvent");
    const load = vi
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch dynamically imported module: /assets/engine-OLD.js"));
    await expect(loadExcelExportModule(load)).rejects.toThrow(/export again/);
    expect(load).toHaveBeenCalledTimes(2);
    expect(dispatch).not.toHaveBeenCalled();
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
