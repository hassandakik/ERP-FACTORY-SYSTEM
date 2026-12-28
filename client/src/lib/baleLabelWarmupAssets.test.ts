// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheBarcodePng, getCachedBarcodePng } from "./baleLabelBarcodeAssets";
import {
  currentVersionedLabelBanners,
  getDesignBannerUrl,
  prefetchVersionedLabelBanner,
  setBannerTimestamps,
} from "./labelHtmlHelpers";
import { setLabelBannerCompanyScope } from "./labelBannerCompanyState";

beforeEach(() => {
  setLabelBannerCompanyScope(1, 1, false);
  setBannerTimestamps({ green: 123, empty: null }, ["empty"]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLabelBannerCompanyScope(null, 2, false);
});

describe("print artwork warm-up", () => {
  it("only downloads confirmed current uploaded versions and shares a pending download", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["fixture"], { type: "image/png" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    expect(currentVersionedLabelBanners()).toEqual([{ slug: "green", timestamp: 123 }]);
    expect(await prefetchVersionedLabelBanner("empty", 123)).toBeUndefined();
    expect(await prefetchVersionedLabelBanner("green", 120)).toBeUndefined();
    const [first, second] = await Promise.all([
      prefetchVersionedLabelBanner("green", 123),
      prefetchVersionedLabelBanner("green", 123),
    ]);
    expect(first).toMatch(/^data:image\/png;base64,/);
    expect(second).toBe(first);
    expect(getDesignBannerUrl("green")).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/labels/hmd-green.jpg?t=123&banner=v3&c=1", {
      credentials: "include",
      signal: expect.any(AbortSignal),
      headers: { Accept: "image/webp,image/png,image/jpeg" },
    });
    setBannerTimestamps({ green: 124 });
    expect(getDesignBannerUrl("green")).toContain("t=124");
    expect(await prefetchVersionedLabelBanner("green", 123)).toBeUndefined();
  });

  it("does not publish a late download from a replaced company or logo version", async () => {
    let complete!: (response: unknown) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const pending = prefetchVersionedLabelBanner("green", 123);
    setLabelBannerCompanyScope(2, 2, false);
    setBannerTimestamps({ green: 123 });
    complete({ ok: true, blob: async () => new Blob(["old company"], { type: "image/png" }) });
    expect(await pending).toBeUndefined();
    expect(getDesignBannerUrl("green")).toContain("&c=2");
    expect(getDesignBannerUrl("green")).not.toMatch(/^data:/);
  });
});

describe("barcode intermediate cache", () => {
  const data = "data:image/png;base64,fixture";
  it("distinguishes exact references, native dimensions, and company scope", () => {
    cacheBarcodePng("/api/barcode/REF123", 600, 150, data);
    expect(getCachedBarcodePng("/api/barcode/REF123", 600, 150)).toBe(data);
    expect(getCachedBarcodePng("/api/barcode/REF124", 600, 150)).toBeUndefined();
    expect(getCachedBarcodePng("/api/barcode/REF123", 601, 150)).toBeUndefined();
    setLabelBannerCompanyScope(2, 2, false);
    expect(getCachedBarcodePng("/api/barcode/REF123", 600, 150)).toBeUndefined();
  });
  it("rejects external and nonimmutable paths and bounds the cache", () => {
    for (const url of ["https://example.com/api/barcode/REF123", "/api/barcode/REF123?v=1", "/api/other/REF123"]) {
      cacheBarcodePng(url, 600, 150, data);
      expect(getCachedBarcodePng(url, 600, 150)).toBeUndefined();
    }
    for (let i = 0; i < 65; i++) cacheBarcodePng("/api/barcode/REF" + i, 600, 150, data);
    expect(getCachedBarcodePng("/api/barcode/REF0", 600, 150)).toBeUndefined();
    expect(getCachedBarcodePng("/api/barcode/REF64", 600, 150)).toBe(data);
  });
});
